import "./menu.js";
import { makeChart } from "./chart.js";
import { angleWords, ICON, loadResult, makePlayer, spinWords } from "./video_player.js";
import { address, SETTINGS } from "./swing_settings.js";

const $ = selector => document.querySelector(selector);
const RATES = [0.25, 0.5, 1, 2, 4],
  RATE_BEST = 60;
let result,
  picked = 0,
  pace = 1;

const player = makePlayer($("#screen"), showFrame),
  { video } = player;
const charts = {
  speed: ["m/s", x => `${x.toFixed(1)} m/s`],
  racket_angle: ["degrees", angleWords],
  rotation: ["rad/s", x => `${x.toFixed(0)} rad/s`],
};
for (const [name, [unit, words]] of Object.entries(charts)) {
  charts[name] = makeChart($(`#chart-${name}`), {
    unit,
    ticksX: 6,
    formatX: x => `${x}s`,
    say: (x, i) =>
      `${x.toFixed(2)} s: ${result.series[name][i] === null ? "not visible" : words(result.series[name][i])}`,
    onPick: (_, i) => {
      video.pause();
      player.seek(i);
    },
  });
}

async function open(id) {
  result = await loadResult(id);
  history.replaceState(null, "", `?video=${id}`);
  $("#which").value = id;
  $("#seek").max = result.frames - 1;
  $("#marks").innerHTML = result.swings
    .map(
      ({ start, end, contact }) =>
        `<b style="left:${(start / result.frames) * 100}%;width:${((end - start) / result.frames) * 100}%"></b><u style="left:${(contact / (result.frames - 1)) * 100}%"></u>`,
    )
    .join("");
  const marks = result.swings.map(swing => result.series.time[swing.contact]);
  for (const [name, title] of [
    ["speed", "Racket speed"],
    ["racket_angle", "Racket angle"],
    ["rotation", "Racket turning"],
  ])
    charts[name].show(
      {
        x: result.series.time,
        series: [{ y: result.series[name], color: "#e8e8e8" }],
        marks,
        time: 0,
      },
      `${title} over ${marks.length} swings`,
    );
  $("#tips").innerHTML =
    `<h2>${result.swings.length === 1 ? "1 swing" : `${result.swings.length} swings`} measured</h2>` +
    result.tips
      .map(
        ({ title, level, found, change, why }) =>
          `<article class="tip"><h3>${title}<em class="${level.split(" ")[0].toLowerCase()}">${level}</em></h3><p>${found}</p><p class="change">${change}</p><p class="note">${why}</p></article>`,
      )
      .join("");
  const { racket_found, ball_found, slow_motion, rate } = result.info;
  $("#quality").textContent =
    `The racket was seen in ${Math.round(racket_found * 100)}% of the frames and the ball in ${Math.round(ball_found * 100)}%. ` +
    (slow_motion > 1.05
      ? `The video looks slowed down ${slow_motion.toFixed(1)}×, so it has about ${rate.toFixed(0)} real frames per second. `
      : `The video has ${rate.toFixed(0)} frames per second. `) +
    (rate < RATE_BEST ? "More frames per second would give sharper numbers." : "") +
    (id === "forehand" ? " Clip from Mixkit." : id === "backhand" ? " Clip by KNSU, CC BY." : "");
  $("#sheet-link").href = `data/${id}/measurements.csv`;
  $("#compare").href = `compare.html?a=${id}.0&b=${id}.${Math.min(1, result.swings.length - 1)}`;
  player.trace("swing");
  await player.open(result, result.swings[0].start);
  choose(0);
}

function choose(i, jump = false) {
  picked = i;
  const swing = result.swings[i],
    sideways = swing.roundness > 0.7;
  $("#contact-speed").textContent = `${swing.racket_speed.toFixed(1)}\u00a0m/s`;
  $("#contact-note").textContent = sideways
    ? "Really faster: the player hits towards the camera."
    : `Top speed was ${swing.top_speed.toFixed(1)} m/s.`;
  $("#contact-angle").textContent = swing.clear ? angleWords(swing.racket_angle) : "Too blurry";
  $("#angle-note").textContent = swing.clear
    ? `Give or take ${swing.angle_error.toFixed(0)}°.`
    : "Slow motion would make this clear.";
  $("#spin").textContent = spinWords(swing);
  $("#spin-note").textContent = !swing.direction_clear
    ? "The racket moves too far between frames. Slow motion fixes this."
    : `${swing.spin > 0 ? "Topspin" : "Backspin"}, worked out by the physics model.${sideways ? " A rough guide only." : ""}`;
  $("#previous").disabled = i === 0;
  $("#next").disabled = i === result.swings.length - 1;
  const step = (key, value) => {
    const { low, high, step } = SETTINGS[key];
    return Math.min(high, Math.max(low, Math.round(value / step) * step));
  };
  $("#try").href =
    `simulator.html?${address({ racket_angle: step("racket_angle", swing.racket_angle ?? 0), contact_angle: step("contact_angle", swing.contact_angle ?? 0), hand_speed: step("hand_speed", swing.racket_speed), angular_velocity: 0, torque: 0, ball_speed_in: step("ball_speed_in", swing.ball_speed_in) })}`;
  if (jump) player.seek(swing.start);
}

function showFrame(frame) {
  const { speed, racket_angle, time } = result.series,
    swing = player.currentSwing(),
    i = result.swings.indexOf(swing);
  if (i >= 0 && i !== picked && !video.seeking) choose(i); // a late frame must not undo a click on Next swing
  $("#seek").value = frame;
  $("#speed").textContent =
    speed[frame] === null ? "Too blurry" : `${speed[frame].toFixed(1)}\u00a0m/s`;
  $("#angle").textContent = angleWords(racket_angle[frame]);
  $("#swing-name").textContent = `Swing ${picked + 1} of ${result.swings.length}`;
  $("#moment").textContent = !swing
    ? "Between swings"
    : Math.abs(frame - swing.contact) <= 1
      ? "Contact"
      : frame < swing.contact
        ? "Swinging"
        : "Follow-through";
  $("#swing-note").textContent =
    `Contact is at ${time[result.swings[picked].contact].toFixed(2)} s.`;
  for (const chart of Object.values(charts)) chart.follow(time[frame]);
}

const play = $("#play");
const showPlaying = () => {
  play.ariaLabel = video.paused ? "Play" : "Pause";
  play.querySelector("path").setAttribute("d", ICON[video.paused ? "play" : "pause"]);
};
video.onplay = video.onpause = showPlaying;
play.onclick = () => player.toggle();
$("#screen").onclick = () => player.toggle();
$("#seek").oninput = e => {
  video.pause();
  player.seek(+e.target.value);
};
$("#rate").onclick = e => {
  pace = RATES[(RATES.indexOf(pace) + 1) % RATES.length];
  video.playbackRate = video.defaultPlaybackRate = pace;
  e.target.textContent = `${pace}×`;
};
$("#previous").onclick = () => choose(Math.max(0, picked - 1), true);
$("#next").onclick = () => choose(Math.min(result.swings.length - 1, picked + 1), true);
addEventListener("keydown", e => {
  if (e.target.closest("input, select, button, a, summary, dialog[open]")) return;
  if (e.key === " ") {
    e.preventDefault();
    player.toggle();
  }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    video.pause();
    player.seek(player.frame + (e.key === "ArrowLeft" ? -1 : 1));
  }
});

const yourVideo = $("#your-video");
$("#new").onclick = () => yourVideo.showModal();

$("#which").onchange = e => open(e.target.value);
const known = await fetch("data/videos.json").then(reply => reply.json());
$("#which").replaceChildren(...known.map(({ id, name }) => new Option(name, id)));
const asked = new URLSearchParams(location.search).get("video");
showPlaying();
await open(known.some(({ id }) => id === asked) ? asked : known[0].id);
