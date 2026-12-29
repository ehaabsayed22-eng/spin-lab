import * as THREE from "three";
import {
  addArrow,
  addBall,
  addPath,
  addRacket,
  addTable,
  BALL,
  BLUE,
  makePicture,
  ORANGE,
} from "./table_and_racket.js";

const wave = (seconds, length) => Math.sin((seconds / length) * Math.PI * 2);
const glide = x => x * x * (3 - 2 * x);

function flight(path, plain, color) {
  return scene => {
    addTable(scene);
    addPath(scene, "#e4e8f0", 0.004, true).draw(plain);
    addPath(scene, color, 0.0085).draw(path);
    const { place } = addBall(scene, 3);
    return seconds => {
      const step = (seconds * 24) % (path.length + 8),
        i = Math.min(Math.floor(step), path.length - 2),
        part = Math.min(1, step - i);
      const [x, y] = path[i].map((value, k) => value + (path[i + 1][k] - value) * part);
      place([x, y, seconds * 5 * (color === ORANGE ? 1 : -1)]);
    };
  };
}

function racketAngle(scene) {
  const racket = addRacket(scene),
    line = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0009, 0.0009, 0.27),
      new THREE.MeshBasicMaterial({ toneMapped: false, color: "#ffffff" }),
    );
  line.position.set(0, -0.03, 0);
  scene.add(line);
  addArrow(scene, 0.105, 90, 56);
  addArrow(scene, 0.105, 90, 124, BLUE);
  return seconds => (racket.rotation.z = -0.45 * wave(seconds, 5));
}

function contact(scene) {
  const racket = addRacket(scene),
    { ball, place } = addBall(scene, 1.5),
    ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.04, 0.0015, 8, 60),
      new THREE.MeshBasicMaterial({ toneMapped: false, color: ORANGE, transparent: true }),
    );
  ring.rotation.y = Math.PI / 2;
  ring.position.x = 0.012;
  scene.add(ring);
  const touch = 0.01 + BALL * 1.5;
  return seconds => {
    const t = (seconds % 2.6) - 1,
      away = Math.abs(t) < 0.12 ? 0 : (Math.abs(t) - 0.12) * 0.16,
      press = Math.max(0, 1 - Math.abs(t) / 0.14);
    racket.position.x = t < 0 ? -away * 0.5 : Math.min(0.02, away * 0.25);
    place([touch + away - press * 0.007, -0.01, 0]);
    ball.scale.set(1 - press * 0.28, 1 + press * 0.14, 1 + press * 0.14);
    const after = Math.max(0, t + 0.05);
    ring.scale.setScalar(0.8 + after * 2.2);
    ring.material.opacity = t < -0.05 ? 0 : Math.max(0, 1 - after * 1.6);
  };
}

function friction(scene) {
  // a close-up of a ball rolling on pimpled rubber, cut open to show its layers
  const layer = (thick, x, color, roughness) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(thick, 0.2, 0.075),
      new THREE.MeshPhysicalMaterial({ color, roughness }),
    );
    mesh.position.x = x - thick / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  layer(0.0014, 0, "#a30b18", 0.5);
  layer(0.004, -0.0014, "#e9b536", 0.95);
  layer(0.007, -0.0054, "#c99a63", 0.7);
  const across = 27,
    up = 74,
    gap = 0.0027,
    pip = new THREE.CylinderGeometry(0.00075, 0.00098, 0.0016, 14).rotateZ(-Math.PI / 2);
  const pips = new THREE.InstancedMesh(
      pip,
      new THREE.MeshPhysicalMaterial({ color: "#c01021", roughness: 0.42, clearcoat: 0.25 }),
      across * up,
    ),
    place = new THREE.Matrix4();
  for (let i = 0; i < across * up; i++) {
    const row = Math.floor(i / across);
    pips.setMatrixAt(
      i,
      place.makeTranslation(
        0.0008,
        (row - up / 2) * gap * 0.87,
        ((i % across) - across / 2 + (row % 2) / 2 + 0.25) * gap,
      ),
    );
  }
  pips.castShadow = pips.receiveShadow = true;
  scene.add(pips);
  const { ball } = addBall(scene, 1);
  ball.position.set(0.0014 + BALL, 0, 0.008);
  const arrow = addArrow(scene, BALL * 1.4, 118, -48, ORANGE, 0.0011);
  arrow.position.copy(ball.position);
  return seconds => {
    const moved = seconds * 0.024;
    pips.position.y = moved % (gap * 1.74);
    ball.rotation.z = -moved / BALL;
  };
}

function swingFrom(scene, clear) {
  // turns the racket about the wrist, at the end of the handle
  const wrist = new THREE.Group(),
    racket = addRacket(scene, { clear });
  racket.position.y = 0.17;
  racket.rotation.y = -Math.PI / 2;
  wrist.add(racket);
  scene.add(wrist);
  return wrist;
}

function torque(scene) {
  const wrist = swingFrom(scene),
    joint = new THREE.Mesh(
      new THREE.SphereGeometry(0.016, 32, 20),
      new THREE.MeshPhysicalMaterial({ color: "#d9dbe0", roughness: 0.25, metalness: 0.9 }),
    );
  scene.add(joint);
  addArrow(scene, 0.075, 150, 35);
  return seconds => (wrist.rotation.z = 0.15 - 0.6 * wave(seconds, 3));
}

function power(scene) {
  const ghosts = [0.12, 0.22, 0.4].map(clear => swingFrom(scene, clear)),
    wrist = swingFrom(scene);
  const turn = seconds => {
    const t = seconds % 2.4;
    return (
      0.95 - 1.9 * glide(Math.min(1, t / 0.9) ** 2) * (t > 1.7 ? 1 - glide((t - 1.7) / 0.7) : 1)
    );
  };
  return seconds => {
    wrist.rotation.z = turn(seconds);
    ghosts.forEach((ghost, i) => {
      ghost.rotation.z = turn(seconds - (3 - i) * 0.05);
      ghost.visible = Math.abs(ghost.rotation.z - wrist.rotation.z) > 0.04;
    });
  };
}

function revolutions(scene) {
  const { ball } = addBall(scene, 2.6),
    rail = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.0018, 8, 90),
      new THREE.MeshBasicMaterial({ toneMapped: false, color: "#4a4a4a" }),
    );
  const done = new THREE.Mesh(
    new THREE.RingGeometry(0.0715, 0.0785, 90, 1),
    new THREE.MeshBasicMaterial({ toneMapped: false, color: ORANGE }),
  );
  done.scale.x = -1;
  done.rotation.z = Math.PI / 2;
  done.material.side = THREE.DoubleSide;
  done.position.z = 0.003;
  scene.add(rail, done);
  return seconds => {
    const turn = (seconds / 2.2) % 1;
    ball.rotation.z = -turn * Math.PI * 2;
    ball.rotation.x = 0.25;
    done.geometry.setDrawRange(0, Math.floor(turn * 90) * 6);
  };
}

const TABLE = [
    [1.05, 0.66, 3.05],
    [1.42, 0.06, 0],
  ],
  CLOSE = [
    [0.2, 0.06, 0.42],
    [0.022, -0.02, 0],
  ],
  RUBBER = [
    [0.075, 0.035, 0.115],
    [0.012, 0, 0],
  ],
  BALLS = [
    [0.04, 0.06, 0.33],
    [0, 0, 0],
  ];

export function drawWhy(flights) {
  const scenes = {
    push: [...CLOSE, contact],
    grip: [...RUBBER, friction],
    spin: [...BALLS, revolutions],
    air: [...TABLE, flight(flights.top, flights.none, ORANGE)],
  };
  for (const [name, [eye, focus, build]] of Object.entries(scenes))
    makePicture(document.querySelector(`#why-${name}`), eye, focus, build, true);
}

export function drawWords(flights) {
  const near = [
      [0.2, 0.05, 0.47],
      [0, -0.022, 0],
    ],
    front = [
      [0.14, 0.2, 0.56],
      [0, 0.118, 0],
    ];
  const scenes = {
    topspin: [...TABLE, flight(flights.top, flights.none, ORANGE)],
    backspin: [...TABLE, flight(flights.back, flights.none, BLUE)],
    angle: [...near, racketAngle],
    contact: [...CLOSE, contact],
    friction: [...RUBBER, friction],
    torque: [...front, torque],
    power: [...front, power],
    turns: [...BALLS, revolutions],
  };
  const words = Object.entries(scenes).map(([name, [eye, focus, build]]) => {
    const canvas = document.querySelector(`#word-${name}`);
    return { card: canvas.parentElement, picture: makePicture(canvas, eye, focus, build, true) };
  });
  // One word plays at a time: they take turns, or the visitor picks one.
  let turn = 0,
    picked = null;
  function play(chosen) {
    words.forEach(({ card, picture }, i) => {
      picture.playing = i === chosen;
      card.classList.toggle("on", i === chosen);
    });
  }
  words.forEach(({ card }, i) => {
    card.onpointerenter = card.onfocus = () => play((picked = i));
    card.onpointerleave = card.onblur = () => (picked = null);
  });
  words[2].picture.clock = 1.6; // each one waits in a pose that shows its meaning
  words[6].picture.clock = 0.72;
  words[7].picture.clock = 1.5;
  play(0);
  setInterval(() => {
    if (picked === null) play((turn = (turn + 1) % words.length));
  }, 3600);
}
