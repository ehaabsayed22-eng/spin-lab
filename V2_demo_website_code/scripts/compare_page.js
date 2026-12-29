import "./menu.js";
import { makeChart } from "./chart.js";
import { angleWords, ICON, loadResult, makePlayer, racketPath, spinWords } from "./video_player.js";

const $ = selector => document.querySelector(selector),
  SIDES = ["a", "b"],
  COLOURS = { a: "#ff8a2a", b: "#35b6ff" };
const BEFORE = 0.4,
  AFTER = 0.3,
  PACES = [0.1, 0.25, 0.5, 1]; // real seconds shown round contact, and playback speeds
const loaded = {},
  side = {};
let pace = 0.25,
  playing = false,
  again;

for (const name of SIDES)
  side[name] = {
    player: makePlayer($(`#screen-${name}`), () => name === "a" && playing && follow(), {
      color: COLOURS[name],
      armColor: "#ffffff",
    }),
    result: null,
    swing: null,
  };
const reach = () => {
  // the part of the time line that both videos cover
  const spans = SIDES.map(name => {
    const { result, swing } = side[name],
      { rate } = result.info;
    return [-swing.contact / rate, (result.frames - 1 - swing.contact) / rate];
  });
  return [
    Math.max(-BEFORE, ...spans.map(([from]) => from)),
    Math.min(AFTER, ...spans.map(([, to]) => to)),
  ];
};

async function choose(name, value) {
  const [id, number] = value.split(".");
  loaded[id] ??= await loadResult(id);
  const { player } = side[name],
    result = loaded[id],
    swing = result.swings[number];
  Object.assign(side[name], { result, swing, value });
  $(`#pick-${name}`).value = value;
  player.trace(swing);
  await player.open(result, swing.contact);
}

function move(time) {
  for (const name of SIDES) {
    const { player, result, swing } = side[name];
    player.seek(Math.round(swing.contact + time * result.info.rate));
  }
  say(time);
}
function say(time) {
  $("#time").value = time;
  $("#clock").textContent =
    Math.abs(time) < 0.012
      ? "Contact"
      : `${Math.abs(time).toFixed(2)} s ${time < 0 ? "before" : "after"}`;
  charts.speed.follow(time);
  charts.racket_angle.follow(time);
}
function follow() {
  const { player, result, swing } = side.a,
    time = (player.frame - swing.contact) / result.info.rate;
  say(time);
  if (time >= reach()[1] - 0.02) {
    setPlaying(false);
    again = setTimeout(() => {
      move(reach()[0]);
      setPlaying(true);
    }, 500);
  }
}
function setPlaying(on) {
  clearTimeout(again); // whatever the visitor does stops the automatic replay
  playing = on;
  for (const name of SIDES) {
    const { player, result } = side[name];
    player.video.playbackRate = Math.min(16, Math.max(0.0625, pace * result.info.slow_motion)); // so both run at the same real speed
    if (on) player.video.play();
    else player.video.pause();
  }
  $("#play").ariaLabel = on ? "Pause" : "Play";
  $("#play path").setAttribute("d", ICON[on ? "pause" : "play"]);
}
$("#play").onclick = () => {
  if (!playing && +$("#time").value >= reach()[1] - 0.03) move(reach()[0]);
  setPlaying(!playing);
};
$("#time").oninput = e => {
  setPlaying(false);
  move(+e.target.value);
};
$("#contact").onclick = () => {
  setPlaying(false);
  move(0);
};
$("#rate").onclick = e => {
  pace = PACES[(PACES.indexOf(pace) + 1) % PACES.length];
  e.target.textContent = `${pace}×`;
  if (playing) setPlaying(true);
};
$("#rate").textContent = `${pace}×`;

// Charts on one shared time line, measured from contact
const GRID = Array.from({ length: 141 }, (_, i) => -BEFORE + (i * (BEFORE + AFTER)) / 140);
const charts = {
  speed: makeChart($("#chart-speed"), {
    unit: "m/s",
    ticksX: 4,
    formatX: x => `${x}s`,
    onPick: x => {
      setPlaying(false);
      move(x);
    },
    say: (x, i) => both("speed", i, v => `${v.toFixed(1)} m/s`),
  }),
  racket_angle: makeChart($("#chart-racket_angle"), {
    unit: "degrees",
    ticksX: 4,
    formatX: x => `${x}s`,
    onPick: x => {
      setPlaying(false);
      move(x);
    },
    say: (x, i) => both("racket_angle", i, angleWords),
  }),
};
const both = (key, i, words) =>
  SIDES.map(
    (name, k) =>
      `${["First", "Second"][k]} ${lines[key][name][i] === null ? "not visible" : words(lines[key][name][i])}`,
  ).join(", ");
const lines = {};
function resample(name, key) {
  const { result, swing } = side[name],
    values = result.series[key];
  return GRID.map(time => {
    const at = swing.contact + time * result.info.rate,
      i = Math.floor(at),
      part = at - i;
    if (i < 0 || i + 1 >= values.length || values[i] === null || values[i + 1] === null)
      return null;
    return values[i] * (1 - part) + values[i + 1] * part;
  });
}
function drawPaths() {
  const paths = Object.fromEntries(
      SIDES.map(name => [name, racketPath(side[name].result, side[name].swing)]),
    ),
    all = Object.values(paths).flat();
  const [left, right] = [Math.min(...all.map(([x]) => x)), Math.max(...all.map(([x]) => x))],
    [low, high] = [Math.min(...all.map(([, y]) => y)), Math.max(...all.map(([, y]) => y))];
  const scale = Math.min(300 / (right - left || 1), 170 / (high - low || 1)),
    X = x => 160 + (x - (left + right) / 2) * scale,
    Y = y => 95 - (y - (low + high) / 2) * scale;
  const ruler = 0.1 * scale;
  $("#path").innerHTML =
    `<svg viewBox="0 0 320 216" role="img" aria-label="The paths of both rackets">` +
    SIDES.map(
      name =>
        `<path d="M${paths[name].map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join("L")}" fill="none" stroke="${COLOURS[name]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
     <circle cx="${X(paths[name][0][0])}" cy="${Y(paths[name][0][1])}" r="4" fill="${COLOURS[name]}"/>`,
    ).join("") +
    `<circle cx="${X(0)}" cy="${Y(0)}" r="5.5" fill="#fff" stroke="#0b0b0b" stroke-width="2"/><path d="M10 206h${ruler.toFixed(1)}" stroke="#8a8a8a" stroke-width="2"/><text x="${16 + ruler}" y="210">10 cm</text></svg>`;
}

const more = (from, to, unit, up, down, digits = 0) => {
  // rounded first, so the difference matches the two numbers beside it
  const gap = +to.toFixed(digits) - +from.toFixed(digits);
  return Math.abs(gap) < 0.5 * 10 ** -digits
    ? "The same"
    : `${Math.abs(gap).toFixed(digits)}${unit} ${gap > 0 ? up : down}`;
};
const ROWS = [
  [
    "Racket speed",
    s => `${s.racket_speed.toFixed(1)} m/s`,
    (a, b) => more(a.racket_speed, b.racket_speed, " m/s", "faster", "slower", 1),
  ],
  [
    "Top speed",
    s => `${s.top_speed.toFixed(1)} m/s`,
    (a, b) => more(a.top_speed, b.top_speed, " m/s", "faster", "slower", 1),
  ],
  [
    "Racket angle",
    s => (s.clear ? angleWords(s.racket_angle) : "Too blurry"),
    (a, b) =>
      a.clear && b.clear
        ? more(a.racket_angle, b.racket_angle, "°", "more closed", "more open")
        : "Cannot tell",
  ],
  [
    "Direction of the swing",
    s => `${Math.abs(s.path_angle).toFixed(0)}° ${s.path_angle < 0 ? "down" : "up"}`,
    (a, b) => more(a.path_angle, b.path_angle, "°", "more upwards", "more downwards"),
  ],
  [
    "Estimated spin",
    s =>
      spinWords(s) +
      (s.direction_clear && Math.abs(s.spin) >= 1 ? (s.spin > 0 ? " topspin" : " backspin") : ""),
    (a, b) =>
      a.direction_clear && b.direction_clear
        ? a.spin * b.spin < 0
          ? "Turns the other way"
          : more(Math.abs(a.spin), Math.abs(b.spin), " rev/s", "more", "less")
        : "Cannot tell",
  ],
  [
    "Contact, compared with top speed",
    s =>
      !s.ball_seen
        ? "Ball not visible"
        : Math.abs(s.timing_ms) < 1
          ? "At top speed"
          : `${Math.abs(s.timing_ms).toFixed(0)} ms ${s.timing_ms > 0 ? "after" : "before"}`,
    (a, b) =>
      !a.ball_seen || !b.ball_seen
        ? "Cannot tell"
        : more(a.timing_ms, b.timing_ms, " ms", "later", "earlier"),
  ],
  [
    "Length of the swing",
    s => `${s.swing_time.toFixed(2)} s`,
    (a, b) => more(a.swing_time, b.swing_time, " s", "longer", "shorter", 2),
  ],
];

function explain() {
  const [a, b] = SIDES.map(name => side[name].swing),
    gain = b.racket_speed / a.racket_speed - 1,
    same = side.a.value === side.b.value;
  const parts = [
    Math.abs(gain) < 0.05
      ? "about as fast as the first"
      : gain > 1
        ? `${(gain + 1).toFixed(1)} times as fast`
        : `${Math.abs(gain * 100).toFixed(0)}% ${gain > 0 ? "faster" : "slower"}`,
  ];
  if (a.clear && b.clear && Math.abs(b.racket_angle - a.racket_angle) >= 3)
    parts.push(`with the racket ${ROWS[2][2](a, b)}`);
  $("#verdict").textContent = same
    ? "This is the same swing twice. Pick another one to compare."
    : `The second swing was ${parts.join(", ")}.`;
  const sideways = SIDES.filter(name => side[name].swing.roundness > 0.7),
    slowest = Math.min(...SIDES.map(name => side[name].result.info.rate));
  $("#care").textContent =
    [
      sideways.length
        ? "The player hits towards the camera, so real speeds are higher than these."
        : "",
      slowest < 60 ? "A video in slow motion would make small differences clearer." : "",
    ]
      .filter(Boolean)
      .join(" ") || "Both swings are clear enough to compare.";
  $("#rows").innerHTML = ROWS.map(
    ([label, show, gap]) =>
      `<tr><th scope="row">${label}</th><td>${show(a)}</td><td>${show(b)}</td><td>${same ? "The same" : gap(a, b)}</td></tr>`,
  ).join("");
}

async function update() {
  setPlaying(false);
  history.replaceState(null, "", `?a=${side.a.value}&b=${side.b.value}`);
  const [from, to] = reach();
  $("#time").min = from;
  $("#time").max = to;
  for (const [key, title] of [
    ["speed", "Racket speed"],
    ["racket_angle", "Racket angle"],
  ]) {
    lines[key] = Object.fromEntries(SIDES.map(name => [name, resample(name, key)]));
    charts[key].show(
      {
        x: GRID,
        series: SIDES.map(name => ({ y: lines[key][name], color: COLOURS[name] })),
        marks: [0],
        time: 0,
      },
      `${title} of both swings around contact`,
    );
  }
  drawPaths();
  explain();
  move(0);
}

const results = await fetch("data/videos.json").then(reply => reply.json()),
  values = results.flatMap(({ id, swings }) =>
    Array.from({ length: swings }, (_, i) => `${id}.${i}`),
  );
for (const name of SIDES) {
  $(`#pick-${name}`).replaceChildren(
    ...results.map(({ id, name: title, swings }) => {
      const group = Object.assign(document.createElement("optgroup"), { label: title });
      group.append(
        ...Array.from(
          { length: swings },
          (_, i) => new Option(`Swing ${i + 1}, ${title}`, `${id}.${i}`),
        ),
      );
      return group;
    }),
  );
  $(`#pick-${name}`).onchange = async e => {
    await choose(name, e.target.value);
    update();
  };
}
const asked = new URLSearchParams(location.search),
  or = (value, fallback) => (values.includes(value) ? value : fallback);
await choose("a", or(asked.get("a"), values[0]));
await choose("b", or(asked.get("b"), values[1] ?? values[0]));
update();
