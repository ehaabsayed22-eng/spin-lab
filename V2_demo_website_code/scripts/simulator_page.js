import "./menu.js";
import * as THREE from "three";
import { makeChart } from "./chart.js";
import {
  addBall,
  addCurtain,
  addPath,
  addPointer,
  addRacket,
  addSpot,
  addTable,
  BALL,
  BLUE,
  LENGTH,
  makeView,
  ORANGE,
} from "./table_and_racket.js";
import { simulateShot } from "./physics_simulation.js";
import {
  address,
  fromAddress,
  sameShot,
  SETTINGS,
  SHOTS,
  spinName,
  USUAL,
} from "./swing_settings.js";

const $ = selector => document.querySelector(selector),
  $$ = selector => [...document.querySelectorAll(selector)];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (...n) => new THREE.Vector3(...n);
const START = [-0.3, 0.25],
  SNAP = 0.03,
  BEFORE = -0.2; // the same as in simulation.py
const VIEWS = {
  side: [
    [1.75, 0.95, 3.5],
    [1.2, 0.05, 0],
  ],
  close: [
    [-0.1, 0.38, 0.72],
    [-0.24, 0.235, 0],
  ],
  player: [
    [-1.55, 0.85, 0.55],
    [1.1, 0.0, 0],
  ],
  above: [
    [1.3, 3.6, 0.9],
    [1.3, 0, 0],
  ],
};
let values = fromAddress(SHOTS.Loop),
  shot = null;

const view = makeView($("#view"), ...VIEWS.side),
  { scene, camera, controls } = view;
controls.minDistance = 0.3;
controls.maxDistance = 8;
addTable(scene);
const curtain = addCurtain(scene),
  plain = addPath(scene, "#d5ddec", 0.0035, true),
  bent = addPath(scene, ORANGE, 0.006);
const spot = addSpot(scene),
  { place, ball } = addBall(scene, 1),
  racket = addRacket(scene),
  hand = new THREE.Group();
const push = addPointer(scene, "#ffffff", 0.0022),
  rub = addPointer(scene, ORANGE, 0.0022);
hand.add(racket);
scene.add(hand);
const lamp = new THREE.PointLight("#ffffff", 0.9, 1.3); // lifts the dark rubber off the dark hall
lamp.position.set(START[0] + 0.15, START[1] + 0.3, 0.6);
scene.add(lamp);

function pose(time) {
  const [nx, ny] = shot.normal,
    [sx, sy] = shot.direction,
    reach = values.hit_distance;
  // Speed builds up before contact and fades during the follow-through. The wrist only pushes in the last moments.
  const travel = time < 0 ? time : 0.05 * (1 - Math.exp(-time / 0.05)),
    pushing = Math.max(time, -SNAP);
  const slower = shot.angular_velocity - shot.angular_acceleration * SNAP; // the wrist's speed before the snap
  const turned =
    time > 0
      ? shot.angular_velocity * travel
      : shot.angular_velocity * pushing +
        (shot.angular_acceleration * pushing ** 2) / 2 +
        slower * Math.min(0, time + SNAP);
  const gap = BALL + 0.0068,
    swing = V(sx, sy, 0);
  hand.position.set(
    START[0] - nx * gap + sx * values.hand_speed * travel,
    START[1] - ny * gap + sy * values.hand_speed * travel,
    reach,
  );
  hand.quaternion.setFromAxisAngle(V(0, 0, -1).cross(swing), turned);
  racket.position.set(0, 0, -reach);
  racket.quaternion
    .setFromEuler(new THREE.Euler(0, 0, (-values.racket_angle * Math.PI) / 180))
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2));

  if (time < 0)
    place([
      START[0] - values.ball_speed_in * time,
      START[1] - 4.9 * time * time,
      values.spin_in * 2 * Math.PI * -time,
    ]);
  else {
    const step = Math.min(time * 100, shot.path.length - 1.001),
      i = Math.floor(step);
    place(shot.path[i].map((value, k) => value + (shot.path[i + 1][k] - value) * (step - i)));
  }
  const near = $("#forces").ariaPressed === "true" && Math.abs(time) < 0.012;
  push.pointer.visible = rub.pointer.visible = near;
  $(".hint").textContent = near
    ? "White: the push. Orange: the rub, which makes the spin."
    : "Drag to turn, scroll or pinch to zoom";
  if (near) {
    const along = shot.velocity[0] * nx + shot.velocity[1] * ny + values.ball_speed_in * nx,
      across = ((shot.spin + values.spin_in * 2 * Math.PI) * BALL * 2) / 3,
      scale = 0.12 / Math.hypot(along, across);
    push.point(START, [nx * along * scale, ny * along * scale]);
    rub.point(
      [START[0] - nx * BALL, START[1] - ny * BALL],
      [-ny * across * scale, nx * across * scale],
    );
  }
}

const RATES = [0.05, 0.1, 0.25, 1],
  timeline = $("#time"),
  play = $("#play"),
  rate = $("#rate");
let time = 0.35,
  playing = false,
  pace = 0.25,
  end = 1;
timeline.min = BEFORE;
timeline.step = 0.001;
function setPlaying(on) {
  playing = on;
  play.ariaLabel = on ? "Pause" : "Play";
  play
    .querySelector("path")
    .setAttribute("d", on ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5l11 7-11 7z");
}
function showTime() {
  timeline.value = time;
  $("#clock").textContent =
    Math.abs(time) < 0.004
      ? "Contact"
      : `${Math.abs(time).toFixed(2)} s ${time < 0 ? "before" : "after"} contact`;
}
play.onclick = () => {
  if (!playing && time >= end - 0.01) time = BEFORE;
  if (!playing && time < 0) go("close", 0.6);
  setPlaying(!playing);
  following = true;
};
timeline.oninput = () => {
  setPlaying(false);
  time = +timeline.value;
  showTime();
};
const showRate = () => (rate.textContent = `${pace}×`);
rate.onclick = () => {
  pace = RATES[(RATES.indexOf(pace) + 1) % RATES.length];
  showRate();
};
showRate();
$("#forces").onclick = e => {
  const on = e.currentTarget.ariaPressed !== "true";
  e.currentTarget.ariaPressed = on;
  if (on) {
    setPlaying(false);
    time = 0;
    showTime();
    go("close");
  }
};

// The camera glides to a view, and stops as soon as you drag it
let glide = null,
  following = false;
function go(name, seconds = 0.9) {
  const [eye, focus] = VIEWS[name];
  glide = {
    from: camera.position.clone(),
    to: V(...eye),
    look: controls.target.clone(),
    at: V(...focus),
    left: seconds,
    seconds,
  };
  $$("[data-view]").forEach(button => (button.ariaPressed = button.dataset.view === name));
}
controls.addEventListener("start", () => {
  glide = null;
  following = false;
  $$("[data-view]").forEach(button => (button.ariaPressed = false));
});
$$("[data-view]").forEach(
  button =>
    (button.onclick = () => {
      following = false;
      go(button.dataset.view);
    }),
);
$("#refocus").onclick = () => {
  following = false;
  go("side");
};

let before = 0;
(function tick(now = 0) {
  requestAnimationFrame(tick);
  const passed = Math.min(now - before, 60) / 1000;
  before = now;
  if (!shot) return;
  if (playing) {
    const slowed = 0.12 + 0.88 * Math.min(1, Math.max(0, (Math.abs(time) - 0.012) / 0.1));
    const was = time;
    time += passed * pace * slowed;
    if (was < 0.05 && time >= 0.05 && following) go("side", 1.4);
    if (time >= end) {
      time = end;
      setPlaying(false);
    }
    showTime();
  }
  if (glide) {
    glide.left = Math.max(0, glide.left - passed);
    const t = 1 - glide.left / glide.seconds,
      e = t * t * (3 - 2 * t);
    camera.position.lerpVectors(glide.from, glide.to, e);
    controls.target.lerpVectors(glide.look, glide.at, e);
    if (!glide.left) glide = null;
  }
  pose(time);
  view.render();
})();

const form = $(".settings"),
  MAIN = 4;
const inputs = {};
form.innerHTML =
  Object.entries(SETTINGS)
    .map(
      (
        [key, { label, low, high, step, note }],
        i,
      ) => `${i === MAIN ? '<details class="more"><summary>More settings</summary><div>' : ""}
  <div class="setting"><label for="${key}">${label}</label><output id="${key}-value" for="${key}"></output>
    <input type="range" id="${key}" min="${low}" max="${high}" step="${step}" aria-describedby="${key}-note"><p class="note" id="${key}-note">${note}</p></div>`,
    )
    .join("") + "</div></details>";
Object.keys(SETTINGS).forEach(key => {
  inputs[key] = $(`#${key}`);
  inputs[key].oninput = () => {
    values[key] = +inputs[key].value;
    update();
  };
});
form.onsubmit = e => e.preventDefault();
$("#presets").innerHTML = Object.keys(SHOTS)
  .map(name => `<button>${name}</button>`)
  .join("");
$$("#presets button").forEach(
  button =>
    (button.onclick = () => {
      values = { ...USUAL, ...SHOTS[button.textContent] };
      update();
      time = BEFORE;
      following = true;
      go("close", 0.6);
      if (!calm) setPlaying(true);
    }),
);

const charts = Object.fromEntries(
  ["racket_angle", "contact_angle", "friction"].map(key => [
    key,
    makeChart($(`#chart-${key}`), {
      unit: "rev/s",
      say: (x, i) =>
        `${SETTINGS[key].show(+x.toFixed(key === "friction" ? 2 : 0))}: ${Math.abs(shot.sweeps[key].y[i]).toFixed(0)} rev/s ${spinName(shot.sweeps[key].y[i]).toLowerCase()}`,
      formatX: x => (key === "friction" ? x : `${x}°`),
      onPick: x => {
        const step = key === "friction" ? 0.01 : SETTINGS[key].step;
        values[key] = +(Math.round(x / step) * step).toFixed(3);
        update();
      },
    }),
  ]),
);

const VERDICTS = {
  in: "On the table",
  net: "Into the net",
  long: "Too long",
  short: "Too short",
  "own side": "Hits your side first",
};
function reason({ outcome, spin_rps, clearance }) {
  const spin = Math.abs(spin_rps).toFixed(0),
    name = spinName(spin_rps).toLowerCase();
  if (outcome === "in")
    return Math.abs(spin_rps) < 1
      ? "A flat ball with almost no spin."
      : `A ball with ${spin} rev/s of ${name}, ${(clearance * 100).toFixed(0)} cm over the net.`;
  if (outcome === "net")
    return "The ball leaves too low. Open the racket a little or brush up more.";
  if (outcome === "long")
    return "The ball flies past the end. Close the racket, slow down or brush more for topspin.";
  return "The ball needs more speed or a higher start. Swing faster or open the racket a little.";
}

function update() {
  for (const [key, { show }] of Object.entries(SETTINGS)) {
    inputs[key].value = values[key];
    $(`#${key}-value`).textContent = show(values[key]);
  }
  const known = sameShot(values);
  $$("#presets button").forEach(button => (button.ariaPressed = button.textContent === known));
  history.replaceState(null, "", `?${address(values)}`);
  shot = simulateShot(values);
  shot.path = keep(shot.path);
  const { spin_rps, landing, clearance, outcome } = shot,
    color = spin_rps > 1 ? ORANGE : spin_rps < -1 ? BLUE : "#ffffff";
  bent.draw(shot.path, color);
  plain.draw(keep(shot.no_spin));
  curtain.draw(
    shot.path.filter(([x]) => x <= (landing ?? LENGTH)),
    color,
  );
  spot.place(landing, color);
  end = (shot.path.length - 1) / 100;
  timeline.max = end;
  time = Math.min(time, end);
  showTime();

  $("#verdict").textContent = VERDICTS[outcome];
  $("#reason").textContent = reason(shot);
  $("#spin").textContent = `${Math.abs(spin_rps).toFixed(0)}\u00a0rev/s`;
  $("#spin-note").textContent =
    Math.abs(spin_rps) < 1
      ? "The ball hardly turns."
      : `${spinName(spin_rps)}. The ball turns ${Math.abs(spin_rps).toFixed(0)} times a second.`;
  $("#ball-speed").textContent = `${shot.ball_speed.toFixed(1)}\u00a0m/s`;
  $("#racket-speed").textContent = `${shot.racket_speed.toFixed(1)}\u00a0m/s`;
  $("#power").textContent = `${shot.power.toFixed(0)}\u00a0W`;
  $("#clearance").textContent =
    clearance === null || outcome === "short"
      ? "No crossing"
      : clearance < 0
        ? "Hits the net"
        : `${(clearance * 100).toFixed(0)}\u00a0cm`;
  $("#landing").textContent = landing === null ? "Off the table" : `${landing.toFixed(2)}\u00a0m`;
  for (const [key, chart] of Object.entries(charts)) {
    const { x, y } = shot.sweeps[key];
    chart.show(
      { x, series: [{ y, color: "#e8e8e8" }], point: { x: values[key], y: spin_rps, color } },
      `Spin for every ${SETTINGS[key].label.toLowerCase()}. Now ${spin_rps.toFixed(0)} rev/s.`,
    );
  }
}
const keep = path =>
  path.slice(0, Math.max(2, path.findIndex(([x, y]) => y < -0.74 || x > 4.2) >>> 0));

update();
$$("[data-view]").forEach(button => (button.ariaPressed = button.dataset.view === "side"));
if (new URLSearchParams(location.search).has("play") || !calm) {
  time = BEFORE;
  following = true;
  go("close", 0.01);
  setPlaying(true);
} else setPlaying(false);
