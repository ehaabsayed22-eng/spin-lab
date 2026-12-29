// The 3D models: table, racket, ball, ball paths and the landscape of shots. x runs along the table, y is up
// and z is across it, all in metres.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const LENGTH = 2.74,
  WIDTH = 1.525,
  NET = 0.1525,
  BALL = 0.02;
export const ORANGE = "#ff8a2a",
  BLUE = "#35b6ff";
const FLOOR = -0.76;

const real = (color, roughness, more = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, ...more });
const flat = (color, more = {}) =>
  new THREE.MeshBasicMaterial({ color, toneMapped: false, ...more }); // for data: always exactly this colour

// Draws a small picture with code and uses it as the surface of something
function surface(width, height, draw, color = true) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const speckle = (low, high) => (pen, width, height) => {
  const image = pen.createImageData(width, height);
  for (let i = 0; i < image.data.length; i += 4)
    image.data.set([0, 1, 2].fill(low + Math.random() * (high - low)).concat(255), i);
  pen.putImageData(image, 0, 0);
};
const wood = surface(256, 512, (pen, width, height) => {
  pen.fillStyle = "#d8ae78";
  pen.fillRect(0, 0, width, height);
  for (let i = 0; i < 240; i++) {
    pen.strokeStyle = `rgb(${110 + Math.random() * 40} ${65 + Math.random() * 25} 25 / ${0.05 + Math.random() * 0.16})`;
    pen.lineWidth = 0.5 + Math.random() * 1.8;
    const x = Math.random() * width,
      bend = (Math.random() - 0.5) * 14;
    pen.beginPath();
    pen.moveTo(x, 0);
    pen.bezierCurveTo(x + bend, height * 0.3, x - bend, height * 0.7, x + bend / 2, height);
    pen.stroke();
  }
});
const veneer = wood.clone(),
  handle = wood.clone();
veneer.repeat.set(7, 6);
handle.repeat.set(24, 7);
const grain = surface(256, 256, speckle(110, 150), false);
const boards = () =>
  surface(2048, 2048, (pen, width, height) => {
    const across = 28,
      board = height / across;
    for (let row = 0; row < across; row++) {
      for (let x = -Math.random() * 500; x < width; ) {
        const long = 380 + Math.random() * 420,
          tone = Math.random();
        pen.fillStyle = `rgb(${150 + tone * 38} ${98 + tone * 30} ${52 + tone * 20})`;
        pen.fillRect(x, row * board, long, board);
        for (let i = 0; i < 26; i++) {
          pen.strokeStyle = `rgb(70 36 12 / ${0.04 + Math.random() * 0.13})`;
          pen.lineWidth = 0.6 + Math.random() * 1.6;
          const y = row * board + Math.random() * board,
            bend = (Math.random() - 0.5) * 12;
          pen.save();
          pen.beginPath();
          pen.rect(x, row * board, long, board);
          pen.clip();
          pen.beginPath();
          pen.moveTo(x, y);
          pen.bezierCurveTo(x + long * 0.3, y + bend, x + long * 0.7, y - bend, x + long, y);
          pen.stroke();
          pen.restore();
        }
        pen.fillStyle = "rgb(25 12 4 / 0.75)";
        pen.fillRect(x, row * board, 2, board);
        x += long;
      }
      pen.fillStyle = "rgb(25 12 4 / 0.7)";
      pen.fillRect(0, row * board, width, 1.6);
    }
  });

// A dark hall with ceiling lamps, for the reflections
function hall() {
  const room = new THREE.Scene(),
    glow = strength =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1, 0.97, 0.92).multiplyScalar(strength),
        side: THREE.DoubleSide,
      });
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(24, 9, 18),
    new THREE.MeshBasicMaterial({ color: "#3a3d44", side: THREE.BackSide }),
  );
  walls.position.y = 3;
  room.add(walls);
  for (const x of [-7.5, -2.5, 2.5, 7.5])
    for (const z of [-5.5, -1.8, 1.8, 5.5]) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.5).rotateX(Math.PI / 2), glow(26));
      lamp.position.set(x, 7.2, z);
      room.add(lamp);
    }
  const windows = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.6), glow(3.2));
  windows.position.set(0, 5, -8.9);
  room.add(windows);
  return room;
}

function setUp(renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return new THREE.PMREMGenerator(renderer).fromScene(hall(), 0.015).texture;
}

function makeScene(studio, reach, shadow = 1024) {
  const scene = new THREE.Scene(),
    lamp = new THREE.SpotLight("#fff4e6", 25 * reach * reach, 0, 0.62, 0.9);
  scene.environment = studio;
  scene.environmentIntensity = 0.5;
  lamp.position.set(-0.9 * reach, 3.1 * reach, 1.5 * reach);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(shadow, shadow);
  lamp.shadow.radius = 9;
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.004 * reach;
  lamp.shadow.camera.near = reach;
  lamp.shadow.camera.far = 6 * reach;
  const front = new THREE.DirectionalLight("#dfe8ff", 0.75);
  front.position.set(0.5, 0.7, 3);
  scene.add(lamp, lamp.target, front);
  return { scene, lamp };
}

function makeCamera(eye, focus) {
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
  camera.position.set(...eye);
  camera.lookAt(...focus);
  return camera;
}

const shadowed = mesh => {
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

// A 3D view the visitor can turn
export function makeView(canvas, eye, focus) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const { scene, lamp } = makeScene(setUp(renderer), 1, 2048),
    camera = makeCamera(eye, focus),
    controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  lamp.target.position.set(LENGTH / 2, 0, 0);
  lamp.position.x += LENGTH / 2;
  function refocus() {
    camera.position.set(...eye);
    controls.target.set(...focus);
  }
  function size() {
    const { clientWidth: width, clientHeight: height } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = Math.min(70, 32 * Math.max(1, 1.9 / camera.aspect)); // a narrow screen still shows the whole table
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  new ResizeObserver(size).observe(canvas);
  refocus();
  controls.update();
  return {
    canvas,
    scene,
    camera,
    controls,
    refocus,
    render() {
      controls.update();
      renderer.render(scene, camera);
    },
  };
}

// Small moving pictures. They all share one hidden 3D canvas, because a browser only allows a few of those.
const BOARD = [1400, 900],
  pictures = [];
let board, studio, venue;

// The blurred room behind the small pictures
const OBJECT = new THREE.Vector3(0.7, 0.36, 0.45); // where a racket or ball is held, above the table
function photographRoom(picture, width, height) {
  if (!venue) {
    venue = makeScene(studio, 1).scene;
    venue.table = new THREE.Group();
    addTable(venue.table);
    venue.add(venue.table);
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 9),
      new THREE.MeshBasicMaterial({ color: "#07080c" }),
    );
    wall.position.set(1.4, 2, -7);
    venue.add(wall);
    for (let i = -4; i <= 5; i++) {
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 0.04), real("#0c2c66", 0.6)),
        light = new THREE.Mesh(
          new THREE.CircleGeometry(0.13, 24),
          new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd9a8").multiplyScalar(16) }),
        );
      barrier.position.set(i * 1.62, FLOOR + 0.4, -3.4);
      light.position.set(i * 0.95 + 0.3, 0.95 + (i % 2) * 0.42, -6.5);
      venue.add(barrier, light);
    }
  }
  const { camera } = picture,
    eye = camera.position.clone(),
    whole = eye.length() > 1;
  venue.table.visible = !whole;
  if (!whole) camera.position.add(OBJECT);
  board.setViewport(0, 0, width, height);
  board.render(venue, camera);
  camera.position.copy(eye);

  const photo = Object.assign(document.createElement("canvas"), {
      width: width / 2,
      height: height / 2,
    }),
    pen = photo.getContext("2d");
  const spread = photo.height * (whole ? 0.025 : 0.055),
    layers = 70;
  for (let i = 0; i < layers; i++) {
    const far = Math.sqrt(i / layers) * spread,
      turn = i * 2.4;
    pen.globalAlpha = 1 / (i + 1);
    pen.drawImage(
      board.domElement,
      0,
      BOARD[1] - height,
      width,
      height,
      Math.cos(turn) * far - spread,
      Math.sin(turn) * far - spread,
      photo.width + spread * 2,
      photo.height + spread * 2,
    );
  }
  picture.scene.background?.dispose();
  picture.scene.background = Object.assign(new THREE.CanvasTexture(photo), {
    colorSpace: THREE.SRGBColorSpace,
  });
}

export function makePicture(canvas, eye, focus, build, inRoom = false) {
  if (!board) {
    board = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    board.setSize(...BOARD, false);
    studio = setUp(board);
  }
  const reach = Math.hypot(...eye) > 1 ? 1 : 0.14,
    { scene, lamp } = makeScene(studio, reach);
  lamp.target.position.set(...focus);
  lamp.position.x += focus[0];
  const picture = {
    canvas,
    scene,
    camera: makeCamera(eye, focus),
    move: build(scene),
    visible: false,
    clock: 1,
    playing: true,
    inRoom,
  };
  new IntersectionObserver(([entry]) => (picture.visible = entry.isIntersecting)).observe(canvas);
  pictures.push(picture);
  return picture;
}
export function drawPictures(passed, all = false) {
  for (const picture of pictures) {
    const { canvas, scene, camera, move } = picture;
    if (!all && !(picture.visible && picture.playing)) continue;
    picture.clock += passed;
    const ratio = Math.min(
      devicePixelRatio,
      2,
      BOARD[0] / canvas.clientWidth,
      BOARD[1] / canvas.clientHeight,
    );
    const width = Math.round(canvas.clientWidth * ratio),
      height = Math.round(canvas.clientHeight * ratio);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      if (picture.inRoom) photographRoom(picture, width, height);
    }
    move(picture.clock);
    board.setViewport(0, 0, width, height);
    board.render(scene, camera);
    const pen = canvas.getContext("2d");
    pen.clearRect(0, 0, width, height);
    pen.drawImage(board.domElement, 0, BOARD[1] - height, width, height, 0, 0, width, height);
  }
}

// Every scene shows the same table, so its parts are only made once.
let table;
export function addTable(scene) {
  scene.add((table ??= buildTable()).clone());
}

function buildTable() {
  const scene = new THREE.Group();
  const half = WIDTH / 2,
    middle = LENGTH / 2;
  const add = (geometry, material, x, y, z) => {
    const mesh = shadowed(new THREE.Mesh(geometry, material));
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  const steel = real("#343942", 0.48, {
      metalness: 0.35,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
    }),
    chrome = real("#c3c8d0", 0.24, { metalness: 1 });
  const black = real("#0e0f11", 0.72),
    tape = real("#f1f1ee", 0.8),
    hub = real("#7d838d", 0.5);

  // The two halves, with their lines
  const lines = surface(2048, 2280, (pen, width, height) => {
    pen.fillStyle = "#0b4a9c";
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = "#f4f5f6";
    const side = (0.02 / (LENGTH / 2)) * width,
      edge = (0.02 / WIDTH) * height;
    pen.fillRect(0, 0, side, height);
    pen.fillRect(0, 0, width, edge);
    pen.fillRect(0, height - edge, width, edge);
    pen.fillRect(0, height / 2 - 2.5, width, 5);
  });
  const rough = grain.clone();
  rough.repeat.set(11, 12);
  const top = real("#fff", 0.36, {
      map: lines,
      bumpMap: rough,
      bumpScale: 0.35,
      roughnessMap: rough,
    }),
    rim = real("#0a3a7c", 0.42, { clearcoat: 0.3 });
  const name = surface(1024, 128, (pen, width, height) => {
    pen.fillStyle = "#fff";
    pen.font = "700 92px Figtree, Arial";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText("SPIN LAB", width / 2, height / 2 + 6);
  });
  for (const end of [0, 1]) {
    const x = end ? LENGTH * 0.75 + 0.0015 : LENGTH / 4 - 0.0015,
      out = end ? 1 : -1;
    add(new RoundedBoxGeometry(middle - 0.003, 0.025, WIDTH, 4, 0.0035), rim, x, -0.0129, 0);
    const paint = add(
      new THREE.PlaneGeometry(middle - 0.007, WIDTH - 0.004).rotateX(-Math.PI / 2),
      top,
      x,
      0,
      0,
    );
    paint.rotation.y = end ? Math.PI : 0;
    paint.castShadow = false;

    // The frame under the top
    for (const side of [-1, 1]) {
      add(
        new RoundedBoxGeometry(middle - 0.07, 0.058, 0.026, 2, 0.005),
        rim,
        x,
        -0.054,
        side * (half - 0.035),
      );
      const label = add(
        new THREE.PlaneGeometry(0.4, 0.05),
        real("#fff", 0.6, { map: name, transparent: true }),
        x,
        -0.054,
        side * (half - 0.0215),
      );
      label.rotation.y = side > 0 ? 0 : Math.PI;
      label.castShadow = false;
    }
    for (const dx of [-0.64, 0, 0.64])
      add(new RoundedBoxGeometry(0.03, 0.05, WIDTH - 0.1, 2, 0.005), steel, x + dx, -0.05, 0);

    // Legs and wheels
    const foot = middle + out * 1.0,
      near = middle + out * 0.3;
    for (const z of [-0.58, 0.58]) {
      add(new RoundedBoxGeometry(0.05, 0.63, 0.03, 3, 0.007), steel, foot, -0.385, z);
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 16), chrome, foot, FLOOR + 0.045, z);
      add(new THREE.CylinderGeometry(0.024, 0.03, 0.02, 32), black, foot, FLOOR + 0.011, z);
      add(new RoundedBoxGeometry(0.05, 0.57, 0.03, 3, 0.007), steel, near, -0.355, z);
      for (const beside of [-0.017, 0.017])
        add(
          new RoundedBoxGeometry(0.03, 0.075, 0.004, 2, 0.0015),
          chrome,
          near,
          FLOOR + 0.082,
          z + beside,
        );
      add(
        new THREE.CylinderGeometry(0.05, 0.05, 0.022, 48).rotateX(Math.PI / 2),
        black,
        near,
        FLOOR + 0.05,
        z,
      );
      add(new THREE.TorusGeometry(0.043, 0.0095, 16, 48), black, near, FLOOR + 0.0525, z);
      add(
        new THREE.CylinderGeometry(0.03, 0.03, 0.026, 40).rotateX(Math.PI / 2),
        hub,
        near,
        FLOOR + 0.05,
        z,
      );
      add(
        new THREE.CylinderGeometry(0.007, 0.007, 0.046, 20).rotateX(Math.PI / 2),
        chrome,
        near,
        FLOOR + 0.05,
        z,
      );
      const brake = add(
        new RoundedBoxGeometry(0.045, 0.008, 0.026, 2, 0.003),
        real("#b3161f", 0.5),
        near + out * 0.05,
        FLOOR + 0.1,
        z,
      );
      brake.rotation.z = out * 0.35;
      const brace = add(
        new RoundedBoxGeometry(0.018, 0.78, 0.012, 2, 0.003),
        steel,
        (foot + near) / 2,
        -0.33,
        z - Math.sign(z) * 0.024,
      );
      brace.rotation.z = out * 1.1;
      for (const [bx, by] of [
        [near + out * 0.02, -0.5],
        [foot - out * 0.02, -0.16],
      ])
        add(
          new THREE.CylinderGeometry(0.008, 0.008, 0.044, 16).rotateX(Math.PI / 2),
          chrome,
          bx,
          by,
          z,
        );
    }
    for (const at of [foot, near])
      add(
        new RoundedBoxGeometry(0.03, 0.03, 1.13, 2, 0.005),
        steel,
        at,
        at === foot ? -0.6 : -0.57,
        0,
      );
  }

  // The net
  const reach = half + 0.1525,
    cords = surface(64, 64, pen => {
      pen.strokeStyle = "#c9d3e2";
      pen.lineWidth = 15;
      pen.strokeRect(0, 0, 64, 64);
    });
  cords.repeat.set((reach * 2) / 0.0125, NET / 0.0125);
  const mesh = add(
    new THREE.PlaneGeometry(reach * 2, NET - 0.012).rotateY(Math.PI / 2),
    real("#fff", 0.9, { map: cords, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
    middle,
    NET / 2 - 0.004,
    0,
  );
  mesh.castShadow = false;
  add(new RoundedBoxGeometry(0.005, 0.015, reach * 2, 2, 0.002), tape, middle, NET - 0.0075, 0);
  add(new THREE.BoxGeometry(0.004, 0.006, reach * 2), black, middle, 0.005, 0);
  for (const side of [-1, 1]) {
    add(
      new THREE.CylinderGeometry(0.008, 0.008, NET + 0.03, 24),
      steel,
      middle,
      NET / 2 - 0.012,
      side * reach,
    );
    add(new THREE.SphereGeometry(0.0105, 24, 16), black, middle, NET + 0.004, side * reach);
    add(
      new RoundedBoxGeometry(0.05, 0.012, 0.19, 3, 0.004),
      steel,
      middle,
      0.0062,
      side * (half + 0.06),
    );
    add(
      new RoundedBoxGeometry(0.05, 0.012, 0.11, 3, 0.004),
      steel,
      middle,
      -0.075,
      side * (half + 0.012),
    );
    add(
      new RoundedBoxGeometry(0.05, 0.095, 0.012, 3, 0.004),
      steel,
      middle,
      -0.034,
      side * (half + 0.062),
    );
    add(
      new THREE.CylinderGeometry(0.006, 0.006, 0.06, 16),
      chrome,
      middle,
      -0.06,
      side * (half - 0.02),
    );
    add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.014, 10),
      black,
      middle,
      -0.096,
      side * (half - 0.02),
    );
  }

  const round = (inner, outer) =>
    surface(
      512,
      512,
      pen => {
        const glow = pen.createRadialGradient(256, 256, 0, 256, 256, 256);
        glow.addColorStop(inner, "#fff");
        glow.addColorStop((inner + outer) / 2, "#6b6b6b");
        glow.addColorStop(outer, "#000");
        pen.fillStyle = glow;
        pen.fillRect(0, 0, 512, 512);
      },
      false,
    );
  const oak = boards();
  oak.repeat.set(2, 2);
  const floor = add(
    new THREE.PlaneGeometry(7.4, 5.6).rotateX(-Math.PI / 2),
    real("#b0a49a", 0.34, {
      map: oak,
      alphaMap: round(0.12, 0.98),
      transparent: true,
      clearcoat: 0.5,
      clearcoatRoughness: 0.16,
    }),
    middle,
    FLOOR,
    0,
  );
  floor.castShadow = false;
  const shade = add(
    new THREE.PlaneGeometry(3.5, 2.3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: "#000",
      alphaMap: round(0.1, 1),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
    middle,
    FLOOR + 0.002,
    0,
  );
  shade.castShadow = shade.receiveShadow = false;
  return scene;
}

// A racket the size of a real one. Its red side
// faces +x, the blade is centred on the group and the handle points down.
export function addRacket(scene, { clear, paint } = {}) {
  const racket = new THREE.Group(),
    more = clear ? { transparent: true, opacity: clear } : {};
  const blade = new THREE.Shape();
  blade.moveTo(-0.013, -0.092);
  blade.bezierCurveTo(-0.018, -0.074, -0.05, -0.072, -0.066, -0.042);
  blade.bezierCurveTo(-0.084, -0.006, -0.077, 0.079, 0, 0.079);
  blade.bezierCurveTo(0.077, 0.079, 0.084, -0.006, 0.066, -0.042);
  blade.bezierCurveTo(0.05, -0.072, 0.018, -0.074, 0.013, -0.092);
  const sheet = new THREE.Shape();
  sheet.moveTo(-0.047, -0.063);
  sheet.lineTo(0.047, -0.063);
  sheet.bezierCurveTo(0.055, -0.058, 0.061, -0.051, 0.0655, -0.042);
  sheet.bezierCurveTo(0.083, -0.006, 0.0762, 0.0782, 0, 0.0782);
  sheet.bezierCurveTo(-0.0762, 0.0782, -0.083, -0.006, -0.0655, -0.042);
  sheet.bezierCurveTo(-0.061, -0.051, -0.055, -0.058, -0.047, -0.063);
  const layer = (part, shape, thickness, x, material, soft = 0.0003) => {
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness - soft * 2,
      bevelSize: soft,
      bevelThickness: soft,
      bevelOffset: -soft,
      bevelSegments: 3,
      curveSegments: 48,
    });
    const mesh = new THREE.Mesh(geometry.translate(0, 0, soft), paint ? paint(part) : material);
    mesh.rotation.y = Math.PI / 2;
    mesh.position.x = x;
    racket.add(clear ? mesh : shadowed(mesh));
  };
  const light = real("#fff", 0.6, { map: veneer, ...more }),
    dark = real("#9a6a3d", 0.7, more),
    sponge = real("#e8b84a", 0.95, more);
  [light, dark, light, dark, light].forEach((ply, i) =>
    layer(i % 2 ? "dark wood" : "wood", blade, 0.0012, -0.003 + i * 0.0012, ply, 0.0001),
  );
  const rubber = {
    bumpMap: grain,
    bumpScale: 0.05,
    clearcoat: 0.35,
    clearcoatRoughness: 0.38,
    ...more,
  };
  layer("sponge", sheet, 0.0019, 0.003, sponge);
  layer("red", sheet, 0.0016, 0.0049, real("#b00a18", 0.5, rubber));
  layer("sponge", sheet, 0.0019, -0.0049, sponge);
  layer("black", sheet, 0.0016, -0.0065, real("#131416", 0.46, rubber));

  // The handle
  const grip = new THREE.Shape();
  grip.moveTo(-0.0125, -0.076);
  grip.bezierCurveTo(-0.0125, -0.115, -0.0135, -0.145, -0.0172, -0.177);
  grip.lineTo(0.0172, -0.177);
  grip.bezierCurveTo(0.0135, -0.145, 0.0125, -0.115, 0.0125, -0.076);
  layer("wood", grip, 0.006, -0.003, light, 0.0001);
  for (const side of [1, -1])
    layer(
      "handle",
      grip,
      0.0085,
      side > 0 ? 0.003 : -0.0115,
      real("#c98a55", 0.42, { map: handle, clearcoat: 0.3, clearcoatRoughness: 0.4, ...more }),
      0.0034,
    );
  const band = new THREE.Shape(
    [
      [-0.003, -0.08],
      [0.003, -0.08],
      [0.0036, -0.175],
      [-0.0036, -0.175],
    ].map(point => new THREE.Vector2(...point)),
  );
  layer("band", band, 0.0008, 0.0111, real("#7a1420", 0.5, more), 0.0001);
  scene.add(racket);
  return racket;
}

// Half orange, half white, so you can see it spin
let ballPaint;
export function addBall(scene, size = 1) {
  ballPaint ??= surface(1024, 512, (pen, width, height) => {
    pen.fillStyle = "#f7f5ef";
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = "#ff7a14";
    pen.fillRect(0, 0, width / 2, height);
    pen.fillStyle = "rgb(0 0 0 / 0.16)";
    pen.fillRect(width / 2 - 1.5, 0, 3, height);
    pen.fillRect(0, 0, 2, height);
    pen.textAlign = "center";
    for (const [x, ink] of [
      [0.25, "#5a2200"],
      [0.75, "#1d2a44"],
    ]) {
      pen.fillStyle = ink;
      pen.font = "600 40px Figtree, Arial";
      pen.fillText("SPIN LAB", width * x, height * 0.52);
      pen.font = "34px Arial";
      pen.fillText("★ ★ ★", width * x, height * 0.6);
    }
  });
  const ball = shadowed(
    new THREE.Mesh(
      new THREE.SphereGeometry(BALL * size, 64, 48),
      real("#fff", 0.5, {
        map: ballPaint,
        sheen: 0.4,
        sheenRoughness: 0.6,
        bumpMap: grain,
        bumpScale: 0.03,
      }),
    ),
  );
  ball.geometry.rotateX(Math.PI / 2); // the colours meet at the spin axis, which points across the table
  scene.add(ball);
  return {
    ball,
    place([x, y, turned]) {
      ball.position.set(x, y + BALL * (size - 1), 0);
      ball.rotation.z = -turned;
    },
  };
}

export function addPath(scene, color, thickness = 0.006, dashed = false) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), flat(color));
  if (dashed) {
    const dash = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255, 255, 255, 255, 0]),
      2,
      1,
    );
    dash.wrapS = THREE.RepeatWrapping;
    dash.repeat.x = 55;
    dash.needsUpdate = true;
    Object.assign(mesh.material, { map: dash, alphaTest: 0.5 });
  }
  const edge = new THREE.Mesh(new THREE.BufferGeometry(), flat("#000", { side: THREE.BackSide })); // a dark outline, so it stands out from the table
  edge.visible = !dashed;
  scene.add(mesh, edge);
  return {
    draw(path, color) {
      const curve = new THREE.CatmullRomCurve3(path.map(([x, y]) => new THREE.Vector3(x, y, 0)));
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(curve, path.length * 2, thickness, 8);
      edge.geometry.dispose();
      edge.geometry = new THREE.TubeGeometry(curve, path.length * 2, thickness * 1.7, 8);
      if (color) mesh.material.color.set(color);
    },
  };
}

// A see-through sheet from the path down to the table, which makes the height easy to read
export function addCurtain(scene) {
  const mesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  scene.add(mesh);
  return {
    draw(path, color) {
      const { r, g, b } = new THREE.Color(color),
        points = [],
        colors = [],
        index = [];
      path
        .filter(([x]) => x >= 0 && x <= LENGTH)
        .forEach(([x, y], i) => {
          points.push(x, y, 0, x, 0.002, 0);
          colors.push(r, g, b, 0.45, r, g, b, 0.06);
          if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
        });
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      mesh.geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
      mesh.geometry.setIndex(index);
    },
  };
}

export function addSpot(scene) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.05, 0.072, 48).rotateX(-Math.PI / 2),
    flat("#fff"),
  );
  ring.add(
    new THREE.Mesh(
      new THREE.RingGeometry(0.042, 0.08, 48).rotateX(-Math.PI / 2).translate(0, -0.0008, 0),
      flat("#000"),
    ),
  );
  scene.add(ring);
  return {
    place(x, color) {
      ring.visible = x !== null;
      if (ring.visible) {
        ring.position.set(x, 0.004, 0);
        ring.material.color.set(color);
      }
    },
  };
}

// A curved arrow round the z axis. Angles are in degrees, anticlockwise from +x.
export function addArrow(scene, radius, from, to, color = ORANGE, thickness = 0.0025) {
  const arrow = new THREE.Group(),
    sweep = THREE.MathUtils.degToRad(to - from),
    end = THREE.MathUtils.degToRad(to);
  const arc = new THREE.Mesh(
    new THREE.TorusGeometry(radius, thickness, 10, 60, Math.abs(sweep)),
    flat(color),
  );
  arc.rotation.z = THREE.MathUtils.degToRad(Math.min(from, to));
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(thickness * 3.4, thickness * 8, 20),
    flat(color),
  );
  tip.position.set(Math.cos(end) * radius, Math.sin(end) * radius, 0);
  tip.rotation.z = end + (sweep > 0 ? 0 : Math.PI);
  arrow.add(arc, tip);
  scene.add(arrow);
  return arrow;
}

// A straight arrow that can be pointed again and again
export function addPointer(scene, color, thickness = 0.004) {
  const pointer = new THREE.Group(),
    stem = new THREE.Mesh(
      new THREE.CylinderGeometry(thickness, thickness, 1, 16).translate(0, 0.5, 0),
      flat(color),
    );
  const tip = new THREE.Mesh(new THREE.ConeGeometry(thickness * 3, thickness * 8, 24), flat(color));
  pointer.add(stem, tip);
  pointer.children.forEach(part => {
    part.material.depthTest = false;
    part.renderOrder = 5;
  });
  scene.add(pointer);
  return {
    pointer,
    point([x, y], [dx, dy]) {
      const long = Math.hypot(dx, dy);
      pointer.visible = long > 0.004;
      if (!pointer.visible) return;
      pointer.position.set(x, y, 0);
      pointer.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      stem.scale.y = long;
      tip.position.y = long;
    },
  };
}

// A landscape of spin: blue valleys are backspin, white is none and orange hills are topspin.
export function addLandscape(scene, rows, height = 0.62) {
  const n = rows.length,
    most = Math.max(...rows.flat().map(Math.abs));
  const colours = {
    low: new THREE.Color("#0a84d8"),
    none: new THREE.Color("#a9adb5"),
    high: new THREE.Color("#ff6a0a"),
  };
  const points = [],
    colors = [],
    faces = [],
    lines = [];
  rows.forEach((row, i) =>
    row.forEach((value, j) => {
      const t = value / most,
        k = i * n + j,
        c = colours.none
          .clone()
          .lerp(t < 0 ? colours.low : colours.high, Math.min(1, Math.abs(t) * 2));
      points.push(i / (n - 1) - 0.5, (t * height) / 2, j / (n - 1) - 0.5);
      colors.push(c.r, c.g, c.b);
      if (i < n - 1 && j < n - 1) faces.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
      if (i < n - 1 && j % 2 === 0) lines.push(k, k + n);
      if (j < n - 1 && i % 2 === 0) lines.push(k, k + 1);
    }),
  );
  const position = new THREE.Float32BufferAttribute(points, 3);
  const hills = new THREE.BufferGeometry()
    .setAttribute("position", position)
    .setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
    .setIndex(faces);
  hills.computeVertexNormals();
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      hills,
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 0.5,
        clearcoat: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: 1,
      }),
    ),
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute("position", position).setIndex(lines),
      new THREE.LineBasicMaterial({ color: "#000", transparent: true, opacity: 0.28 }),
    ),
  );
  scene.add(group);
  return group;
}
