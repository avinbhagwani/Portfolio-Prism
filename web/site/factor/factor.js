import { api, pct, el, month } from "/prism.js";

/* The six factors in "wavelength" order, each with its own place and
   colour on the spectrum, and what a positive or negative pull means. */
const FACTORS = [
  { k: "WML", name: "Momentum", hue: "hsl(272 90% 72%)", pos: "recent winners (momentum)", neg: "recent losers" },
  { k: "HML", name: "Value", hue: "hsl(222 92% 70%)", pos: "cheap, value stocks", neg: "expensive, growth stocks" },
  { k: "SMB", name: "Size", hue: "hsl(165 75% 56%)", pos: "smaller companies", neg: "larger companies" },
  { k: "MKT_RF", name: "Market", hue: "hsl(50 95% 68%)" },
  { k: "RMW", name: "Profitability", hue: "hsl(28 95% 64%)", pos: "highly profitable companies", neg: "less profitable companies" },
  { k: "CMA", name: "Investment", hue: "hsl(355 90% 67%)", pos: "companies that invest conservatively", neg: "companies that invest aggressively" },
];
const BY = Object.fromEntries(FACTORS.map(f => [f.k, f]));
/* reading order for the rows: the market first, then the styles */
const ROWS = ["MKT_RF", "SMB", "HML", "RMW", "CMA", "WML"];
const ALPHA_HUE = "hsl(300 70% 78%)";
const EXAMPLE = { code: "122639", name: "Parag Parikh Flexi Cap Fund" };

const $ = id => document.getElementById(id);
const input = $("fund"), list = $("fund-list"), yearsSel = $("years"), result = $("result");
const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...kids); return n;
};
const T = (attrs, text) => { const n = S("text", attrs); n.textContent = text; return n; };
const num = (x, d = 2, signed = true) => `${signed && x > 0 ? "+" : ""}${x.toFixed(d)}`.replace("-", "−");
const short = name => (name || "").split(" - ")[0].trim();
const plan = name => (name || "").split(" - ").slice(1).join(", ");
const sig = t => t.p < 0.05;
const evidence = p => p < 0.01 ? "strong evidence" : p < 0.05 ? "some evidence" : "could be noise";
const join = a => a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0];

let state = { code: null, name: null, years: "all" }, data = null, reqId = 0;

/* ======================================================================
   Fund search: a combobox set inside the sentence
   ====================================================================== */
let found = [], active = -1, searchTimer = 0, searchId = 0;

function openList(open) {
  list.hidden = !open; input.setAttribute("aria-expanded", open);
  if (!open) { active = -1; input.removeAttribute("aria-activedescendant"); }
}
function showFound(items, msg) {
  found = items; active = -1;
  list.replaceChildren(...(items.length ? items.map((f, i) =>
    el("li", { id: `opt-${i}`, role: "option", "aria-selected": "false",
      onpointerdown: e => { e.preventDefault(); choose(f); } },
      short(f.name), el("small", { text: plan(f.name) || `Scheme ${f.code}` })))
    : [el("li", { class: "empty", text: msg })]));
  openList(true);
}
function highlight(i) {
  active = i;
  [...list.children].forEach((li, j) => li.setAttribute("aria-selected", j === i));
  if (i >= 0) { input.setAttribute("aria-activedescendant", `opt-${i}`); list.children[i].scrollIntoView({ block: "nearest" }); }
}
function choose(f) {
  openList(false);
  state.code = f.code; state.name = f.name;
  input.value = short(f.name);
  $("search-note").textContent = plan(f.name);
  run();
}

input.addEventListener("input", () => {
  clearTimeout(searchTimer);
  const q = input.value.trim();
  if (q.length < 3) { openList(false); $("search-note").textContent = "Type at least 3 letters, for example “parag flexi” or “nifty 50 index”."; return; }
  $("search-note").textContent = "";
  searchTimer = setTimeout(async () => {
    const id = ++searchId;
    showFound([], "Searching…");
    try {
      const r = await api(`/api/funds?q=${encodeURIComponent(q)}`);
      if (id === searchId) showFound(r.funds, "No funds match that. Try part of the name, like “hdfc mid”.");
    } catch (e) {
      if (id === searchId) showFound([], "Fund search isn't answering right now. Try again in a minute.");
    }
  }, 280);
});
input.addEventListener("keydown", e => {
  if (list.hidden || !found.length) return;
  if (e.key === "ArrowDown") { e.preventDefault(); highlight(Math.min(found.length - 1, active + 1)); }
  else if (e.key === "ArrowUp") { e.preventDefault(); highlight(Math.max(0, active - 1)); }
  else if (e.key === "Enter") { e.preventDefault(); choose(found[Math.max(0, active)]); }
  else if (e.key === "Escape") openList(false);
});
input.addEventListener("blur", () => setTimeout(() => openList(false), 120));
input.addEventListener("focus", () => input.select());
$("ask").addEventListener("submit", e => e.preventDefault());
yearsSel.addEventListener("change", () => { state.years = yearsSel.value; run(); });

/* ======================================================================
   The analysis
   ====================================================================== */
async function run() {
  if (!state.code) return;
  const id = ++reqId;
  history.replaceState(null, "", `?${new URLSearchParams({ code: state.code, years: state.years })}`);
  result.setAttribute("aria-busy", "true");
  try {
    const d = await api(`/api/fund?code=${state.code}&years=${state.years}`);
    if (id !== reqId) return;
    data = d;
    if (!state.name && d.name) { state.name = d.name; input.value = short(d.name); $("search-note").textContent = plan(d.name); }
    render();
  } catch (e) {
    if (id !== reqId) return;
    $("finding").textContent = e.message;
    $("period-note").textContent = "";
  } finally {
    if (id === reqId) result.setAttribute("aria-busy", "false");
  }
}

function render() {
  const d = data, who = short(d.name || state.name) || "This fund";
  const mkt = d.factors.MKT_RF, a = d.alpha;
  const style = ROWS.slice(1).map(k => ({ f: BY[k], ...d.factors[k] })).filter(sig)
    .sort((x, y) => Math.abs(y.beta) - Math.abs(x.beta));
  const leans = style.slice(0, 3).map(x => x.beta > 0 ? x.f.pos : x.f.neg);

  const f = $("finding");
  f.replaceChildren(`From ${month(d.start)} to ${month(d.end)}, `, el("b", { text: who }),
    ` made ${pct(d.cagr)} a year; the market made ${pct(d.marketCagr)}. It moves about ${Math.round(mkt.beta * 100)}% as much as the market`,
    leans.length ? ` and leans toward ${join(leans)}. ` : `, with no clear lean beyond it. `);
  if (sig(a)) f.append(`What the factors can't explain, `, el("b", { text: `${num(a.beta, 1)}% a year` }),
    a.beta > 0 ? `, is the manager's alpha, and it is unlikely to be luck.` : `, is a real drag that the factors don't account for.`);
  else f.append(`What's left over, about ${num(a.beta, 1)}% a year, is within the range of luck.`);

  $("period-note").textContent = `${d.months} months of returns. Together the six factors explain ${Math.round(d.r2)}% of its monthly ups and downs.`;
  $("next-links").replaceChildren(
    el("a", { href: `/drawdowns/?${new URLSearchParams([["s", `fund:${state.code}`], ["s", "index:NIFTY 500"]])}`, text: "See every fall it took, against the Nifty 500" }),
    el("a", { href: `/handle-it/?${new URLSearchParams({ kind: "fund", key: state.code })}`, text: "Could you have held it through its worst crash?" }));
  drawBand(); drawPulls(); drawTime();
}

/* ---------- the spectrum ---------- */
function drawBand() {
  const band = $("band"), d = data;
  const lines = FACTORS.map((f, i) => {
    const t = d.factors[f.k], m = Math.min(Math.abs(t.beta), 1.2), s = sig(t);
    const ln = el("i", { class: "ln" + (t.beta < 0 ? " dark" : "") });
    ln.style.left = `${(i + 0.5) / FACTORS.length * 100}%`;
    ln.style.setProperty("--c", f.hue);
    ln.style.setProperty("--w", `${(3 + m * 16).toFixed(1)}px`);
    ln.style.setProperty("--o", t.beta < 0 ? (s ? .95 : .45) : (s ? (.4 + .6 * Math.min(m, 1)).toFixed(2) : .2));
    return ln;
  });
  band.replaceChildren(...lines);
  band.setAttribute("aria-label", "Factor spectrum: " + FACTORS.map(f => `${f.name} ${num(d.factors[f.k].beta)}`).join(", "));
  let names = band.nextElementSibling;
  if (!names?.classList.contains("band-names")) { names = el("div", { class: "band-names", "aria-hidden": "true" }); band.after(names); }
  names.replaceChildren(...FACTORS.map((f, i) => {
    const s = el("span", {}, f.name, el("small", { text: num(d.factors[f.k].beta) }));
    s.style.left = `${(i + 0.5) / FACTORS.length * 100}%`;
    return s;
  }));
}

/* ---------- the pulls ---------- */
function niceTicks(lo, hi, px) {
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10].find(s => s / (hi - lo) * px >= 60) || 10;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(4));
  return out;
}
function track(svg, lo, hi, t, color) {
  const W = svg.clientWidth || svg.parentNode.clientWidth, x = v => (v - lo) / (hi - lo) * W;
  const a = Math.max(lo, t.beta - 1.96 * t.se), b = Math.min(hi, t.beta + 1.96 * t.se), s = sig(t);
  svg.replaceChildren(
    S("line", { class: "track", x1: 0, x2: W, y1: 13, y2: 13 }),
    S("line", { class: "zero", x1: x(0), x2: x(0), y1: 3, y2: 23 }),
    S("line", { class: "range", x1: x(a), x2: x(b), y1: 13, y2: 13, stroke: s ? color : "#5A63A8", "stroke-opacity": s ? .45 : .6 }),
    S("circle", { cx: x(t.beta), cy: 13, r: 6, fill: s ? color : "#8890C8", stroke: "#0B1040", "stroke-width": 2 }));
}
function drawPulls() {
  const d = data, box = $("pulls");
  const all = ROWS.map(k => d.factors[k]);
  let lo = Math.min(-0.4, ...all.map(t => t.beta - 1.96 * t.se)), hi = Math.max(1.1, ...all.map(t => t.beta + 1.96 * t.se));
  lo = Math.floor(lo * 5) / 5; hi = Math.ceil(hi * 5) / 5;
  const rows = ROWS.map(k => {
    const f = BY[k], t = d.factors[k];
    const what = k === "MKT_RF" ? `Moves about ${Math.round(t.beta * 100)}% as much as the market`
      : sig(t) ? `Leans toward ${t.beta > 0 ? f.pos : f.neg}` : "No reliable lean either way";
    const svg = S("svg", { "aria-hidden": "true" });
    const row = el("div", { class: "pull" + (sig(t) ? "" : " weak") },
      el("div", { class: "pull-name" }, f.name, el("small", { text: what })), svg,
      el("div", { class: "pull-val" }, num(t.beta), el("small", { text: evidence(t.p) })));
    return { row, svg, t, color: f.hue };
  });
  const scaleSvg = S("svg", { "aria-hidden": "true" });
  const scale = el("div", { class: "scale-row" }, el("span"), scaleSvg, el("span"));
  /* alpha has its own scale: % a year */
  const a = d.alpha, am = Math.max(4, Math.ceil(Math.max(Math.abs(a.beta - 1.96 * a.se), Math.abs(a.beta + 1.96 * a.se)) / 2) * 2);
  const aSvg = S("svg", { "aria-hidden": "true" });
  const aRow = el("div", { class: "pull alpha" + (sig(a) ? "" : " weak") },
    el("div", { class: "pull-name" }, "Alpha", el("small", { text: "Return a year the factors don't explain" })), aSvg,
    el("div", { class: "pull-val" }, `${num(a.beta, 1)}%`, el("small", { text: evidence(a.p) })));
  const aScaleSvg = S("svg", { "aria-hidden": "true" });
  const aScale = el("div", { class: "scale-row" }, el("span"), aScaleSvg, el("span"));
  box.replaceChildren(...rows.map(r => r.row), scale, aRow, aScale);
  const paint = () => {
    rows.forEach(r => track(r.svg, lo, hi, r.t, r.color));
    track(aSvg, -am, am, a, ALPHA_HUE);
    for (const [svg, l, h, unit] of [[scaleSvg, lo, hi, ""], [aScaleSvg, -am, am, "%"]]) {
      const W = svg.clientWidth;
      svg.replaceChildren(...niceTicks(l, h, W).map(v =>
        T({ x: (v - l) / (h - l) * W, y: 15, "text-anchor": "middle" }, `${num(v, Number.isInteger(v) ? 0 : 1, false)}${unit}`)));
    }
  };
  paint(); drawPulls.paint = paint;
}

/* ---------- over time ---------- */
let timeIdx = -1;
function drawTime() {
  const r = data.rolling, box = $("time"), fig = $("time-fig");
  if (!r) {
    fig.hidden = false;
    $("time-cap").textContent = "Over time";
    $("time-read").textContent = `Needs at least ${36 + 6} months of history to show how the pulls changed; this period has ${data.months}.`;
    box.replaceChildren(); return;
  }
  $("time-cap").textContent = "Over time, in rolling 3-year windows";
  const keys = [...ROWS, "Alpha"];
  box.replaceChildren(...keys.map(k => {
    const s = r.series[k], f = BY[k];
    const vals = s.beta.filter(v => v != null);
    const h = el("h3", {}, k === "Alpha" ? "Alpha" : f.name,
      el("small", { text: k === "Alpha" ? `${num(Math.min(...vals), 1)}% to ${num(Math.max(...vals), 1)}% a year`
        : `${num(Math.min(...vals))} to ${num(Math.max(...vals))}` }));
    return el("div", { class: "panel", "data-k": k }, h, S("svg", { "aria-hidden": "true" }));
  }));
  box.setAttribute("aria-label", "Rolling three-year exposures. Use the arrow keys to read them month by month.");
  paintTime();
}
function paintTime() {
  const r = data?.rolling; if (!r) return;
  const n = r.dates.length;
  for (const p of $("time").children) {
    const k = p.dataset.k, s = r.series[k], svg = p.querySelector("svg");
    const W = svg.clientWidth, H = 120, pt = 6, pb = 18;
    const color = k === "Alpha" ? ALPHA_HUE : BY[k].hue;
    const b = s.beta, lo0 = Math.min(...b), hi0 = Math.max(...b), span = Math.max(hi0 - lo0, k === "Alpha" ? 2 : 0.1);
    const lo = Math.min(0, lo0 - span * 0.35), hi = Math.max(0, hi0 + span * 0.35);
    const x = i => i / (n - 1) * W, y = v => pt + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - pt - pb);
    const up = b.map((v, i) => `${x(i).toFixed(1)},${y(v + 1.96 * s.se[i]).toFixed(1)}`);
    const dn = b.map((v, i) => `${x(i).toFixed(1)},${y(v - 1.96 * s.se[i]).toFixed(1)}`).reverse();
    const y0 = new Date(r.dates[0]).getFullYear(), y1 = new Date(r.dates[n - 1]).getFullYear();
    const kids = [
      S("line", { class: "grid", x1: 0, x2: W, y1: H - pb, y2: H - pb }),
      S("line", { class: "zero", x1: 0, x2: W, y1: y(0), y2: y(0) }),
      S("polygon", { points: [...up, ...dn].join(" "), fill: color, "fill-opacity": .13 }),
      S("polyline", { points: b.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" "), fill: "none", stroke: color, "stroke-width": 1.8, "stroke-linejoin": "round" }),
      T({ x: 0, y: H - 3 }, y0), T({ x: W, y: H - 3, "text-anchor": "end" }, y1),
    ];
    if (timeIdx >= 0) kids.push(S("line", { class: "cursor", x1: x(timeIdx), x2: x(timeIdx), y1: pt, y2: H - pb }),
      S("circle", { cx: x(timeIdx), cy: y(b[timeIdx]), r: 3.5, fill: color }));
    svg.replaceChildren(...kids);
  }
  const read = $("time-read");
  if (timeIdx < 0) { read.textContent = "Each line is one 3-year window ending that month; the shading is its 95% range. Point at a chart to read it."; return; }
  read.replaceChildren(el("b", { text: `3 years to ${month(r.dates[timeIdx])}: ` }),
    [...ROWS.map(k => `${BY[k].name} ${num(r.series[k].beta[timeIdx])}`), `alpha ${num(r.series.Alpha.beta[timeIdx], 1)}% a year`].join(", "));
}
$("time").addEventListener("pointermove", e => {
  const svg = e.target.closest(".panel")?.querySelector("svg"); if (!svg || !data?.rolling) return;
  const rr = svg.getBoundingClientRect(), n = data.rolling.dates.length;
  const i = Math.round(Math.max(0, Math.min(1, (e.clientX - rr.left) / rr.width)) * (n - 1));
  if (i !== timeIdx) { timeIdx = i; paintTime(); }
});
$("time").addEventListener("pointerleave", () => { timeIdx = -1; paintTime(); });
$("time").addEventListener("keydown", e => {
  if (!data?.rolling) return;
  const n = data.rolling.dates.length;
  const to = { ArrowRight: timeIdx + 1, ArrowLeft: timeIdx < 0 ? n - 1 : timeIdx - 1, Home: 0, End: n - 1, Escape: -1 }[e.key];
  if (to === undefined) return;
  e.preventDefault(); timeIdx = e.key === "Escape" ? -1 : Math.max(0, Math.min(n - 1, to)); paintTime();
});

let lastW = 0;
new ResizeObserver(() => {
  const w = result.clientWidth;
  if (data && w !== lastW) { lastW = w; drawPulls.paint?.(); paintTime(); }
}).observe(result);

/* ---------- start: a fund from the link, or the worked example ---------- */
const q = new URLSearchParams(location.search);
state.years = ["3", "5", "10", "all"].includes(q.get("years")) ? q.get("years") : "all";
yearsSel.value = state.years;
if (/^\d{3,7}$/.test(q.get("code") || "")) state.code = q.get("code");
else {
  state.code = EXAMPLE.code; input.value = EXAMPLE.name;
  $("search-note").textContent = "An example to start with. Type any fund's name to split it instead.";
}
run();
api("/api/indices").then(d => { $("asof").textContent = `Index data to ${month(d.asOf)}, from NSE.`; }).catch(() => {});
