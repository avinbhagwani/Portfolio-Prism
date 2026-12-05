import { api, pct, el, month, tone, onTheme } from "/prism.js";
import { picker } from "/picker.js";

const COLORS = ["#7FB2FF", "#FFB35C", "#5FE0B0", "#E58BFF", "#FF7A86", "#F2E36B"];
const MAX = 6;
const DEFAULT = [
  { id: "index:NIFTY MIDCAP 150", label: "Nifty Midcap 150" },
  { id: "index:NIFTY 50", label: "Nifty 50" },
];
const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...kids); return n;
};
const T = (attrs, text) => { const n = S("text", attrs); n.textContent = text; return n; };
const dur = days => {
  const m = Math.round(days / 30.44), y = Math.floor(m / 12), r = m % 12;
  if (m < 1) return "under a month";
  if (!y) return `${m} month${m > 1 ? "s" : ""}`;
  return `${y} year${y > 1 ? "s" : ""}${r ? ` ${r} month${r > 1 ? "s" : ""}` : ""}`;
};

let picks = [], period = "max", data = null, req = 0, cursor = -1, focusEp = null, epSeries = 0;
const result = $("result");

/* ---------- the sentence: chips and the add box ---------- */
function drawChips() {
  $("chips").replaceChildren(...picks.map((p, i) => {
    const c = el("span", { class: "chip" }, p.label);
    c.style.setProperty("--c", tone(COLORS[i]));
    if (picks.length > 1) c.append(el("button", { type: "button", "aria-label": `Remove ${p.label}`, text: "✕",
      onclick: () => { picks.splice(i, 1); epSeries = 0; drawChips(); run(); } }));
    return c;
  }));
  $("add-wrap").hidden = picks.length >= MAX;
}
picker({
  input: $("add"), list: $("add-list"),
  exclude: () => picks.map(p => p.id),
  onPick: it => { if (picks.length < MAX) { picks.push({ id: `${it.kind}:${it.key}`, label: it.label }); drawChips(); run(); } },
});
$("ask").addEventListener("submit", e => e.preventDefault());
$("period").addEventListener("change", e => { period = e.target.value; run(); });

/* ---------- data ---------- */
async function run() {
  const me = ++req;
  const q = new URLSearchParams(); picks.forEach(p => q.append("s", p.id)); q.set("period", period);
  history.replaceState(null, "", `?${q}`);
  result.setAttribute("aria-busy", "true");
  try {
    const d = await api(`/api/drawdowns?${q}`);
    if (me !== req) return;
    data = d; focusEp = null; cursor = -1;
    d.series.forEach((s, i) => { s.color = tone(COLORS[i]); if (picks[i]) picks[i].label = s.label; });
    drawChips(); render();
  } catch (e) {
    if (me === req) { $("finding").textContent = e.message; $("period-note").textContent = ""; }
  } finally { if (me === req) result.setAttribute("aria-busy", "false"); }
}

function render() {
  const S_ = data.series, worst = s => s.episodes[0]?.depth ?? 0;
  const f = $("finding"); f.replaceChildren();
  const deep = [...S_].sort((a, b) => worst(a) - worst(b));
  const w = deep[0], e = w.episodes[0];
  if (!e) f.append("None of these fell more than 2% in this window.");
  else {
    f.append(el("b", { text: w.label }), S_.length > 1 ? " fell furthest: " : "'s worst fall was ",
      `${pct(e.depth)} from ${month(e.peak)} to its low in ${month(e.trough)}, `,
      e.recovered ? `and it took until ${month(e.recovered)} to get back (${dur(e.underDays)} below its high).`
        : `and it still hasn't got back, ${dur(e.underDays)} later.`);
    if (S_.length > 1) {
      const best = deep[deep.length - 1];
      f.append(" ", el("b", { text: best.label }), ` held up best: its worst fall was ${pct(worst(best))}.`);
    }
  }
  const under = S_.filter(s => s.now <= -5);
  $("period-note").textContent = `From ${month(data.start)} to ${month(data.end)}. ` + (under.length
    ? `Right now ${under.map(s => `${s.label} is ${Math.abs(s.now).toFixed(0)}%`).join(", ")} below ${under.length > 1 ? "their highs" : "its high"}.`
    : "Everything here is within 5% of its high right now.");
  /* onward: what drives each fund, and the deepest one as a game */
  $("next-links").replaceChildren(
    ...S_.filter(s => s.kind === "fund").map(s => el("a", { href: `/factor/?code=${s.key}`, text: `What drives ${s.label}?` })),
    el("a", { href: `/handle-it/?${new URLSearchParams({ kind: w.kind, key: w.key })}`, text: `Could you have sat through ${w.label}'s worst fall?` }));
  drawSummary(); drawPicker(); drawEpisodes(); drawChart();
}

/* ---------- chart: fall from the previous high ---------- */
function drawChart() {
  const box = $("chart"), W = box.clientWidth, H = box.clientHeight, narrow = W < 560;
  const pad = { l: narrow ? 40 : 48, r: 8, t: 12, b: 28 };
  const n = data.dates.length;
  const lo = Math.min(-10, ...data.series.flatMap(s => s.dd.filter(v => v != null)));
  const step = lo < -60 ? 20 : 10, bottom = Math.floor(lo / step) * step;
  const x = i => pad.l + i / (n - 1) * (W - pad.l - pad.r), y = v => pad.t + (v / bottom) * (H - pad.t - pad.b);
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, height: H, "aria-hidden": "true" });
  for (let v = 0; v >= bottom; v -= step) svg.append(
    S("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }),
    T({ x: pad.l - 8, y: y(v) + 4, "text-anchor": "end" }, v ? `${v}%`.replace("-", "−") : "High"));
  /* year ticks */
  const y0 = +data.dates[0].slice(0, 4), y1 = +data.dates[n - 1].slice(0, 4);
  const every = Math.max(1, Math.ceil((y1 - y0 + 1) / (W / 70)));
  for (let yr = y0 + 1; yr <= y1; yr++) {
    if ((yr - y0) % every) continue;
    const i = data.dates.findIndex(d => d >= `${yr}-01-01`); if (i < 0) continue;
    svg.append(T({ x: x(i), y: H - 6, "text-anchor": "middle" }, yr));
  }
  /* the chosen fall, shaded */
  if (focusEp) {
    const s = data.series[focusEp.s], ep = s.episodes[focusEp.e];
    const i0 = data.dates.findIndex(d => d >= ep.peak), i1 = ep.recovered ? data.dates.findIndex(d => d >= ep.recovered) : n - 1;
    const it = data.dates.findIndex(d => d >= ep.trough);
    svg.append(S("rect", { class: "span", x: x(Math.max(0, i0)), y: pad.t, width: x(i1 < 0 ? n - 1 : i1) - x(Math.max(0, i0)), height: H - pad.t - pad.b }),
      S("line", { class: "span-edge", x1: x(it), x2: x(it), y1: pad.t, y2: y(ep.depth) }),
      T({ class: "span-label", x: x(it), y: Math.min(H - pad.b - 6, y(ep.depth) + 18), "text-anchor": "middle" }, pct(ep.depth)));
  }
  data.series.forEach((s, k) => {
    const pts = s.dd.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean);
    const dim = focusEp && focusEp.s !== k;
    svg.append(S("polygon", { class: "area", points: `${x(0)},${y(0)} ${pts.join(" ")} ${x(n - 1)},${y(0)}`, fill: s.color, "fill-opacity": dim ? .02 : .07 }),
      S("polyline", { class: "dd" + (dim ? " dim" : ""), points: pts.join(" "), stroke: s.color }));
  });
  if (cursor >= 0) {
    svg.append(S("line", { class: "cursor", x1: x(cursor), x2: x(cursor), y1: pad.t, y2: H - pad.b }));
    data.series.forEach(s => { const v = s.dd[cursor]; if (v != null) svg.append(S("circle", { cx: x(cursor), cy: y(v), r: 4, fill: s.color, stroke: tone("#0B1040"), "stroke-width": 2 })); });
  }
  box.replaceChildren(svg);
  box.setAttribute("aria-label", "Fall from previous high over time. " + data.series.map(s => `${s.label}: worst ${pct(s.episodes[0]?.depth ?? 0)}`).join("; "));
  drawChart.x = x; drawChart.pad = pad;
  readout();
}
function readout() {
  const r = $("hover-read");
  if (cursor < 0) { r.textContent = "Point at the chart, or use the arrow keys, to read any week."; return; }
  r.replaceChildren(el("b", { text: `Week of ${new Date(data.dates[cursor]).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` }),
    ...data.series.flatMap(s => { const sw = el("span", { class: "sw" }); sw.style.setProperty("--c", s.color);
      const v = s.dd[cursor]; return [sw, `${s.label} ${v == null ? "–" : v === 0 ? "at its high" : pct(v)}`]; }));
}
const chart = $("chart");
chart.addEventListener("pointermove", e => {
  if (!data) return;
  const r = chart.getBoundingClientRect(), { pad } = drawChart, n = data.dates.length;
  const t = (e.clientX - r.left - pad.l) / (r.width - pad.l - pad.r);
  const i = Math.round(Math.max(0, Math.min(1, t)) * (n - 1));
  if (i !== cursor) { cursor = i; drawChart(); }
});
chart.addEventListener("pointerleave", () => { cursor = -1; drawChart(); });
chart.addEventListener("keydown", e => {
  if (!data) return;
  const n = data.dates.length, big = e.shiftKey ? 52 : 4;
  const to = { ArrowRight: cursor + big, ArrowLeft: cursor < 0 ? n - 1 : cursor - big, Home: 0, End: n - 1, Escape: -1 }[e.key];
  if (to === undefined) return;
  e.preventDefault(); cursor = e.key === "Escape" ? -1 : Math.max(0, Math.min(n - 1, to)); drawChart();
});

/* ---------- summary table ---------- */
function drawSummary() {
  const rows = [...data.series].sort((a, b) => (a.episodes[0]?.depth ?? 0) - (b.episodes[0]?.depth ?? 0));
  const deepest = rows[0];
  $("summary").tBodies[0].replaceChildren(...rows.map(s => {
    const e = s.episodes[0], nm = el("td", { class: "name", text: s.label }); nm.style.setProperty("--c", s.color);
    return el("tr", {}, nm,
      el("td", {}, e ? pct(e.depth) : "–", el("small", { text: e ? `${month(e.peak)} to ${month(e.trough)}` : "" })),
      el("td", { text: s.now === 0 ? "At its high" : pct(s.now) }),
      el("td", { text: dur(s.longest) }),
      el("td", { text: `${s.below10}% of days` }),
      el("td", { text: s.bigFalls }));
  }));
}

/* ---------- the worst falls of one series ---------- */
function drawPicker() {
  epSeries = Math.min(epSeries, data.series.length - 1);
  $("ep-pick").replaceChildren(...data.series.map((s, i) => {
    const b = el("button", { type: "button", "aria-pressed": i === epSeries, text: s.label,
      onclick: () => { epSeries = i; focusEp = null; drawPicker(); drawEpisodes(); drawChart(); } });
    b.style.setProperty("--c", s.color); return b;
  }));
}
function drawEpisodes() {
  const s = data.series[epSeries], deepest = Math.min(...s.episodes.map(e => e.depth), -1);
  const list = $("episodes");
  if (!s.episodes.length) { list.replaceChildren(el("li", { class: "note", text: "No falls of more than 2% in this window." })); return; }
  list.replaceChildren(...s.episodes.map((e, k) => {
    const bar = el("i"); bar.style.setProperty("--w", `${e.depth / deepest * 100}%`);
    const li = el("li", { class: "ep", tabindex: "0" },
      el("span", { class: "ep-depth", text: pct(e.depth) }),
      el("span", { class: "ep-bar" }, bar),
      el("span", { class: "ep-when" }, el("b", { text: `${month(e.peak)} high` }), ` to the low in ${month(e.trough)} (${dur(e.fallDays)}). `,
        e.recovered ? `Back by ${month(e.recovered)}: ${dur(e.underDays)} under water.` : el("span", { class: "open", text: `Not back yet: ${dur(e.underDays)} and counting.` })));
    li.style.setProperty("--c", s.color);
    const on = () => { focusEp = { s: epSeries, e: k }; [...list.children].forEach(x => x.classList.toggle("on", x === li)); drawChart(); };
    const off = () => { focusEp = null; li.classList.remove("on"); drawChart(); };
    li.addEventListener("pointerenter", on); li.addEventListener("focus", on);
    li.addEventListener("pointerleave", off); li.addEventListener("blur", off);
    return li;
  }));
}

let lastW = 0;
new ResizeObserver(() => { const w = chart.clientWidth; if (data && w !== lastW) { lastW = w; drawChart(); } }).observe(chart);

/* ---------- start ---------- */
const q = new URLSearchParams(location.search);
const fromUrl = q.getAll("s").filter(s => /^(index|fund):.+/.test(s)).slice(0, MAX);
picks = fromUrl.length ? fromUrl.map(id => ({ id, label: id.split(":")[1] })) : DEFAULT.map(p => ({ ...p }));
period = ["3", "5", "10", "max"].includes(q.get("period")) ? q.get("period") : "max";
$("period").value = period;
drawChips(); run();
onTheme(() => { drawChips(); if (data) { data.series.forEach((s, i) => { s.color = tone(COLORS[i]); }); render(); } });
api("/api/indices").then(d => { $("asof").textContent = `Index data to ${month(d.asOf)}, from NSE.`; }).catch(() => {});
