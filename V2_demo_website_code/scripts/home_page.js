import "./menu.js";
import { simulateFlight } from "./physics_simulation.js";
import { startOpening } from "./opening_animation.js";
import {
  addBall,
  addCurtain,
  addLandscape,
  addPath,
  addSpot,
  addTable,
  BLUE,
  drawPictures,
  LENGTH,
  makePicture,
  makeView,
  ORANGE,
} from "./table_and_racket.js";
import { drawWords } from "./small_animations.js";

const $ = selector => document.querySelector(selector),
  $$ = selector => [...document.querySelectorAll(selector)];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const hero = $(".hero"),
  skip = $("#skip");
const opening = startOpening($("#opening"), {
  skip: calm || sessionStorage.opened === "yes",
  onStage(stage) {
    hero.classList.toggle("named", stage === "title" || stage === "done");
    skip.textContent = stage === "done" ? "Replay" : "Skip";
    if (stage === "done") sessionStorage.opened = "yes";
  },
});
skip.onclick = () => (skip.textContent === "Replay" ? opening.replay() : opening.skip());

// The logo spins and goes back to the top. If you are already there, it plays the opening again.
$$(".brand").forEach(
  brand =>
    (brand.onclick = e => {
      e.preventDefault();
      brand.classList.remove("spun");
      brand.offsetWidth;
      brand.classList.add("spun");
      if (scrollY < 50 && !calm) opening.replay();
      scrollTo({ top: 0 });
    }),
);

// The top bar turns solid once the opening is out of sight, and marks the guide while you read it
const bar = $(".bar"),
  guide = $("nav a:last-child");
function markPlace() {
  const middle = innerHeight * 0.45;
  bar.classList.toggle("solid", scrollY > innerHeight * 0.75);
  guide.classList.toggle(
    "here",
    $("#how").getBoundingClientRect().top < middle &&
      $("#questions").getBoundingClientRect().bottom > middle,
  );
}
addEventListener("scroll", markPlace, { passive: true });
markPlace();

const view = makeView($("#flight"), [2.15, 1.0, 3.3], [1.4, 0.0, 0]);
view.controls.enableZoom = view.controls.enablePan = false; // so scrolling the page never gets stuck here
addTable(view.scene);
const curtain = addCurtain(view.scene),
  plain = addPath(view.scene, "#d5ddec", 0.004, true),
  bent = addPath(view.scene, ORANGE, 0.007);
const spot = addSpot(view.scene),
  ball = addBall(view.scene, 1.8),
  slider = $("#spin-slider");
let path = [];

const fly = spin => simulateFlight(5.8, 23, spin);
const beforeFloor = path => path.slice(0, path.findIndex(([x, y]) => y < -0.3 || x > 3.4) >>> 0);

function showSpin() {
  const spin = +slider.value,
    color = spin > 0 ? ORANGE : spin < 0 ? BLUE : "#fff";
  const name = spin > 0 ? "Topspin" : spin < 0 ? "Backspin" : "No spin";
  $("#spin-value").textContent = spin ? `${Math.abs(spin)} turns a second` : "None";
  $$(".choices button").forEach(
    button => (button.ariaPressed = Math.sign(button.dataset.spin) === Math.sign(spin)),
  );
  const flown = fly(spin);
  const { landing, clearance, kick } = flown;
  path = beforeFloor(flown.path);
  bent.draw(path, color);
  const change = Math.abs(landing - noSpin.landing) * 100;
  curtain.draw(
    path.filter(([x]) => x <= (landing ?? LENGTH)),
    color,
  );
  spot.place(landing, color);
  $(".demo").style.setProperty("--shot", color);
  $(".key").classList.toggle("single", spin === 0);
  $("#flight-title").textContent = $("#key-name").textContent = name;
  $("#flight-note").textContent =
    spin === 0
      ? "Only gravity and air slow this ball down."
      : landing === null
        ? "The air holds the ball up for so long that it misses the table."
        : spin > 0
          ? `The air pushes the ball down, so it lands ${change.toFixed(0)}\u00a0cm sooner.`
          : `The air holds the ball up, so it lands ${change.toFixed(0)}\u00a0cm later.`;
  $("#landing").textContent = landing === null ? "Off the table" : `${landing.toFixed(2)}\u00a0m`;
  $("#clearance").textContent = `${(clearance * 100).toFixed(0)}\u00a0cm`;
  $("#kick").textContent = kick === null ? "No bounce" : `${kick.toFixed(1)}\u00a0m/s`;
}
const noSpin = fly(0);
plain.draw(beforeFloor(noSpin.path));
slider.oninput = showSpin;
$$(".choices button").forEach(
  button =>
    (button.onclick = () => {
      slider.value = button.dataset.spin;
      showSpin();
    }),
);
$("#refocus").onclick = view.refocus;
showSpin();

let watching = false;
new IntersectionObserver(([entry]) => (watching = entry.isIntersecting)).observe($("#flight"));
(function play(now) {
  requestAnimationFrame(play);
  if (!watching || !path.length) return;
  const step = ((((now ?? 0) / 1000) * 0.45) % (path.length / 100 + 0.35)) * 100,
    i = Math.min(Math.floor(step), path.length - 1);
  const next = path[Math.min(i + 1, path.length - 1)],
    part = Math.min(step - i, 1);
  ball.place(path[i].map((value, k) => value + (next[k] - value) * part));
  view.render();
})();

// Pictures of the simulator and the physics model, drawn from real results
const physics = await fetch("data/example_shots.json").then(reply => reply.json());
const SHOT_COLOURS = { Loop: ORANGE, Drive: "#9aa3b5", Smash: "#fff", Chop: BLUE };
$$(".shots li").forEach((item, i) =>
  item.style.setProperty("--dot", Object.values(SHOT_COLOURS)[i]),
);
makePicture($("#shots"), [2.75, 1.05, 2.85], [1.42, 0.08, 0], scene => {
  addTable(scene);
  const shots = Object.entries(physics.shots).map(([name, shot]) => {
    addPath(scene, SHOT_COLOURS[name], 0.009).draw(shot.path);
    return { ...shot, ...addBall(scene, 2) };
  });
  return seconds =>
    shots.forEach(({ path, spin, place }) => {
      const step = Math.min((seconds * 32) % 100, path.length - 1.01),
        i = Math.floor(step);
      const [x, y] = path[i].map((value, k) => value + (path[i + 1][k] - value) * (step - i));
      place([x, y, (seconds * spin) / 8]);
    });
});
makePicture($("#landscape"), [-1.15, 0.85, 1.25], [0, -0.02, 0], scene => {
  const land = addLandscape(scene, physics.spin);
  return seconds => (land.rotation.y = 0.35 * Math.sin(seconds / 4));
});
drawWords(physics.flights);
let shownAt = 0;
drawPictures(0, true);
(function move(now = 0) {
  requestAnimationFrame(move);
  if (calm || now - shownAt < 24) return;
  drawPictures(Math.min(now - shownAt, 60) / 1000);
  shownAt = now;
})();

// How it works: the clip plays, and scrolling adds one layer at a time
const swing = await fetch("data/home_page_swing.json").then(reply => reply.json());
const frames = await Promise.all(
  swing.frames.map((_, i) => {
    const image = Object.assign(new Image(), {
      src: `pictures/swing_frames/${String(i).padStart(2, "0")}.jpg`,
    });
    return image.decode().then(() => image);
  }),
);
const walk = $(".walk"),
  story = $(".story"),
  steps = $$(".steps li"),
  seek = $("#seek"),
  play = $("#play"),
  rate = $("#rate"),
  RATES = [0.25, 0.5, 1, 2];
let layers = 0,
  playing = !calm,
  clock = 0,
  pace = 0.5,
  shown = -1;

function drawFrame(canvas, i, layers) {
  const pen = canvas.getContext("2d"),
    { arm, racket, ball } = swing.frames[i];
  pen.drawImage(frames[i], 0, 0);
  pen.lineWidth = 6;
  pen.lineCap = pen.lineJoin = "round";
  if (layers >= 1) {
    pen.strokeStyle = pen.fillStyle = BLUE;
    pen.beginPath();
    arm.forEach(point => pen.lineTo(...point));
    pen.stroke();
    arm.forEach(point => {
      pen.beginPath();
      pen.arc(...point, 9, 0, 7);
      pen.fill();
    });
  }
  if (layers >= 2) {
    pen.strokeStyle = ORANGE;
    if (racket) {
      const [x, y, width, length, turn] = racket;
      pen.beginPath();
      pen.ellipse(x, y, width / 2, length / 2, (turn * Math.PI) / 180, 0, 7);
      pen.stroke();
    }
    if (ball) {
      pen.beginPath();
      pen.arc(...ball, 24, 0, 7);
      pen.stroke();
    }
  }
}
drawFrame($("#sample"), 17, 2);

const top = Math.max(...swing.frames.map(frame => frame.speed));
const curve = swing.frames.map(
  (frame, i) => `${i ? "L" : "M"}${i * 10} ${(44 - (frame.speed / top) * 38).toFixed(1)}`,
);
$("#speed-line .all").setAttribute("d", curve.join(""));

function showFrame() {
  const i = Math.floor(clock),
    { speed, angle } = swing.frames[i],
    away = i - swing.contact;
  drawFrame($("#swing"), i, layers);
  seek.value = i;
  $("#speed-line .done").setAttribute("d", curve.slice(0, i + 1).join(""));
  $("#now-speed").textContent = `${speed.toFixed(1)}\u00a0m/s`;
  $("#now-angle").textContent =
    angle === null
      ? "Too blurry"
      : `${Math.abs(angle).toFixed(0)}° ${angle < 0 ? "open" : "closed"}`;
  $("#now-moment").textContent = away < -1 ? "Swing" : away <= 1 ? "Contact" : "Follow-through";
}
function setPlaying(on) {
  playing = on;
  play.ariaLabel = on ? "Pause" : "Play";
  play
    .querySelector("path")
    .setAttribute("d", on ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5l11 7-11 7z");
}
play.onclick = () => setPlaying(!playing);
seek.oninput = () => {
  setPlaying(false);
  clock = +seek.value;
  showFrame();
};
rate.onclick = () => {
  pace = RATES[(RATES.indexOf(pace) + 1) % RATES.length];
  rate.textContent = `${pace}×`;
};
setPlaying(playing);

function findStep() {
  const start = walk.getBoundingClientRect(),
    pinned = story.getBoundingClientRect(),
    room = start.height - pinned.height;
  if (room > 1)
    layers = Math.min(Math.floor(((pinned.top - start.top) / room) * 4), 3); // on a phone everything stays still while you scroll through this room
  else if (innerWidth <= 992)
    layers = 3; // too short to stay still, so show every step at once
  else {
    const gaps = steps.map(step => {
      const box = step.getBoundingClientRect();
      return Math.abs(box.top + box.height / 2 - innerHeight * 0.5);
    });
    layers = gaps.indexOf(Math.min(...gaps));
  }
  steps.forEach((step, i) => step.classList.toggle("now", i === layers));
  showFrame();
}
addEventListener("scroll", findStep, { passive: true });
addEventListener("resize", findStep);
findStep();

let onScreen = false,
  before = 0;
new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting)).observe($("#swing"));
(function tick(now = 0) {
  requestAnimationFrame(tick);
  const passed = Math.min(now - before, 100) / 1000;
  before = now;
  if (!playing || !onScreen) return;
  clock = (clock + passed * 30 * pace) % frames.length;
  if (Math.floor(clock) !== shown) {
    shown = Math.floor(clock);
    showFrame();
  }
})();
