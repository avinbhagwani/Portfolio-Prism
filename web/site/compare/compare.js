import { api, pct, lakh, month, el, tone, onTheme } from "/prism.js";

const $ = id => document.getElementById(id);
const sel = { a: $("a"), b: $("b"), bench: $("bench"), period: $("period") };
const result = $("result"), chart = $("chart"), hoverRead = $("hover-read");
const COLORS = ["var(--a)", "var(--b)", "var(--bench)"];
const RAW = { "var(--a)": "#7FB2FF", "var(--b)": "#FFB35C", "var(--bench)": "#C9CDF2" };
let data = null, hoverI = -1, reqId = 0;

/* ---------- pickers ---------- */
function fill(select, items, value) {
  const groups = new Map();
  for (const it of items) (groups.get(it.group) || groups.set(it.group, []).get(it.group)).push(it);
  select.replaceChildren(...[...groups].map(([g, list]) =>
    el("optgroup", { label: g }, ...list.map(it => el("option", { value: it.name, text: it.display })))));
  select.value = value;
}

async function init() {
  const q = new URLSearchParams(location.search);
  const meta = await api("/api/indices");
  $("asof").textContent = `Index data to ${month(meta.asOf)}, from NSE.`;
  const all = meta.indices;
  const broad = all.filter(i => /broad/i.test(i.group));
  const has = n => all.some(i => i.name === n);
  fill(sel.a, all, has(q.get("a")) ? q.get("a") : "NIFTY200 MOMENTUM 30");
  fill(sel.b, all, has(q.get("b")) ? q.get("b") : "NIFTY500 VALUE 50");
  fill(sel.bench, broad.length ? broad : all, has(q.get("bench")) ? q.get("bench") : meta.benchmark);
  if (["1", "3", "5", "10", "max"].includes(q.get("period"))) sel.period.value = q.get("period");
  $("ask").addEventListener("change", e => { fit(e.target); run(); });
  Object.values(sel).forEach(fit);
  document.fonts.ready.then(() => Object.values(sel).forEach(fit));
  run();
}

/* A native select is as wide as its longest option; size each one to the
   option that is showing, so the sentence reads as a sentence. */
const ruler = el("span", { "aria-hidden": "true" });
ruler.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font-weight:600";
document.body.append(ruler);
function fit(s) {
  if (!s || s.tagName !== "SELECT") return;
  const cs = getComputedStyle(s);
  for (const k of ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "fontStretch"]) ruler.style[k] = cs[k];
  ruler.textContent = s.options[s.selectedIndex]?.text || "";
  s.style.width = `calc(${ruler.offsetWidth}px + 1.4em)`;
}

/* ---------- ask and answer ---------- */
async function run() {
  const p = { a: sel.a.value, b: sel.b.value, bench: sel.bench.value, period: sel.period.value };
  history.replaceState(null, "", "?" + new URLSearchParams(p));
  result.setAttribute("aria-busy", "true");
  const id = ++reqId;
  try {
    const d = await api("/api/compare?" + new URLSearchParams(p));
    if (id !== reqId) return;               /* a newer question was asked meanwhile */
    data = d;
    // the API drops duplicates; keep colour by role, not by position
    data.series.forEach(s => {
      s.color = s.name === p.a ? COLORS[0] : s.name === p.b ? COLORS[1] : COLORS[2];
      s.role = s.name === p.a ? "a" : s.name === p.b ? "b" : "bench";
    });
    tell(); table(); draw();
  } catch (e) {
    if (id !== reqId) return;
    $("finding").textContent = `That comparison couldn't be worked out: ${e.message}. Try another pair of indices.`;
  } finally {
    if (id === reqId) result.setAttribute("aria-busy", "false");
  }
}

const span = d => d.years == null ? `since ${month(d.start)}`
  : d.years === 1 ? "over the last year" : `over the last ${d.years} years`;

function tell() {
  const S = data.series, A = S.find(s => s.role === "a"), B = S.find(s => s.role === "b");
  const bench = S.find(s => s.benchmark);
  const f = $("finding"); f.replaceChildren();
  const name = s => el("b", { class: s.role, text: s.display });
  if (!B || !A) {
    f.append("Pick two different indices to compare.");
  } else {
    const [hi, lo] = A.cagr >= B.cagr ? [A, B] : [B, A];
    const end = hi.growth[hi.growth.length - 1];
    f.append(`${span(data)[0].toUpperCase()}${span(data).slice(1)}, `, name(hi),
      ` returned ${pct(hi.cagr)} a year, against ${pct(lo.cagr)} for `, name(lo), ". ",
      bench && !bench.role.match(/^[ab]$/) ? `The ${bench.display} made ${pct(bench.cagr)}. ` : "",
      `₹1 lakh in ${hi.display} became ${lakh(end)}.`);
  }
  $("period-note").textContent = data.shortened
    ? `Not every index goes back that far, so this covers the shared history from ${month(data.start)}.` : "";
  /* onward, with the same picks */
  const q = new URLSearchParams(); S.forEach(s => q.append("s", `index:${s.name}`));
  q.set("period", sel.period.value === "1" ? "3" : sel.period.value);
  $("next-links").replaceChildren(
    el("a", { href: `/drawdowns/?${q}`, text: "See every fall they took" }),
    A ? el("a", { href: `/handle-it/?${new URLSearchParams({ kind: "index", key: A.name })}`, text: `Could you have held ${A.display} through its worst crash?` }) : "");
}

/* ---------- table ---------- */
const ROWS = [
  { k: "cagr", label: "Annual return", why: "What it earned a year, dividends included", fmt: v => pct(v), best: Math.max },
  { k: "vol", label: "Volatility", why: "How much returns swung from month to month", fmt: v => pct(v), best: Math.min },
  { k: "worstFall", label: "Worst fall", why: "Deepest drop from a previous high", fmt: v => pct(v), best: Math.max,
    sub: s => `${month(s.worstFrom)} to ${month(s.worstTo)}, ${s.recovered ? `recovered ${month(s.recovered)}` : "not yet recovered"}` },
  { k: "upCapture", label: "Upside capture", why: "Share of the benchmark's rising months it caught",
    fmt: v => v == null ? "–" : v.toFixed(0), best: Math.max, skipBench: true },
  { k: "downCapture", label: "Downside capture", why: "Share of the benchmark's falling months it took",
    fmt: v => v == null ? "–" : v.toFixed(0), best: Math.min, skipBench: true },
];

function table() {
  const S = data.series, t = $("stats");
  const head = t.querySelector("thead tr");
  head.replaceChildren(el("th", { scope: "col", text: "Measure" }), ...S.map(s => {
    const dot = el("span", { class: "dot" + (s.role === "bench" ? " dash" : "") });
    dot.style.setProperty("--c", s.color);
    return el("th", { scope: "col" }, dot, s.display);
  }));
  t.tBodies[0].replaceChildren(...ROWS.map(r => {
    const vals = S.filter(s => !(r.skipBench && s.role === "bench")).map(s => s[r.k]).filter(v => v != null);
    const best = vals.length > 1 ? r.best(...vals) : null;
    return el("tr", {},
      el("th", { scope: "row" }, r.label, el("small", { text: r.why })),
      ...S.map(s => {
        const v = s[r.k], na = r.skipBench && s.role === "bench";
        return el("td", { class: !na && v === best ? "lead" : "" }, na ? "100" : r.fmt(v),
          ...(r.sub && !na ? [el("small", { text: r.sub(s) })] : []));
      }));
  }));
}

/* ---------- chart: growth of ₹1 lakh ---------- */
const NS = "http://www.w3.org/2000/svg";
const svgEl = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
let geo = null;

function draw() {
  if (!data) return;
  const W = chart.clientWidth, H = chart.clientHeight, narrow = W < 560;
  const pad = { l: 52, r: narrow ? 64 : 215, t: 12, b: 30 };
  const n = data.dates.length, S = data.series;
  const vals = S.flatMap(s => s.growth.filter(v => v != null));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 5].map(x => x * 1e5).find(s => (hi - lo) / s <= 6) || 1e6;
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const x = i => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const y = v => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  geo = { x, y, n, pad, W, H };

  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  for (let v = lo; v <= hi + 1; v += step) {
    svg.append(svgEl("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }));
    const t = svgEl("text", { x: pad.l - 10, y: y(v) + 4, "text-anchor": "end" });
    t.textContent = `₹${(v / 1e5).toFixed(step < 1e5 ? 1 : 0)}L`; svg.append(t);
  }
  /* a year tick at each January, thinned to fit */
  const years = data.dates.map((d, i) => [d, i]).filter(([d]) => d.slice(5, 7) === "01");
  const every = Math.ceil(years.length / Math.max(2, Math.floor((W - pad.l - pad.r) / 70)));
  years.filter((_, k) => k % every === 0).forEach(([d, i]) => {
    const t = svgEl("text", { x: x(i), y: H - 6, "text-anchor": "middle" }); t.textContent = d.slice(0, 4); svg.append(t);
  });
  /* benchmark first, so the two indices sit on top of it */
  const order = [...S].sort((p, q) => (q.role === "bench") - (p.role === "bench"));
  for (const s of order) {
    const dpath = s.growth.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .filter(Boolean).map((p, k) => (k ? "L" : "M") + p).join("");
    svg.append(svgEl("path", { class: "series" + (s.role === "bench" ? " bench" : ""), d: dpath, stroke: tone(RAW[s.color]) }));
  }
  /* labels at the right end, nudged apart so they never collide */
  const ends = S.map(s => ({ s, v: s.growth[n - 1], ty: y(s.growth[n - 1]) })).sort((p, q) => p.ty - q.ty);
  for (let k = 1; k < ends.length; k++) ends[k].ty = Math.max(ends[k].ty, ends[k - 1].ty + 19);
  for (const e of ends) {
    const t = svgEl("text", { class: "end", x: W - pad.r + 10, y: e.ty + 5, fill: tone(RAW[e.s.color]) });
    t.textContent = narrow ? `₹${(e.v / 1e5).toFixed(1)}L` : `${e.s.display}  ₹${(e.v / 1e5).toFixed(1)}L`;
    svg.append(t);
  }
  const cursor = svgEl("g", { id: "cursor", visibility: "hidden" });
  cursor.append(svgEl("line", { class: "cursor", y1: pad.t, y2: H - pad.b }));
  S.forEach(s => cursor.append(svgEl("circle", { r: 4, fill: tone(RAW[s.color]), "data-n": s.name })));
  svg.append(cursor);
  chart.replaceChildren(svg);
  chart.setAttribute("aria-label",
    `Growth of ₹1 lakh from ${month(data.start)}: ` + S.map(s => `${s.display} ${lakh(s.growth[n - 1])}`).join(", "));
  hover(hoverI >= 0 && hoverI < n ? hoverI : -1);
}

function hover(i) {
  hoverI = i;
  const c = chart.querySelector("#cursor");
  if (!c || !geo) return;
  if (i < 0) { c.setAttribute("visibility", "hidden"); hoverRead.textContent = "Point at the chart to read any month"; return; }
  c.setAttribute("visibility", "visible");
  const X = geo.x(i);
  c.querySelector("line").setAttribute("x1", X); c.querySelector("line").setAttribute("x2", X);
  hoverRead.replaceChildren(el("b", { text: month(data.dates[i]) }));
  data.series.forEach(s => {
    const v = s.growth[i], dot = c.querySelector(`circle[data-n="${CSS.escape(s.name)}"]`);
    if (v == null) { dot.setAttribute("visibility", "hidden"); return; }
    dot.setAttribute("visibility", "visible"); dot.setAttribute("cx", X); dot.setAttribute("cy", geo.y(v));
    const sw = el("i"); sw.style.setProperty("--c", s.color);
    hoverRead.append(sw, `${s.display} ${lakh(v)}`);
  });
}

chart.addEventListener("pointermove", e => {
  if (!geo) return;
  const r = chart.getBoundingClientRect(), px = e.clientX - r.left;
  const i = Math.round((px - geo.pad.l) / (geo.W - geo.pad.l - geo.pad.r) * (geo.n - 1));
  hover(Math.max(0, Math.min(geo.n - 1, i)));
});
chart.addEventListener("pointerleave", () => hover(-1));
chart.addEventListener("keydown", e => {
  if (!geo) return;
  const step = { ArrowRight: 1, ArrowLeft: -1, PageUp: 12, PageDown: -12 }[e.key];
  if (e.key === "Escape") return hover(-1);
  if (!step) return;
  e.preventDefault();
  hover(Math.max(0, Math.min(geo.n - 1, (hoverI < 0 ? geo.n - 1 : hoverI) + step)));
});
new ResizeObserver(() => draw()).observe(chart);
onTheme(() => draw());

init().catch(e => { $("finding").textContent = `Prism couldn't load the list of indices: ${e.message}. Reload the page to try again.`; });
