import { api, pct, el, month, tone, onTheme } from "/prism.js";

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
  drawPulls(); drawTime();
}

/* ---------- the exposures: vertical columns, alpha first ---------- */
function niceTicks(lo, hi, px, min = 46) {
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20].find(s => s / (hi - lo) * px >= min) || 20;
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(4));
  return out;
}
const stars = p => p < 0.01 ? "***" : p < 0.05 ? "**" : p < 0.1 ? "*" : "";
const SHORT = { MKT_RF: "Mkt", SMB: "Size", HML: "Val", RMW: "Prof", CMA: "Inv", WML: "Mom" };

/* one panel of columns on its own scale: bars from zero, the estimate and
   its stars above (or below) each, and the 95% range as a whisker */
/* how far a panel reaches above and below zero, with room for labels */
function reach(items) {
  const ext = items.flatMap(c => [c.t.beta - 1.96 * c.t.se, c.t.beta + 1.96 * c.t.se, c.t.beta]);
  const pad = (Math.max(...ext, 0) - Math.min(...ext, 0) || 1) * 0.2;
  return { up: Math.max(0, ...ext) + pad, down: Math.min(0, ...ext) < 0 ? -Math.min(0, ...ext) + pad : 0 };
}
function columns(svg, items, x0, x1, H, top, bottom, unit, narrow, share) {
  /* share: the part of the height below zero, the same for both panels so their zero lines meet */
  const r = reach(items), up = Math.max(r.up, r.down * (1 - share) / Math.max(share, 1e-6));
  const down = share > 0 ? Math.max(r.down, up * share / (1 - share)) : 0;
  const lo = -down, hi = up;
  const y = v => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const band = (x1 - x0) / items.length, bw = Math.min(56, band * (narrow ? 0.62 : 0.5));
  const out = [];
  for (const v of niceTicks(lo, hi, H - top - bottom, 40))
    out.push(S("line", { class: "grid", x1: x0, x2: x1, y1: y(v), y2: y(v) }),
      T({ class: "tick", x: x0 - 8, y: y(v) + 4, "text-anchor": "end" }, `${num(v, Math.abs(v) < 1 && !Number.isInteger(v) ? 1 : 0, false)}${unit}`));
  out.push(S("line", { class: "zero", x1: x0, x2: x1, y1: y(0), y2: y(0) }));
  items.forEach((c, i) => {
    const cx = x0 + band * (i + 0.5), t = c.t, s = sig(t), up = t.beta >= 0;
    const a = t.beta - 1.96 * t.se, b = t.beta + 1.96 * t.se;
    out.push(S("rect", { x: cx - bw / 2, y: Math.min(y(0), y(t.beta)), width: bw, height: Math.max(1.5, Math.abs(y(t.beta) - y(0))),
      fill: c.color, "fill-opacity": s ? 1 : .26, stroke: s ? "none" : c.color, "stroke-opacity": .75, rx: 2 }));
    out.push(S("path", { class: "ci", d: `M${cx} ${y(a)}V${y(b)}M${cx - 7} ${y(a)}h14M${cx - 7} ${y(b)}h14` }));
    const edge = up ? y(Math.max(b, t.beta)) - 10 : y(Math.min(a, t.beta)) + 18;
    out.push(T({ class: "val" + (s ? "" : " weak"), x: cx, y: edge, "text-anchor": "middle" },
      `${num(t.beta, unit ? 1 : 2)}${unit}${!narrow && stars(t.p) ? " " + stars(t.p) : ""}`));
    const second = narrow ? stars(t.p) : evidence(t.p);
    if (second) out.push(T({ class: narrow ? "val" : "ev", x: cx, y: up ? edge - (narrow ? 13 : 17) : edge + (narrow ? 13 : 16), "text-anchor": "middle" }, second));
    out.push(T({ class: "name", x: cx, y: H - 10, "text-anchor": "middle" }, c.label));
  });
  return out;
}

function drawPulls() {
  const d = data, box = $("pulls");
  const svg = S("svg", { role: "img", class: "cols" });
  svg.setAttribute("aria-label", "Exposures: " + [`alpha ${num(d.alpha.beta, 1)}% a year, ${evidence(d.alpha.p)}`,
    ...ROWS.map(k => `${BY[k].name} ${num(d.factors[k].beta)}, ${evidence(d.factors[k].p)}`)].join("; "));
  box.replaceChildren(svg,
    el("p", { class: "note legend", text: "*** strong evidence (p < 0.01), ** some evidence (p < 0.05), * weak (p < 0.1). Faded columns could be noise. Alpha is in % a year, on its own scale." }));
  const paint = () => {
    const W = svg.clientWidth || box.clientWidth, narrow = W < 640, H = narrow ? 340 : 420;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.style.height = `${H}px`; svg.classList.toggle("narrow", narrow);
    const left = narrow ? 34 : 44, gap = narrow ? 18 : 64, top = narrow ? 40 : 34, bottom = 34;
    const aW = narrow ? (W - left - gap - 12) / 7 : Math.max(90, (W - left - gap) / 7);
    const aItems = [{ t: d.alpha, color: tone(ALPHA_HUE), label: "Alpha" }];
    const fItems = ROWS.map(k => ({ t: d.factors[k], color: tone(BY[k].hue), label: narrow ? SHORT[k] : BY[k].name }));
    const share = Math.min(0.9, Math.max(...[aItems, fItems].map(reach).map(r => r.down / (r.up + r.down))));
    svg.replaceChildren(
      ...columns(svg, aItems, left, left + aW, H, top, bottom, "%", narrow, share),
      S("line", { class: "divider", x1: left + aW + gap / 2 + 6, x2: left + aW + gap / 2 + 6, y1: 8, y2: H - 4 }),
      ...columns(svg, fItems, left + aW + gap + 12, W, H, top, bottom, "", narrow, share));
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
    const color = tone(k === "Alpha" ? ALPHA_HUE : BY[k].hue);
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
onTheme(() => { if (data) { drawPulls.paint?.(); paintTime(); } });
api("/api/indices").then(d => { $("asof").textContent = `Index data to ${month(d.asOf)}, from NSE.`; }).catch(() => {});
