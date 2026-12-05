import { api, pct, spectral, still, el, month, onTheme } from "/prism.js";

const ASKS = [
  { q: "Which factor index has actually paid off?", tool: "Compare indices",
    what: "Two Nifty factor indices against the market: return, risk and the worst fall.", href: "/compare/" },
  { q: "What really drives a fund's returns?", tool: "Factor analysis",
    what: "Split any mutual fund into market, size, value, quality and momentum, and see the manager's alpha.",
    href: "/factor/" },
  { q: "How far did it fall, and how long to recover?", tool: "Drawdowns",
    what: "Every fall from a previous high, for up to six indices or funds side by side.", href: "/drawdowns/" },
  { q: "Which mix gave the most return for the risk?", tool: "Efficient frontier",
    what: "The best blend of factor indices over any stretch of history, and whether it kept working.", href: "/frontier/" },
  { q: "Can you pick next year's winning factor?", tool: "Try to time",
    what: "A game. Back one index a year from 2007 and race a rival who never switches.", href: "/try-to-time/" },
  { q: "Could you sit through a real crash?", tool: "Can you handle it?",
    what: "A game. Invest at the worst possible moment and live through what came next, month by month.", href: "/handle-it/" },
];

/* each question underlines in its own colour, read across the spectrum */
const askLinks = ASKS.map(a => el("a", { class: "ask", href: a.href },
  el("span", { class: "ask-q", text: a.q }),
  el("span", { class: "ask-what" }, el("b", { text: a.tool }), a.what)));
const colourAsks = () => askLinks.forEach((l, i) => l.style.setProperty("--c", spectral(i / (ASKS.length - 1))));
colourAsks();
document.getElementById("asks").append(...askLinks.map(l => el("li", {}, l)));
onTheme(() => { colourAsks(); if (data) render(); });

/* ---------- the spectrum ---------- */
const lines = document.getElementById("lines"), band = document.getElementById("band");
const readout = document.getElementById("readout"), scale = document.getElementById("scale");
let data = null, nodes = new Map(), lo = 0, hi = 1, picked = -1, first = true;

const xOf = v => (v - lo) / (hi - lo);

/* A wavelength scale: labelled ticks at least ~52px apart, minor ticks
   at every whole percent when there's room for them. */
function drawScale() {
  const px = lines.clientWidth / (hi - lo);
  const step = [1, 2, 5, 10, 20].find(s => s * px >= 52) || 20;
  const minor = px >= 7 ? 1 : step;
  const ticks = el("div", { class: "ticks" });
  for (let v = Math.ceil(lo / minor) * minor; v <= hi; v += minor) {
    const major = v % step === 0;
    const t = el("span", { class: "tick" + (major ? " major" : "") });
    t.style.left = `${xOf(v) * 100}%`;
    if (major) t.append(el("span", { text: `${v}%`.replace("-", "−") }));
    ticks.append(t);
  }
  scale.replaceChildren(ticks);
}
addEventListener("resize", () => { if (data) drawScale(); });

function say(i) {
  const L = data.lines, ref = L.find(l => l.benchmark);
  if (i < 0) {
    const top = L[L.length - 1], bottom = L[0];
    readout.innerHTML = "";
    readout.append(`Over ${data.years === 1 ? "the last year" : `the last ${data.years} years`}, `,
      el("strong", { text: top.display }), ` led at ${pct(top.cagr)} a year and `,
      el("strong", { text: bottom.display }), ` trailed at ${pct(bottom.cagr)}. The market, the Nifty 500, made ${pct(ref.cagr)}.`);
    return;
  }
  const l = L[i], diff = l.cagr - ref.cagr;
  readout.innerHTML = "";
  const sw = el("span", { class: "sw" }); sw.style.setProperty("--c", l.benchmark ? "var(--bench)" : spectral(xOf(l.cagr)));
  readout.append(sw, el("strong", { text: l.display }),
    l.benchmark ? ` is the market itself: ${pct(l.cagr)} a year.`
      : ` returned ${pct(l.cagr)} a year, ${Math.abs(diff).toFixed(1)} points ${diff >= 0 ? "ahead of" : "behind"} the Nifty 500, with ${pct(l.vol)} volatility. `,
    l.benchmark ? "" : el("a", { class: "go", href: compareHref(l), text: "Compare it with the market" }));
}
const compareHref = l => `/compare/?${new URLSearchParams({ a: l.name, b: "NIFTY 500", bench: "NIFTY 500", period: String(data.years) })}`;

function pick(i) {
  picked = i;
  nodes.forEach(n => n.classList.remove("on"));
  lines.classList.toggle("picking", i >= 0);
  if (i >= 0) nodes.get(data.lines[i].name).classList.add("on");
  say(i);
}

function render() {
  const L = data.lines, ref = L.find(l => l.benchmark);
  lo = Math.floor((L[0].cagr - 1) / 2) * 2; hi = Math.ceil((L[L.length - 1].cagr + 1) / 2) * 2;
  document.getElementById("spec-count").textContent = `all ${L.length} Nifty strategy indices`;
  drawScale();
  const seen = new Set();
  for (const l of L) {
    seen.add(l.name);
    let n = nodes.get(l.name);
    if (!n) {
      n = el("i", { class: "line" + (l.benchmark ? " ref" : "") });
      nodes.set(l.name, n); lines.append(n);
      if (first && !still) n.style.left = `${xOf(ref.cagr) * 100}%`;   /* start inside the reference */
    }
    n.style.setProperty("--c", spectral(xOf(l.cagr)));
    if (l.benchmark) { n.dataset.label = `Nifty 500, ${pct(l.cagr)}`; n.classList.toggle("flip", xOf(l.cagr) > 0.78); }
  }
  for (const [k, n] of nodes) if (!seen.has(k)) { n.remove(); nodes.delete(k); }
  const place = () => L.forEach(l => { nodes.get(l.name).style.left = `${xOf(l.cagr) * 100}%`; });
  if (first && !still) {
    lines.classList.add("gather");
    requestAnimationFrame(() => requestAnimationFrame(() => { lines.classList.remove("gather"); place(); }));
  } else place();
  first = false;
  pick(-1);
}

async function load(years) {
  try {
    data = await api(`/api/spectrum?years=${years}`);
    render();
  } catch (e) {
    readout.textContent = `The spectrum couldn't load: ${e.message}. Reload the page to try again.`;
  }
}

/* pointer: the nearest line to the cursor */
band.addEventListener("pointermove", e => {
  if (!data) return;
  const r = lines.getBoundingClientRect(), v = lo + (e.clientX - r.left) / r.width * (hi - lo);
  let best = 0;
  data.lines.forEach((l, i) => { if (Math.abs(l.cagr - v) < Math.abs(data.lines[best].cagr - v)) best = i; });
  if (best !== picked) pick(best);
});
band.addEventListener("pointerleave", () => pick(-1));
/* a line is a door: click it (or press Enter on it) to compare it with the market */
const openPicked = () => { const l = data?.lines[picked]; if (l && !l.benchmark) location.href = compareHref(l); };
band.addEventListener("click", openPicked);
band.addEventListener("keydown", e => { if (e.key === "Enter") openPicked(); });
band.addEventListener("keydown", e => {
  if (!data) return;
  const n = data.lines.length;
  const to = { ArrowRight: picked + 1, ArrowLeft: picked < 0 ? n - 1 : picked - 1, Home: 0, End: n - 1, Escape: -1 }[e.key];
  if (to === undefined) return;
  e.preventDefault(); pick(e.key === "Escape" ? -1 : Math.max(0, Math.min(n - 1, to)));
});

document.getElementById("spec-years").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  e.currentTarget.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
  load(b.dataset.y);
});

load(5);
api("/api/indices").then(d => {
  document.getElementById("asof").textContent = `Index data to ${month(d.asOf)}, from NSE.`;
}).catch(() => {});
