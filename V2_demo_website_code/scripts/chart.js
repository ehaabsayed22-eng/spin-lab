const SVG = "http://www.w3.org/2000/svg";
const make = (name, attributes, parent) => {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return parent.appendChild(element);
};

function niceTicks(low, high, count) {
  const rough = (high - low) / count,
    power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(factor => factor * power).find(step => step >= rough);
  const ticks = [];
  for (let value = Math.ceil(low / step) * step; value <= high + step / 1e6; value += step)
    ticks.push(+value.toFixed(10));
  return ticks;
}

// say(x, i) gives the text for a point, onPick(x, i) runs on a click, and marks are upright lines such as the moments of contact.
export function makeChart(root, { say, onPick, height = 208, ticksX = 5, formatX = String, unit }) {
  root.classList.add("chart");
  const svg = make("svg", { role: "img" }, root),
    tip = root.appendChild(Object.assign(document.createElement("output"), { hidden: true }));
  const room = { left: 40, right: 12, top: 30, bottom: 26 };
  let data, toX, toY, cursor, width;

  function draw() {
    width = root.clientWidth;
    if (!data || !width) return;
    const { x, series, marks = [], point } = data,
      values = series.flatMap(line => line.y).filter(value => value !== null);
    let low = Math.min(0, ...values),
      high = Math.max(...values, low + 1e-6);
    high += (high - low) * 0.08;
    if (low < 0) low -= (high - low) * 0.05;
    toX = value =>
      room.left + ((value - x[0]) / (x.at(-1) - x[0])) * (width - room.left - room.right);
    toY = value =>
      height - room.bottom - ((value - low) / (high - low)) * (height - room.top - room.bottom);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("height", height);
    svg.replaceChildren();
    for (const value of niceTicks(low, high, 4)) {
      make(
        "line",
        {
          x1: room.left,
          x2: width - room.right,
          y1: toY(value),
          y2: toY(value),
          class: value === 0 ? "zero" : "grid",
        },
        svg,
      );
      make("text", { x: room.left - 8, y: toY(value) + 4, "text-anchor": "end" }, svg).textContent =
        value;
    }
    make("text", { x: 0, y: 12 }, svg).textContent = unit;
    for (const value of niceTicks(x[0], x.at(-1), ticksX))
      make("text", { x: toX(value), y: height - 6, "text-anchor": "middle" }, svg).textContent =
        formatX(value);
    for (const mark of marks)
      make(
        "line",
        { x1: toX(mark), x2: toX(mark), y1: room.top, y2: height - room.bottom, class: "mark" },
        svg,
      );
    for (const { y, color } of series) {
      let pen = "";
      const d = y
        .map((value, i) => {
          if (value === null) {
            pen = "";
            return "";
          }
          const part = `${pen ? "L" : "M"}${toX(x[i]).toFixed(1)} ${toY(value).toFixed(1)}`;
          pen = "down";
          return part;
        })
        .join("");
      make("path", { d, stroke: color, class: "line" }, svg);
    }
    cursor = make(
      "line",
      { y1: room.top, y2: height - room.bottom, class: "cursor", visibility: "hidden" },
      svg,
    );
    if (point)
      make(
        "circle",
        { cx: toX(point.x), cy: toY(point.y), r: 6, fill: point.color ?? "#fff", class: "dot" },
        svg,
      );
    if (data.time !== undefined) follow(data.time);
  }
  function follow(time) {
    // moves only the upright line, which is quick enough for every video frame
    data.time = time;
    if (!cursor) return;
    cursor.setAttribute("transform", `translate(${toX(time)} 0)`);
    cursor.setAttribute("visibility", "visible");
  }
  const nearest = e => {
    const { x } = data,
      along =
        (e.clientX - svg.getBoundingClientRect().left - room.left) /
        (width - room.left - room.right);
    return Math.min(x.length - 1, Math.max(0, Math.round(along * (x.length - 1))));
  };
  svg.onpointermove = e => {
    if (!data) return;
    const i = nearest(e),
      at = toX(data.x[i]);
    tip.hidden = false;
    tip.textContent = say(data.x[i], i);
    tip.style.left = `${Math.min(Math.max(at, tip.offsetWidth / 2), width - tip.offsetWidth / 2)}px`;
    if (data.time === undefined) {
      cursor.setAttribute("transform", `translate(${at} 0)`);
      cursor.setAttribute("visibility", "visible");
    }
    if (e.buttons && onPick) onPick(data.x[i], i);
  };
  svg.onpointerleave = () => {
    tip.hidden = true;
    if (data && data.time === undefined) cursor.setAttribute("visibility", "hidden");
  };
  if (onPick) {
    svg.classList.add("pick");
    svg.onpointerdown = e => {
      svg.setPointerCapture(e.pointerId);
      const i = nearest(e);
      onPick(data.x[i], i);
    };
  }
  new ResizeObserver(draw).observe(root);
  return {
    show(next, label) {
      data = next;
      svg.setAttribute("aria-label", label);
      draw();
    },
    follow,
  };
}
