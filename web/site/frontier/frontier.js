import { api, pct, el, month, lakh, still, tone, onTheme } from "/prism.js";

/* each factor index keeps one colour, the same hue it has on the home page */
const HUE = {
  "NIFTY500 MOMENTUM 50": "hsl(272 90% 74%)", "NIFTY500 VALUE 50": "hsl(222 92% 72%)",
  "NIFTY500 EQUAL WEIGHT": "hsl(165 75% 58%)", "NIFTY500 GROWTH 50": "hsl(95 65% 62%)",
  "NIFTY500 QUALITY 50": "hsl(28 95% 66%)", "NIFTY500 LOW VOLATILITY 50": "hsl(355 90% 70%)",
  "NIFTY 500": "#C9CDF2",
};
const SHORT = n => ({ "NIFTY500 MOMENTUM 50": "Momentum", "NIFTY500 VALUE 50": "Value", "NIFTY500 EQUAL WEIGHT": "Equal weight",
  "NIFTY500 GROWTH 50": "Growth", "NIFTY500 QUALITY 50": "Quality", "NIFTY500 LOW VOLATILITY 50": "Low volatility", "NIFTY 500": "Nifty 500" }[n] || n);
const MIX = {
  best: { name: "Best for the risk", color: "#FFD27A" },
  low: { name: "Lowest risk", color: "#EEF0FF" },
  equal: { name: "Equal mix", color: "#9AA3D9" },
  bench: { name: "Nifty 500", color: "#C9CDF2" },
};
/* the night colours above, kept so the light theme can derive its own */
const HUE0 = { ...HUE }, MIX0 = Object.fromEntries(Object.entries(MIX).map(([k, v]) => [k, v.color]));
const retone = () => { for (const k in HUE0) HUE[k] = tone(HUE0[k]); for (const k in MIX0) MIX[k].color = tone(MIX0[k]); };
retone();
const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...kids); return n;
};
const T = (attrs, text) => { const n = S("text", attrs); n.textContent = text; return n; };
const glyph = (k, x, y, s = 1) => {
  const c = MIX[k].color;
  if (k === "best") {
    const p = []; for (let i = 0; i < 10; i++) { const r = (i % 2 ? 4 : 10) * s, a = Math.PI / 5 * i - Math.PI / 2; p.push(`${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`); }
    return S("polygon", { points: p.join(" "), fill: c, stroke: tone("#0B1040"), "stroke-width": 1.5 });
  }
  if (k === "low") return S("circle", { cx: x, cy: y, r: 6.5 * s, fill: tone("#0B1040"), stroke: c, "stroke-width": 2.5 });
  if (k === "equal") return S("rect", { x: x - 5.5 * s, y: y - 5.5 * s, width: 11 * s, height: 11 * s, fill: c, stroke: tone("#0B1040"), "stroke-width": 1.5, transform: `rotate(45 ${x} ${y})` });
  return S("circle", { cx: x, cy: y, r: 6 * s, fill: tone("#0B1040"), stroke: c, "stroke-width": 2, "stroke-dasharray": "3 2" });
};
const glyphIcon = k => { const s = S("svg", { viewBox: "-12 -12 24 24", "aria-hidden": "true" }); s.append(glyph(k, 0, 0, 0.9)); return s; };

let st = { lookback: "5", fwd: "3", end: null }, data = null, track = null, mode = "back", req = 0, nextCursor = -1;
const result = $("result"), slider = $("end");

/* ---------- controls ---------- */
$("lookback").addEventListener("change", e => { st.lookback = e.target.value; track = null; run(true); });
$("fwd").addEventListener("change", e => { st.fwd = e.target.value; track = null; run(true); });
let slideTimer = 0;
slider.addEventListener("input", () => {
  if (!data) return;
  st.end = data.ends[+slider.value];
  $("end-label").textContent = month(st.end);
  clearTimeout(slideTimer); slideTimer = setTimeout(() => run(), 120);
});
$("mode").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  mode = b.dataset.m; e.currentTarget.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
  drawMap();
});
/* play: walk the window forward a quarter at a time */
let playing = false;
$("play").addEventListener("click", async () => {
  playing = !playing; $("play").setAttribute("aria-pressed", playing);
  $("play").setAttribute("aria-label", playing ? "Pause" : "Play through history");
  if (!playing || !data) return;
  if (+slider.value >= data.ends.length - 1) slider.value = 0;
  while (playing && +slider.value < data.ends.length - 1) {
    slider.value = +slider.value + 1; st.end = data.ends[+slider.value];
    await run();
    await new Promise(r => setTimeout(r, still ? 900 : 550));
  }
  playing = false; $("play").setAttribute("aria-pressed", "false");
});

/* ---------- data ---------- */
async function run(resetEnd = false) {
  const me = ++req;
  if (resetEnd) st.end = null;
  const q = new URLSearchParams({ lookback: st.lookback, fwd: st.fwd, ...(st.end ? { end: st.end.slice(0, 7) } : {}) });
  history.replaceState(null, "", `?${q}`);
  result.setAttribute("aria-busy", "true");
  try {
    const d = await api(`/api/frontier?${q}`);
    if (me !== req) return;
    data = d; st.end = d.end;
    slider.max = d.ends.length - 1; slider.value = d.ends.indexOf(d.end);
    $("end-first").textContent = month(d.ends[0]); $("end-last").textContent = month(d.ends[d.ends.length - 1]);
    $("end-label").textContent = month(d.end);
    slider.setAttribute("aria-valuetext", month(d.end));
    render();
    if (!track) loadTrack();
    else drawTrack();
  } catch (e) {
    if (me === req) $("finding").textContent = e.message;
  } finally { if (me === req) result.setAttribute("aria-busy", "false"); }
}
async function loadTrack() {
  try { track = await api(`/api/frontier/track?lookback=${st.lookback}&fwd=${st.fwd}`); drawTrack(); }
  catch (e) { $("track-finding").textContent = e.message; }
}

const mixWords = w => {
  const parts = data.names.map((n, i) => [SHORT(n), w[i]]).filter(([, v]) => v >= 0.005).sort((a, b) => b[1] - a[1]);
  if (parts.length === 1) return `all in ${parts[0][0]}`;
  return parts.map(([n, v]) => `${Math.round(v * 100)}% ${n}`).join(", ");
};

function render() {
  const d = data, b = d.mixes.best, bench = d.points.find(p => p.benchmark);
  const f = $("finding");
  f.replaceChildren(`From ${month(d.start)} to ${month(d.end)}, the best mix for the risk was `,
    el("b", { text: mixWords(b.w) }), `: ${pct(b.ret)} a year at ${pct(b.risk)} risk, against the Nifty 500's ${pct(bench.ret)} at ${pct(bench.risk)}. `);
  if (d.next) {
    const n = d.next.series, yrs = d.next.dates.length / 12;
    const span = d.fwdFull ? `the next ${st.fwd === "1" ? "year" : `${st.fwd} years`}` : `the ${yrs.toFixed(1)} years of data since`;
    f.append(`Over ${span} it made `, el("b", { text: `${pct(n.best.cagr)} a year` }),
      `; the Nifty 500 made ${pct(n.bench.cagr)}${n.best.cagr >= n.bench.cagr ? ", so it kept working." : ", so it didn't."}`);
  } else f.append("This window ends too recently to test it yet. Drag the slider back to see what happened next.");
  $("period-note").textContent = `${d.lookback}-year look-back. Cash earned ${pct(d.rf)} a year over the window.`;
  $("mode").querySelector('[data-m="next"]').disabled = !d.next;
  if (!d.next && mode === "next") { mode = "back"; $("mode").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x.dataset.m === "back")); }
  drawMap(); drawMixes(); drawNext();
}

/* ---------- the map: risk against return ---------- */
function drawMap() {
  const d = data, box = $("map"), W = box.clientWidth, H = box.clientHeight, narrow = W < 560;
  const pad = { l: narrow ? 40 : 52, r: narrow ? 70 : 130, t: 14, b: 40 };
  const next = mode === "next" && d.next;
  /* each view fits its own points; "next" also keeps the promised frontier in view */
  const allPts = next ? [...d.frontier, ...d.next.points.map(p => [p.risk, p.ret]), ...Object.values(d.next.landed),
    ...["best", "low", "equal"].map(k => [d.mixes[k].risk, d.mixes[k].ret])]
    : [...d.cloud, ...d.frontier, ...d.points.map(p => [p.risk, p.ret])];
  const xs = allPts.map(p => p[0]), ys = allPts.map(p => p[1]);
  const x0 = Math.floor(Math.min(...xs) - 1), x1 = Math.ceil(Math.max(...xs) + 1);
  const y0 = Math.floor(Math.min(...ys) - 2), y1 = Math.ceil(Math.max(...ys) + 2);
  const x = v => pad.l + (v - x0) / (x1 - x0) * (W - pad.l - pad.r), y = v => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, height: H, "aria-hidden": "true" });
  const fx = d.frontier.map(p => p[0]);
  svg.append(S("defs", {}, S("linearGradient", { id: "fg", gradientUnits: "userSpaceOnUse", x1: x(Math.min(...fx)), x2: x(Math.max(...fx)), y1: 0, y2: 0 },
    ...["hsl(272 90% 74%)", "hsl(222 92% 72%)", "hsl(165 75% 58%)", "hsl(50 95% 68%)", "hsl(28 95% 66%)", "hsl(355 90% 70%)"].map((c, i) => S("stop", { offset: i / 5, "stop-color": tone(c) })))));
  const ys_ = (y1 - y0) > 30 ? 10 : 5, xs_ = (x1 - x0) > 20 ? 5 : 2;
  for (let v = Math.ceil(y0 / ys_) * ys_; v <= y1; v += ys_) svg.append(S("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), "stroke-opacity": v === 0 ? 1 : .6 }),
    T({ x: pad.l - 8, y: y(v) + 4, "text-anchor": "end" }, `${v}%`.replace("-", "−")));
  for (let v = Math.ceil(x0 / xs_) * xs_; v <= x1; v += xs_) svg.append(T({ x: x(v), y: H - pad.b + 18, "text-anchor": "middle" }, `${v}%`));
  svg.append(T({ class: "axis-title", x: pad.l, y: pad.t - 2 + 0 }, ""),
    T({ class: "axis-title", x: W - pad.r, y: H - 4, "text-anchor": "end" }, "Risk a year"),
    T({ class: "axis-title", x: pad.l + 6, y: pad.t + 12 }, "Return a year"));

  if (!next) {
    svg.append(S("g", {}, ...d.cloud.map(p => S("circle", { class: "cloud", cx: x(p[0]).toFixed(1), cy: y(p[1]).toFixed(1), r: 1.3, "fill-opacity": .3 }))));
    svg.append(S("polyline", { class: "front", stroke: "url(#fg)", points: d.frontier.map(p => `${x(p[0])},${y(p[1])}`).join(" ") }));
  } else {
    svg.append(S("polyline", { class: "front ghost", stroke: "url(#fg)", points: d.frontier.map(p => `${x(p[0])},${y(p[1])}`).join(" ") }));
  }
  /* indices, labelled where they don't collide */
  const placed = [];
  const label = (px, py, text, cls, fill) => {
    const w = text.length * 6.6 + 4;
    for (const [dx, dy, a] of [[10, 4, "start"], [-10, 4, "end"], [10, -10, "start"], [10, 17, "start"], [-10, -10, "end"], [-10, 17, "end"], [0, -13, "middle"], [0, 22, "middle"], [16, 4, "start"], [-16, 4, "end"]]) {
      const bx = a === "start" ? px + dx : a === "middle" ? px - w / 2 : px + dx - w, b = { x0: bx, x1: bx + w, y0: py + dy - 11, y1: py + dy + 3 };
      if (b.x1 > W - 2 || b.x0 < pad.l) continue;
      if (placed.some(p => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0)) continue;
      placed.push(b); svg.append(T({ class: cls, x: px + dx, y: py + dy, "text-anchor": a, fill }, text)); return;
    }
  };
  const pts = next ? d.next.points.map(p => ({ ...p, benchmark: p.name === "NIFTY 500" })) : d.points;
  const mixAt = k => next ? d.next.landed[k] : (k === "bench" ? [pts.find(p => p.benchmark).risk, pts.find(p => p.benchmark).ret] : [d.mixes[k].risk, d.mixes[k].ret]);
  /* in "next", a dashed path from where each mix was expected to where it landed */
  if (next) for (const k of ["best", "low", "equal"]) {
    const [r0, v0] = [d.mixes[k].risk, d.mixes[k].ret], [r1, v1] = d.next.landed[k];
    const was = glyph(k, x(r0), y(v0), 0.6); was.setAttribute("opacity", .35);
    svg.append(S("line", { class: "travel", x1: x(r0), y1: y(v0), x2: x(r1), y2: y(v1), stroke: MIX[k].color, "stroke-opacity": .6 }), was);
  }
  for (const k of ["best", "low", "equal"]) { const [r, v] = mixAt(k); placed.push({ x0: x(r) - 11, x1: x(r) + 11, y0: y(v) - 11, y1: y(v) + 11 }); }
  for (const p of pts) {
    const c = HUE[p.name] || tone("#C9CDF2");
    svg.append(p.benchmark ? S("circle", { cx: x(p.risk), cy: y(p.ret), r: 5.5, fill: tone("#0B1040"), stroke: c, "stroke-width": 2, "stroke-dasharray": "3 2" })
      : S("circle", { cx: x(p.risk), cy: y(p.ret), r: 5, fill: c }));
    placed.push({ x0: x(p.risk) - 6, x1: x(p.risk) + 6, y0: y(p.ret) - 6, y1: y(p.ret) + 6 });
  }
  for (const k of ["equal", "low", "best"]) { const [r, v] = mixAt(k); svg.append(glyph(k, x(r), y(v))); }
  /* labels: the mixes first, then the indices; a point-sized box is no reason to skip */
  const own = placed.splice(0);
  const others = (px, py) => own.filter(b => !(px > b.x0 && px < b.x1 && py > b.y0 && py < b.y1));
  for (const k of ["best", "low", "equal"]) { const [r, v] = mixAt(k); placed.push(...others(x(r), y(v))); label(x(r), y(v), MIX[k].name, "mixlab"); placed.splice(0, placed.length, ...placed.filter(b => !own.includes(b))); }
  placed.push(...own);
  for (const p of pts) label(x(p.risk), y(p.ret), SHORT(p.name), "idx", HUE[p.name]);
  box.replaceChildren(svg);
  box.setAttribute("aria-label", next ? "Where each index and mix actually landed in the following years." : "Risk and return of every possible mix over the look-back.");
  $("map-note").textContent = next
    ? `${month(d.next.start)} to ${month(d.next.end)}: where each index and each mix actually landed. The faint curve is the frontier the look-back promised.`
    : "The faint dust is 500 random mixes. The bright curve is the frontier: the most return you could get for each level of risk.";
}

/* ---------- the mixes ---------- */
function drawMixes() {
  const d = data;
  $("legend").replaceChildren(...d.names.flatMap(n => { const s = el("span", { class: "sw" }); s.style.setProperty("--c", HUE[n]); return [s, SHORT(n)]; }));
  const rows = ["best", "low", "equal"].map(k => {
    const m = d.mixes[k], nx = d.next?.series[k];
    const bar = el("div", { class: "wbar", role: "img", "aria-label": mixWords(m.w) },
      ...m.w.map((w, i) => { const s = el("i", { title: `${SHORT(d.names[i])} ${Math.round(w * 100)}%` }); s.style.width = `${w * 100}%`; s.style.setProperty("--c", HUE[d.names[i]]); return s; }));
    return el("div", { class: "mix" },
      el("div", { class: "mix-name" }, glyphIcon(k), MIX[k].name), bar,
      el("div", { class: "mix-nums" },
        el("span", {}, el("b", { text: pct(m.ret) }), el("small", { text: "return, look-back" })),
        el("span", {}, el("b", { text: pct(m.risk) }), el("small", { text: "risk" })),
        el("span", {}, el("b", { text: nx ? pct(nx.cagr) : "–" }), el("small", { text: "a year, after" }))),
      el("div", { class: "mix-w" }, ...d.names.map((n, i) => m.w[i] >= 0.005 ? el("span", {}, `${SHORT(n)} `, el("b", { text: `${Math.round(m.w[i] * 100)}%` })) : "").filter(Boolean)));
  });
  $("mixes").replaceChildren(...rows);
}

/* ---------- what ₹1 lakh did next ---------- */
function drawNext() {
  const d = data, box = $("next");
  if (!d.next) { $("next-fig").hidden = true; return; }
  $("next-fig").hidden = false;
  $("next-cap").textContent = `What ₹1 lakh did from ${month(d.next.start)}`;
  const W = box.clientWidth, H = box.clientHeight, narrow = W < 560, pad = { l: narrow ? 46 : 60, r: narrow ? 70 : 150, t: 10, b: 26 };
  const keys = ["best", "low", "equal", "bench"], n = d.next.dates.length;
  const vals = keys.flatMap(k => d.next.series[k].growth);
  const lo = Math.min(...vals, 1e5) * 0.96, hi = Math.max(...vals) * 1.03;
  const x = i => pad.l + i / Math.max(1, n - 1) * (W - pad.l - pad.r), y = v => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, height: H, "aria-hidden": "true" });
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 5].map(s => s * 1e5).find(s => (hi - lo) / s <= 5);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) svg.append(S("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }),
    T({ x: pad.l - 8, y: y(v) + 4, "text-anchor": "end" }, lakh(v).replace(" lakh", "L")));
  svg.append(T({ x: pad.l, y: H - 4 }, month(d.next.dates[0])), T({ x: W - pad.r, y: H - 4, "text-anchor": "end" }, month(d.next.dates[n - 1])));
  const ends = [];
  for (const k of keys) {
    const g = d.next.series[k].growth;
    svg.append(S("polyline", { class: "series" + (k === "bench" ? " bench" : ""), stroke: MIX[k].color, points: g.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ") }));
    ends.push({ k, y: y(g[n - 1]), v: g[n - 1] });
  }
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16);
  for (const e of ends) svg.append(T({ class: "end", x: W - pad.r + 8, y: e.y + 4, fill: MIX[e.k].color }, narrow ? lakh(e.v).replace(" lakh", "L") : `${MIX[e.k].name} ${lakh(e.v).replace(" lakh", "L")}`));
  if (nextCursor >= 0 && nextCursor < n) {
    svg.append(S("line", { class: "cursor", x1: x(nextCursor), x2: x(nextCursor), y1: pad.t, y2: H - pad.b }));
    for (const k of keys) svg.append(S("circle", { cx: x(nextCursor), cy: y(d.next.series[k].growth[nextCursor]), r: 4, fill: MIX[k].color, stroke: tone("#0B1040"), "stroke-width": 2 }));
  }
  box.replaceChildren(svg);
  drawNext.geo = { pad, n };
  const r = $("next-read");
  if (nextCursor < 0) r.textContent = "Point at the chart to read any month.";
  else r.replaceChildren(el("b", { text: month(d.next.dates[nextCursor]) }),
    ...keys.flatMap(k => { const s = el("span", { class: "sw" }); s.style.setProperty("--c", MIX[k].color); return [s, `${MIX[k].name} ${lakh(d.next.series[k].growth[nextCursor])}`]; }));
}
$("next").addEventListener("pointermove", e => {
  if (!data?.next || !drawNext.geo) return;
  const r = $("next").getBoundingClientRect(), { pad, n } = drawNext.geo;
  const i = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left - pad.l) / (r.width - pad.l - pad.r))) * (n - 1));
  if (i !== nextCursor) { nextCursor = i; drawNext(); }
});
$("next").addEventListener("pointerleave", () => { nextCursor = -1; drawNext(); });
$("next").addEventListener("keydown", e => {
  if (!data?.next) return;
  const n = data.next.dates.length, to = { ArrowRight: nextCursor + 1, ArrowLeft: nextCursor < 0 ? n - 1 : nextCursor - 1, Escape: -1 }[e.key];
  if (to === undefined) return; e.preventDefault(); nextCursor = e.key === "Escape" ? -1 : Math.max(0, Math.min(n - 1, to)); drawNext();
});

/* ---------- the track record ---------- */
let trackHover = -1;
function drawTrack() {
  if (!track || !data) return;
  const t = track.tests, box = $("track");
  if (!t.length) { $("track-finding").textContent = "Not enough history to test this look-back yet."; box.replaceChildren(); return; }
  const wins = t.filter(r => r.best > r.bench).length;
  $("track-finding").textContent = `Tested on every quarter since ${month(t[0].end)}, the best mix beat the Nifty 500 over the next ${st.fwd === "1" ? "year" : `${st.fwd} years`} in ${wins} of ${t.length} windows (${Math.round(wins / t.length * 100)}%).`;
  const W = box.clientWidth, H = box.clientHeight, pad = { l: 46, r: 8, t: 8, b: 24 };
  const ends = data.ends, n = ends.length;
  const diffs = t.map(r => r.best - r.bench), m = Math.max(5, ...diffs.map(Math.abs));
  const bw = (W - pad.l - pad.r) / n;
  const x = i => pad.l + i * bw, y = v => pad.t + (1 - (v + m) / (2 * m)) * (H - pad.t - pad.b);
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, height: H, "aria-hidden": "true" });
  const tick = m > 20 ? 10 : 5;
  for (let v = -Math.floor(m / tick) * tick; v <= m; v += tick) svg.append(S("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), "stroke-opacity": v ? .5 : 1 }),
    T({ x: pad.l - 8, y: y(v) + 4, "text-anchor": "end" }, `${v > 0 ? "+" : ""}${v}`.replace("-", "−")));
  t.forEach(r => {
    const i = ends.indexOf(r.end); if (i < 0) return;
    const v = r.best - r.bench;
    svg.append(S("rect", { class: v >= 0 ? "bar-up" : "bar-down", x: x(i) + bw * 0.15, width: Math.max(1, bw * 0.7), y: Math.min(y(0), y(v)), height: Math.abs(y(v) - y(0)), opacity: i === trackHover ? 1 : .75 }));
  });
  const cur = ends.indexOf(data.end);
  svg.append(S("rect", { class: "bar-now", x: x(cur), y: pad.t, width: Math.max(2, bw), height: H - pad.t - pad.b }));
  const yrs = [...new Set(ends.map(e => e.slice(0, 4)))];
  const every = Math.max(1, Math.ceil(yrs.length / (W / 60)));
  yrs.forEach((yr, k) => { if (k % every) return; const i = ends.findIndex(e => e.startsWith(yr)); svg.append(T({ x: x(i), y: H - 6 }, yr)); });
  box.replaceChildren(svg);
  drawTrack.geo = { pad, bw, n };
  const r = $("track-read"), hv = trackHover >= 0 ? t.find(z => z.end === ends[trackHover]) : null;
  if (hv) r.replaceChildren(el("b", { text: `Window to ${month(hv.end)}: ` }), `best mix ${pct(hv.best)} a year after, Nifty 500 ${pct(hv.bench)}.`);
  else r.textContent = "Percentage points a year, best mix minus Nifty 500.";
}
const tr = $("track");
const trackIdx = e => { const r = tr.getBoundingClientRect(), { pad, bw, n } = drawTrack.geo || {}; if (!bw) return -1;
  return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - pad.l) / (bw * r.width / tr.clientWidth)))); };
tr.addEventListener("pointermove", e => { const i = trackIdx(e); if (i !== trackHover) { trackHover = i; drawTrack(); } });
tr.addEventListener("pointerleave", () => { trackHover = -1; drawTrack(); });
tr.addEventListener("click", e => { const i = trackIdx(e); if (i >= 0) { st.end = data.ends[i]; run(); window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" }); } });

let lastW = 0;
new ResizeObserver(() => { const w = result.clientWidth; if (data && w !== lastW) { lastW = w; drawMap(); drawNext(); drawTrack(); } }).observe(result);
onTheme(() => { retone(); if (data) { drawMap(); drawMixes(); drawNext(); drawTrack(); } });

/* ---------- start ---------- */
const q = new URLSearchParams(location.search);
if (["3", "5", "7", "10"].includes(q.get("lookback"))) st.lookback = q.get("lookback");
if (["1", "3", "5"].includes(q.get("fwd"))) st.fwd = q.get("fwd");
if (/^\d{4}-\d{2}$/.test(q.get("end") || "")) st.end = q.get("end");
$("lookback").value = st.lookback; $("fwd").value = st.fwd;
run();
api("/api/indices").then(d => { $("asof").textContent = `Index data to ${month(d.asOf)}, from NSE.`; }).catch(() => {});
