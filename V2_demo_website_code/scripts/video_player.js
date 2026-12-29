// Plays an analysed clip with the arm, racket and ball drawn on top. The analyzer and the compare page both use it.
const ARM = "#35b6ff",
  RACKET = "#ff8a2a";

const clips = {};

export async function loadResult(id) {
  const result = await fetch(`data/${id}/result.json`).then(reply => reply.json());
  // Safari needs the whole clip before it can jump around in it.
  clips[id] ??= URL.createObjectURL(await fetch(`data/${id}/clip.mp4`).then(reply => reply.blob()));
  return { ...result, id, clip: clips[id] };
}

// The racket's path, in metres from where it met the ball. Forwards is to the right for every player.
export function racketPath(result, swing) {
  const { path_x, path_y } = result.series,
    { pixels_per_metre, direction } = result.info,
    points = [];
  for (let i = swing.start; i <= swing.end; i++)
    points.push([
      ((path_x[i] - path_x[swing.contact]) * direction) / pixels_per_metre,
      (path_y[swing.contact] - path_y[i]) / pixels_per_metre,
    ]);
  return points;
}

export function makePlayer(canvas, onFrame, { color = RACKET, armColor = ARM } = {}) {
  const video = Object.assign(document.createElement("video"), {
      muted: true,
      playsInline: true,
      preload: "auto",
      loop: true,
    }),
    pen = canvas.getContext("2d");
  let result = null,
    frame = 0,
    trail = null,
    firstPicture = null;

  function draw() {
    const { width, height } = canvas,
      { arm, racket, ball, path_x, path_y } = result.series,
      thick = Math.max(width, height) / 215;
    pen.drawImage(video, 0, 0, width, height);
    pen.lineCap = pen.lineJoin = "round";
    pen.lineWidth = thick;
    const line = (points, stroke) => {
      pen.strokeStyle = stroke;
      pen.beginPath();
      points.forEach(point => pen.lineTo(...point));
      pen.stroke();
    };
    if (trail) {
      const from = trail === "swing" ? (currentSwing()?.start ?? frame) : trail.start,
        points = [];
      for (let i = Math.max(from, frame - 60); i <= frame; i++) points.push([path_x[i], path_y[i]]);
      pen.globalAlpha = 0.85;
      line(points, color);
      pen.globalAlpha = 1;
    }
    const joints = [0, 2, 4].map(k => arm[frame].slice(k, k + 2)).filter(([x]) => x !== null);
    if (joints.length === 3) {
      line(joints, armColor);
      pen.fillStyle = armColor;
      joints.forEach(([x, y]) => {
        pen.beginPath();
        pen.arc(x, y, thick * 1.5, 0, 7);
        pen.fill();
      });
    }
    pen.strokeStyle = color;
    const [x, y, wide, long, turn] = racket[frame];
    if (x !== null) {
      pen.beginPath();
      pen.ellipse(x, y, wide / 2, long / 2, (turn * Math.PI) / 180, 0, 7);
      pen.stroke();
    }
    if (ball[frame][0] !== null) {
      pen.beginPath();
      pen.arc(...ball[frame], thick * 3.6, 0, 7);
      pen.stroke();
    }
  }
  function currentSwing() {
    return result.swings.find(swing => frame >= swing.start && frame <= swing.end);
  }
  function show(time) {
    if (!result) return;
    frame = Math.min(result.frames - 1, Math.max(0, Math.floor(time * result.info.fps + 0.02)));
    draw();
    onFrame(frame);
  }
  // The browser says which frame is on screen, so the drawing never runs ahead of it.
  const next = () =>
    video.requestVideoFrameCallback((_, { mediaTime }) => {
      firstPicture?.();
      show(mediaTime);
      next();
    });
  next();
  video.onseeked = () => video.paused && show(video.currentTime); // Safari only reports frames while it is playing

  return {
    video,
    get frame() {
      return frame;
    },
    get result() {
      return result;
    },
    currentSwing: () => result && currentSwing(),
    trace(what) {
      trail = what;
      if (result) draw();
    },
    open(chosen, at = 0) {
      result = chosen;
      [canvas.width, canvas.height] = result.size;
      canvas.style.aspectRatio = result.size.join(" / ");
      return new Promise(done => {
        const pictured = new Promise(ready => {
          firstPicture = ready;
        });
        video.onloadeddata = async () => {
          // Safari can show the first picture late, on top of the one we jump to, so wait for it
          await Promise.race([pictured, new Promise(ready => setTimeout(ready, 500))]);
          this.seek(at);
          done();
        };
        if (video.src.endsWith(result.clip)) {
          this.seek(at);
          done();
        } else {
          video.src = result.clip;
          video.load();
        }
      });
    },
    seek(to) {
      video.currentTime = (Math.min(result.frames - 1, Math.max(0, to)) + 0.3) / result.info.fps;
    },
    toggle() {
      if (video.paused) video.play();
      else video.pause();
    },
  };
}

export const ICON = { play: "M8 5l11 7-11 7z", pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" };
export const angleWords = angle =>
  angle === null
    ? "Too blurry"
    : Math.abs(angle) < 0.5
      ? "Upright"
      : `${Math.abs(angle).toFixed(0)}° ${angle < 0 ? "open" : "closed"}`;
export const spinWords = swing =>
  !swing.direction_clear
    ? "Cannot tell"
    : Math.abs(swing.spin) < 1
      ? "Almost none"
      : `${Math.abs(swing.spin).toFixed(0)} rev/s`;
