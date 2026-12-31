// The top bar and the footer, the same on every page
const PAGES = [
  ["simulator.html", "Simulator", "Change a swing and watch the hit in 3D."],
  ["analyzer.html", "Video analyzer", "See real swings measured from a video."],
  ["compare.html", "Compare", "Put two swings side by side."],
  ["physics.html", "Physics model", "Explore why a shot spins."],
];
const page = (location.pathname.split("/").pop() || "index").replace(".html", "") + ".html",
  home = page === "index.html";
const action =
  page === "simulator.html"
    ? ["analyzer.html", "Analyze a video"]
    : ["simulator.html", "Open simulator"];
const brand = `<a class="brand" href="${home ? "#top" : "index.html"}"><img src="pictures/logo.svg" alt="" width="30" height="30">Spin Lab</a>`;

document.body.insertAdjacentHTML(
  "afterbegin",
  `
<a class="skip-link" href="#main">Skip to content</a>
<header class="bar${home ? "" : " solid"}">${brand}
  <nav aria-label="Main"><i class="glow"></i>
    ${PAGES.map(([file, name]) => `<a href="${file}"${file === page ? ' class="here" aria-current="page"' : ""}>${name}</a>`).join("")}
    <a href="${home ? "" : "index.html"}#how">Guide</a>
  </nav>
  <a class="button small-button" href="${action[0]}">${action[1]}</a>
  <button class="menu-button" popovertarget="sheet" aria-label="Open menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg></button>
  <div class="peek" aria-hidden="true"><img alt=""><div><strong></strong><p></p></div></div>
</header>
<div popover id="sheet">
  ${PAGES.map(([file, name, text]) => `<a href="${file}">${name}<span>${text}</span></a>`).join("")}
  <a href="${home ? "" : "index.html"}#how">Guide<span>How it works, and what the words mean.</span></a>
</div>`,
);
document.body.insertAdjacentHTML(
  "beforeend",
  `
<footer><div class="wide">${brand}<p>Made by Ehaab Sayed<br>For education only. The numbers are estimates, so please don’t rely on them for anything else.</p><a href="#top">Back to the top</a></div></footer>`,
);
if (!home) document.body.id = "top";

const $ = selector => document.querySelector(selector),
  nav = $("nav"),
  glow = $(".glow"),
  peek = $(".peek");
const links = [...document.querySelectorAll("nav a")];
links.forEach((link, i) => {
  link.onpointerenter = link.onfocus = () => {
    glow.style.width = `${link.offsetWidth}px`;
    glow.style.translate = `${link.offsetLeft}px`;
    peek.classList.toggle("open", i < PAGES.length && PAGES[i][0] !== page);
    if (i >= PAGES.length) return;
    peek.style.translate = `${nav.offsetLeft + link.offsetLeft + link.offsetWidth / 2 - peek.offsetWidth / 2}px`;
    peek.querySelector("img").src = `pictures/peek-${PAGES[i][0].split(".")[0]}.jpg`;
    peek.querySelector("strong").textContent = PAGES[i][1];
    peek.querySelector("p").textContent = PAGES[i][2];
  };
});
const close = () => peek.classList.remove("open");
nav.onpointerleave = close;
nav.addEventListener("focusout", close);
addEventListener("keydown", e => e.key === "Escape" && close());
document
  .querySelectorAll("#sheet a")
  .forEach(link => (link.onclick = () => $("#sheet").hidePopover()));
