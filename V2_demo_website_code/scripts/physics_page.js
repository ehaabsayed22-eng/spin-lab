import "./menu.js";
import * as THREE from "three";
import { addLandscape, BLUE, drawPictures, makeView, ORANGE } from "./table_and_racket.js";
import { hit, simulateMap } from "./physics_simulation.js";
import { address, SETTINGS, SHOTS, spinName, USUAL } from "./swing_settings.js";
import { drawWhy } from "./small_animations.js";

const $ = selector => document.querySelector(selector),
  $$ = selector => [...document.querySelectorAll(selector)];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SIZE = 2.2,
  TALL = 1.45,
  spin = v => `${Math.abs(v).toFixed(0)} rev/s ${Math.abs(v) < 1 ? "" : spinName(v).toLowerCase()}`;
const MAPS = {
  spin: {
    name: "Spin",
    text: "for racket angle and brush angle",
    across: "racket_angle",
    along: "contact_angle",
    say: spin,
    exact: "spin_rps",
  },
  grip: {
    name: "Spin",
    text: "for rubber grip and brush angle",
    across: "friction",
    along: "contact_angle",
    say: spin,
    exact: "spin_rps",
  },
  speed: {
    name: "Ball speed",
    text: "for hand speed and brush angle",
    across: "hand_speed",
    along: "contact_angle",
    say: v => `${v.toFixed(1)} m/s`,
    exact: "ball_speed",
  },
  power: {
    name: "Wrist power",
    text: "for wrist snap and wrist speed",
    across: "torque",
    along: "angular_velocity",
    say: v => `${v.toFixed(0)} W`,
    exact: "power",
  },
};
let map = "spin",
  from = "Loop",
  heights = [],
  most = 1,
  land = null;
let at = { ...USUAL, ...SHOTS.Loop };

const EYE = [-3.4, 2.75, 3.65].map(value => (innerWidth < 700 ? value * 0.62 : value)),
  FOCUS = [0.05, -0.34, 0.05];
const view = makeView($("#land"), EYE, FOCUS),
  { scene, camera, controls } = view;
controls.minDistance = 0.9;
controls.maxDistance = 7;
controls.autoRotateSpeed = 0.35;
controls.autoRotate = !calm;

// The marker, and a floor grid so that the height is easy to judge
const pin = new THREE.Group(),
  stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.005, 0.005, 0.34, 12).translate(0, 0.17, 0),
    new THREE.MeshBasicMaterial({ color: "#fff", toneMapped: false }),
  );
const head = new THREE.Mesh(
  new THREE.SphereGeometry(0.032, 32, 24).translate(0, 0.36, 0),
  new THREE.MeshBasicMaterial({ color: "#fff", toneMapped: false }),
);
const ring = new THREE.Mesh(
  new THREE.TorusGeometry(0.035, 0.005, 12, 48).rotateX(Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: "#fff", toneMapped: false }),
);
pin.add(stem, head, ring);
scene.add(pin);
const grid = new THREE.GridHelper(SIZE, 12, "#3a3a3a", "#232323");
scene.add(grid);

const part = (key, value) => (value - SETTINGS[key].low) / (SETTINGS[key].high - SETTINGS[key].low);
const step = (key, t) => {
  const { low, high, step } = SETTINGS[key];
  return +(Math.round((low + t * (high - low)) / step) * step).toFixed(3);
};
function heightAt(u, v) {
  // between the four nearest corners of the grid
  const n = heights.length - 1,
    x = Math.min(n - 1e-6, Math.max(0, u * n)),
    y = Math.min(n - 1e-6, Math.max(0, v * n)),
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j;
  return (
    (heights[i][j] * (1 - a) + heights[i + 1][j] * a) * (1 - b) +
    (heights[i][j + 1] * (1 - a) + heights[i + 1][j + 1] * a) * b
  );
}
const place = (u, v) =>
  new THREE.Vector3(
    (u - 0.5) * SIZE,
    (((heightAt(u, v) / most) * TALL) / 2) * (signed() ? 1 : 2) - (signed() ? 0 : TALL / 2),
    (v - 0.5) * SIZE,
  );
const signed = () => map === "spin" || map === "grip";

function load() {
  const { across, along, exact } = MAPS[map];
  heights = simulateMap({ ...USUAL, ...SHOTS[from] }, across, along, exact);
  most = Math.max(...heights.flat().map(Math.abs));
  if (land) scene.remove(land);
  const shown = signed() ? heights : heights.map(row => row.map(value => value * 2 - most));
  land = addLandscape(scene, shown, TALL);
  land.scale.set(SIZE, 1, SIZE);
  grid.position.y = -TALL / 2 - 0.04;
  $$("#maps button").forEach(button => (button.ariaPressed = button.dataset.map === map));
  $$("#fly button").forEach(button => (button.ariaPressed = button.textContent === from));
  [$("#low").textContent, $("#high").textContent] = [signed() ? -most : 0, most].map(MAPS[map].say);
  mark();
}

function mark() {
  const { across, along, name, say, exact } = MAPS[map],
    u = part(across, at[across]),
    v = part(along, at[along]);
  pin.position.copy(place(u, v));
  const isShot = Object.entries({ ...USUAL, ...SHOTS[from] }).every(
    ([key, value]) => at[key] === value,
  );
  $("#card-title").textContent = isShot ? from : "Your point";
  $("#card-text").textContent = isShot
    ? "This is where the shot sits on the land."
    : `A ${from.toLowerCase()} with this ${SETTINGS[across].label.toLowerCase()} and ${SETTINGS[along].label.toLowerCase()}.`;
  $("#card-facts").innerHTML = [
    [name, say(hit(at)[exact])],
    [SETTINGS[across].label, SETTINGS[across].show(at[across])],
    [SETTINGS[along].label, SETTINGS[along].show(at[along])],
  ]
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`)
    .join("");
  $("#card-link").href = `simulator.html?${address(at)}`;
}

// Labels that stay beside the edges of the land
const edges = [
  ["across", 0.5, 1.14],
  ["along", -0.14, 0.5],
].map(([axis, u, v]) => {
  const label = $("#labels").appendChild(document.createElement("p"));
  return { axis, label, spot: new THREE.Vector3((u - 0.5) * SIZE, -TALL / 2, (v - 0.5) * SIZE) };
});
const ends = [
  ["across", 0.08, 1.07],
  ["across", 1, 1.05],
  ["along", -0.08, 0.22],
  ["along", -0.08, 0.9],
].map(([axis, u, v]) => {
  const label = $("#labels").appendChild(
    Object.assign(document.createElement("p"), { className: "end" }),
  );
  return {
    axis,
    high: (axis === "across" ? u : v) > 0.5,
    label,
    spot: new THREE.Vector3((u - 0.5) * SIZE, -TALL / 2, (v - 0.5) * SIZE),
  };
});
function moveLabels() {
  const { clientWidth: width, clientHeight: height } = view.canvas;
  for (const { axis, high, label, spot } of [...edges, ...ends]) {
    const key = MAPS[map][axis],
      on = spot.clone().project(camera),
      text =
        high === undefined
          ? SETTINGS[key].label
          : SETTINGS[key].show(high ? SETTINGS[key].high : SETTINGS[key].low);
    if (label.textContent !== text) label.textContent = text;
    label.style.transform = `translate(${((on.x + 1) / 2) * width}px, ${((1 - on.y) / 2) * height}px) translate(-50%, -50%)`;
  }
}

const ray = new THREE.Raycaster(),
  tip = $("#tip");
function pick(e) {
  const box = view.canvas.getBoundingClientRect();
  ray.setFromCamera(
    new THREE.Vector2(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
    ),
    camera,
  );
  const found = land && ray.intersectObject(land.children[0])[0];
  return found && [found.point.x / SIZE + 0.5, found.point.z / SIZE + 0.5];
}
view.canvas.addEventListener("pointermove", e => {
  const spot = e.buttons ? null : pick(e);
  tip.hidden = !spot;
  view.canvas.style.cursor = spot ? "pointer" : "";
  if (!spot) return;
  tip.textContent = MAPS[map].say(heightAt(...spot));
  tip.style.transform = `translate(${e.clientX - view.canvas.getBoundingClientRect().left + 16}px, ${e.clientY - view.canvas.getBoundingClientRect().top - 44}px)`;
});
view.canvas.addEventListener("pointerleave", () => (tip.hidden = true));
let down = null;
view.canvas.addEventListener("pointerdown", e => {
  down = [e.clientX, e.clientY];
  stopTurning();
});
view.canvas.addEventListener("pointerup", e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const spot = pick(e);
  if (!spot) return;
  const { across, along } = MAPS[map];
  at = { ...USUAL, ...SHOTS[from], [across]: step(across, spot[0]), [along]: step(along, spot[1]) };
  mark();
});
addEventListener("keydown", e => {
  const { across, along } = MAPS[map],
    way = {
      ArrowLeft: [across, -1],
      ArrowRight: [across, 1],
      ArrowUp: [along, 1],
      ArrowDown: [along, -1],
    }[e.key];
  if (!way || scrollY > 100 || document.activeElement !== view.canvas) return;
  e.preventDefault();
  const [key, sign] = way,
    { low, high, step } = SETTINGS[key];
  at = { ...at, [key]: +Math.min(high, Math.max(low, at[key] + sign * step * 2)).toFixed(3) };
  mark();
});
view.canvas.tabIndex = 0;

const turning = $("#spin");
function stopTurning() {
  controls.autoRotate = false;
  turning.ariaPressed = false;
}
turning.ariaPressed = controls.autoRotate;
turning.onclick = () => (turning.ariaPressed = controls.autoRotate = !controls.autoRotate);
$("#refocus").onclick = () => {
  stopTurning();
  view.refocus();
};
$("#maps").innerHTML = Object.entries(MAPS)
  .map(([key, { name, text }]) => `<button data-map="${key}">${name}<span>${text}</span></button>`)
  .join("");
$("#fly").innerHTML = Object.keys(SHOTS)
  .map(name => `<button class="chip">${name}</button>`)
  .join("");
const showLand = () => innerWidth <= 992 && view.canvas.scrollIntoView({ block: "center" });
$$("#maps button").forEach(
  button =>
    (button.onclick = () => {
      showLand();
      map = button.dataset.map;
      at = { ...USUAL, ...SHOTS[from] };
      load();
    }),
);
$$("#fly button").forEach(
  button =>
    (button.onclick = () => {
      showLand();
      from = button.textContent;
      at = { ...USUAL, ...SHOTS[from] };
      load();
    }),
);

let watching = true,
  before = 0;
new IntersectionObserver(([entry]) => (watching = entry.isIntersecting)).observe(view.canvas);
const flights = (await fetch("data/example_shots.json").then(reply => reply.json())).flights;
drawWhy(flights);
drawPictures(0, true);
(function tick(now = 0) {
  requestAnimationFrame(tick);
  const passed = Math.min(now - before, 60);
  if (watching) {
    view.render();
    moveLabels();
  }
  if (!calm && passed > 23) {
    drawPictures(passed / 1000);
    before = now;
  }
})();
load();
