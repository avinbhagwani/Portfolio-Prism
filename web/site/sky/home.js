import { api, pct, el, month } from "/prism.js";

/* Tools not yet rebuilt open in the current (Streamlit) Prism.
   TODO before deploying: set this to the live Cloud Run URL of the
   portfolio-prism service. */
const CLASSIC = "http://localhost:8501";

const ASKS = [
  { q: "Which factor index has actually paid off?", tool: "Compare indices",
    what: "Two Nifty factor indices against the market: return, risk and the worst fall.", href: "/compare/" },
  { q: "What really drives a fund's returns?", tool: "Factor analysis",
    what: "Split any mutual fund into market, size, value, quality and momentum, and see the manager's alpha.",
    href: `${CLASSIC}/factor-analysis`, classic: true },
  { q: "How far did it fall, and how long to recover?", tool: "Drawdowns",
    what: "Every fall from a previous high for up to ten indices or funds.",
    href: `${CLASSIC}/drawdown-analysis`, classic: true },
  { q: "Which mix gave the most return for the risk?", tool: "Efficient frontier",
    what: "The best blend of factor indices over any stretch of history, and whether it lasted.",
    href: `${CLASSIC}/efficient-frontier`, classic: true },
  { q: "Can you pick next year's winning factor?", tool: "Try to time",
    what: "A game. Back one index a year from 2007 and race a rival who picks at random.",
    href: `${CLASSIC}/try-to-time`, classic: true },
  { q: "Could you sit through a real crash?", tool: "Can you handle it?",
    what: "A game. Invest at the worst possible moment and live through what came next, month by month.",
    href: `${CLASSIC}/can-you-handle-it`, classic: true },
];
document.getElementById("asks").append(...ASKS.map(a => el("li", {},
  el("a", { class: "ask", href: a.href },
    el("span", { class: "ask-q", text: a.q }),
    el("span", { class: "ask-what" }, el("b", { text: a.tool }), a.what,
      ...(a.classic ? [el("span", { class: "where", text: "Opens in the current version of Prism" })] : []))))));
api("/api/indices").then(d => {
  document.getElementById("asof").textContent = `Index data to ${month(d.asOf)}, from NSE.`;
}).catch(() => {});

/* ======================================================================
   The observatory
   ====================================================================== */

/* The six factors, in "wavelength" order: each has a fixed place and
   colour on the spectrum, as an element has its own spectral line. */
const FACTORS = [
  { k: "WML", name: "Momentum", hue: "hsl(272 90% 72%)", pos: "recent winners (momentum)", neg: "recent winners (momentum)" },
  { k: "HML", name: "Value", hue: "hsl(222 92% 70%)", pos: "cheap, value stocks", neg: "cheap, value stocks" },
  { k: "SMB", name: "Small size", short: "Size", hue: "hsl(165 75% 56%)", pos: "smaller companies", neg: "smaller companies" },
  { k: "MKT_RF", name: "Market", hue: "hsl(50 95% 68%)" },
  { k: "RMW", name: "Profitability", short: "Profit", hue: "hsl(28 95% 64%)", pos: "highly profitable companies", neg: "highly profitable companies" },
  { k: "CMA", name: "Careful investing", short: "Careful", hue: "hsl(355 90% 67%)", pos: "companies that invest conservatively", neg: "companies that invest conservatively" },
];
/* a constellation shines in the colour of the factor it is built on */
const FAMILY_HUE = {
  "Momentum": "hsl(272 90% 76%)", "Value": "hsl(222 92% 74%)", "Equal weight": "hsl(165 75% 62%)",
  "Market size": "hsl(50 90% 74%)", "Quality": "hsl(28 95% 68%)", "Low volatility": "hsl(355 90% 72%)",
  "Alpha": "hsl(305 70% 76%)",
};
const LONE = "#C9CDF2";

const stage = document.getElementById("stage"), pick = document.getElementById("pick");
const readingText = document.getElementById("reading-text"), compareLink = document.getElementById("compare-link");
const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...kids); return n;
};
const T = (attrs, text) => { const n = S("text", attrs); n.textContent = text; return n; };

let sky = null, chosen = null, hovered = null, L = null;
const makeups = new Map();

/* ---------- geometry ---------- */
function layout() {
  const W = stage.clientWidth, narrow = W < 640;
  const skyH = narrow ? Math.round(W * 1.08) : Math.round(Math.min(540, Math.max(380, W * 0.42)));
  const pad = { l: narrow ? 34 : 46, r: 14, t: 30, b: 40 };
  const instTop = skyH + (narrow ? 40 : 48);
  const ps = narrow ? 70 : 108;                                  /* prism side */
  const px = narrow ? 46 : 112, py = instTop + ps * 0.55;
  const bx0 = narrow ? 104 : 250, bx1 = W - 4, by = instTop + (narrow ? 2 : 6), bh = narrow ? 74 : 100;
  const H = by + bh + (narrow ? 64 : 52);
  const st = sky.stars;
  const vMin = Math.floor(Math.min(...st.map(s => s.vol)) - 1), vMax = Math.ceil(Math.max(...st.map(s => s.vol)) + 1);
  const cMin = Math.floor(Math.min(...st.map(s => s.cagr)) - 1.5), cMax = Math.ceil(Math.max(...st.map(s => s.cagr)) + 1.5);
  const x = v => pad.l + (v - vMin) / (vMax - vMin) * (W - pad.l - pad.r);
  const y = c => pad.t + (1 - (c - cMin) / (cMax - cMin)) * (skyH - pad.t - pad.b);
  return { W, H, narrow, skyH, pad, x, y, vMin, vMax, cMin, cMax, ps, px, py, bx0, bx1, by, bh };
}

/* minimum spanning tree: the constellation lines of one family */
function mst(pts) {
  if (pts.length < 2) return [];
  const inT = [pts[0]], out = pts.slice(1), edges = [];
  while (out.length) {
    let best = null;
    for (const a of inT) for (const b of out) {
      const d = Math.hypot(a.sx - b.sx, a.sy - b.sy);
      if (!best || d < best.d) best = { a, b, d };
    }
    edges.push(best); inT.push(best.b); out.splice(out.indexOf(best.b), 1);
  }
  return edges;
}

const niceStep = (span, px, min) => [1, 2, 5, 10, 20].find(s => s * px / span >= min) || 20;

/* ---------- draw ---------- */
function draw() {
  if (!sky) return;
  L = layout();
  const { W, H, skyH, pad, x, y } = L;
  const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, height: H, "aria-hidden": "true" });
  svg.append(S("defs", {},
    S("filter", { id: "blur", x: "-200%", y: "-200%", width: "500%", height: "500%" }, S("feGaussianBlur", { stdDeviation: 3.2 })),
    S("filter", { id: "blur-line", x: "-300%", y: "-20%", width: "700%", height: "140%" }, S("feGaussianBlur", { stdDeviation: 4 })),
    S("linearGradient", { id: "glass", x1: 0, y1: 0, x2: 1, y2: 1 },
      S("stop", { offset: 0, "stop-color": "#C9CDF2", "stop-opacity": .16 }), S("stop", { offset: 1, "stop-color": "#7FB2FF", "stop-opacity": .04 })),
    S("linearGradient", { id: "continuum", x1: 0, x2: 1, y1: 0, y2: 0 },
      ...FACTORS.map((f, i) => S("stop", { offset: (i + 0.5) / FACTORS.length, "stop-color": f.hue })))));

  /* grid: return (horizontal) and risk (vertical) */
  const g = S("g");
  const yStep = niceStep(L.cMax - L.cMin, skyH - pad.t - pad.b, 44), xStep = niceStep(L.vMax - L.vMin, W - pad.l - pad.r, 56);
  for (let c = Math.ceil(L.cMin / yStep) * yStep; c <= L.cMax; c += yStep) {
    g.append(S("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(c), y2: y(c) }),
      T({ class: "axis", x: pad.l - 8, y: y(c) + 4, "text-anchor": "end" }, `${c}%`.replace("-", "−")));
  }
  for (let v = Math.ceil(L.vMin / xStep) * xStep; v <= L.vMax; v += xStep) {
    g.append(S("line", { class: "grid", x1: x(v), x2: x(v), y1: pad.t, y2: skyH - pad.b }),
      T({ class: "axis", x: x(v), y: skyH - pad.b + 17, "text-anchor": "middle" }, `${v}%`));
  }
  g.append(T({ class: "axis-title", x: pad.l, y: 14 }, `Return a year, over the last ${sky.years === 1 ? "year" : sky.years + " years"}`),
    T({ class: "axis-title", x: W - pad.r, y: skyH - 4, "text-anchor": "end" }, "Risk: how much it swings (volatility)"));
  svg.append(g);

  /* constellations */
  for (const s of sky.stars) { s.sx = x(s.vol); s.sy = y(s.cagr); }
  const fams = [...new Set(sky.stars.map(s => s.family).filter(Boolean))];
  const cg = S("g"), placed = [];
  const fs = L.narrow ? 14 : 17;
  /* keep clear of the benchmark's own label, which is always shown */
  const ref = sky.stars.find(s => s.benchmark);
  if (ref) {
    const w = ref.display.length * 7.2, right = ref.sx < W - 190;
    placed.push({ x0: right ? ref.sx + 8 : ref.sx - 12 - w, x1: right ? ref.sx + 12 + w : ref.sx - 8,
      y0: ref.sy - 12, y1: ref.sy + 10 });
  }
  const hits = (b) => placed.some(p => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0) ||
    sky.stars.some(s => s.sx > b.x0 - 4 && s.sx < b.x1 + 4 && s.sy > b.y0 - 4 && s.sy < b.y1 + 4);
  for (const f of fams) {
    const pts = sky.stars.filter(s => s.family === f);
    for (const e of mst(pts)) cg.append(S("line", { class: "const-line", x1: e.a.sx, y1: e.a.sy, x2: e.b.sx, y2: e.b.sy }));
    if (pts.length < 2) continue;
    /* the name goes beside one of its own stars, wherever it collides with
       nothing: the other names and every star */
    const w = f.length * fs * 0.48, h = fs;
    let best = null;
    for (const s of [...pts].sort((a, b) => a.sy - b.sy)) {
      for (const [dx, dy, anchor] of [[0, -14, "middle"], [0, 22, "middle"], [10, 5, "start"], [-10, 5, "end"]]) {
        const x0 = anchor === "middle" ? s.sx - w / 2 : anchor === "start" ? s.sx + dx : s.sx + dx - w;
        const b = { x0, x1: x0 + w, y0: s.sy + dy - h * 0.8, y1: s.sy + dy + h * 0.2 };
        if (b.x0 < pad.l || b.x1 > W - pad.r || b.y0 < pad.t - 6 || b.y1 > skyH - pad.b) continue;
        if (!hits(b)) { best = { b, x: s.sx + dx, y: s.sy + dy, anchor }; break; }
      }
      if (best) break;
    }
    if (!best) continue;                      /* no clean spot: the hue still tells the family */
    placed.push(best.b);
    cg.append(T({ class: "const-name", x: best.x, y: best.y, "text-anchor": best.anchor, fill: FAMILY_HUE[f] }, f));
  }
  svg.append(cg);

  /* stars */
  const sg = S("g");
  for (const s of sky.stars) {
    const c = s.family ? FAMILY_HUE[s.family] : LONE, r = s.benchmark ? 5.6 : 3.6;
    const node = S("g", { class: "star", "data-n": s.name },
      S("circle", { class: "glow", cx: s.sx, cy: s.sy, r: r * 2.4, fill: c, filter: "url(#blur)" }),
      S("circle", { class: "core", cx: s.sx, cy: s.sy, r, fill: s.benchmark ? "#FFFFFF" : c }),
      S("circle", { class: "hit", cx: s.sx, cy: s.sy, r: 13 }));
    node.addEventListener("click", () => choose(s));
    sg.append(node);
  }
  svg.append(sg);
  svg.append(S("g", { id: "marks" }), S("g", { id: "inst" }));
  stage.replaceChildren(svg);
  marks(); instrument(false);
}

/* labels for the benchmark, the chosen star and the one under the pointer */
function marks() {
  const m = stage.querySelector("#marks"); if (!m) return;
  m.replaceChildren();
  const tag = (s, cls = "") => {
    const right = s.sx < L.W - 190;
    m.append(T({ class: "tag " + cls, x: s.sx + (right ? 12 : -12), y: s.sy + 4.5, "text-anchor": right ? "start" : "end" }, s.display));
  };
  const ref = sky.stars.find(s => s.benchmark);
  if (ref && ref !== chosen && ref !== hovered) tag(ref, "ref");
  if (chosen) { m.append(S("circle", { class: "ring", cx: chosen.sx, cy: chosen.sy, r: 10 })); tag(chosen); }
  if (hovered && hovered !== chosen) tag(hovered);
}

/* the beam, the prism and the spectrum of the chosen star */
function instrument(animate) {
  const ig = stage.querySelector("#inst"); if (!ig || !chosen) return;
  const { ps, px, py, bx0, bx1, by, bh, narrow } = L;
  const mk = makeups.get(chosen.name);
  ig.replaceChildren();
  const apex = [px, py - ps * 0.58], bl = [px - ps / 2, py + ps * 0.42], br = [px + ps / 2, py + ps * 0.42];
  const enter = [(apex[0] + bl[0]) / 2, (apex[1] + bl[1]) / 2];
  const exitAt = t => [apex[0] + (br[0] - apex[0]) * t, apex[1] + (br[1] - apex[1]) * t];
  const inside = exitAt(0.5);

  /* starlight down to the prism, bent once inside it */
  ig.append(S("line", { class: "beam", "stroke-opacity": .35, x1: chosen.sx, y1: chosen.sy, x2: enter[0], y2: enter[1] }),
    S("line", { class: "beam", x1: enter[0], y1: enter[1], x2: inside[0], y2: inside[1], "stroke-opacity": .5 }));

  /* the photographic plate: a faint continuum, then each factor's line */
  ig.append(S("rect", { class: "plate", x: bx0, y: by, width: bx1 - bx0, height: bh }),
    S("rect", { x: bx0, y: by, width: bx1 - bx0, height: bh, fill: "url(#continuum)", opacity: .2 }));
  const fx = i => bx0 + (i + 0.5) / FACTORS.length * (bx1 - bx0);
  FACTORS.forEach((f, i) => {
    const v = mk?.factors[f.k], b = v?.beta ?? 0, sig = v ? v.p < 0.05 : false;
    const mag = Math.min(Math.abs(b), 1.2), w = 2 + mag * 10, X = fx(i);
    /* rays: brighter for a stronger exposure */
    const from = exitAt(0.3 + 0.4 * i / (FACTORS.length - 1));
    const ray = S("path", { class: "ray" + (animate ? " draw" : ""), d: `M${from[0]},${from[1]} L${X},${by}`,
      stroke: f.hue, "stroke-opacity": mk ? (sig ? 0.14 + 0.62 * Math.min(mag, 1) : 0.1) : 0.06,
      "stroke-width": 1 + Math.min(mag, 1) * 1.5 });
    ig.append(ray);
    if (mk) {
      if (b >= 0) {   /* emission: the investment carries this factor */
        ig.append(S("rect", { x: X - w, y: by, width: w * 2, height: bh, fill: f.hue, opacity: sig ? .55 : .18, filter: "url(#blur-line)" }),
          S("rect", { x: X - w / 2, y: by, width: w, height: bh, fill: f.hue, opacity: sig ? .4 + .6 * Math.min(mag, 1) : .25 }));
      } else {        /* absorption: it leans the other way, a dark line */
        ig.append(S("rect", { x: X - w / 2, y: by, width: w, height: bh, fill: "#04062A", opacity: sig ? .95 : .45 }));
      }
    }
    const top = narrow && i % 2 ? 30 : 16;
    /* the outermost names align to the plate's edge so they never run off */
    const last = i === FACTORS.length - 1;
    ig.append(T({ class: "factor-name", x: last && narrow ? bx1 : X, y: by + bh + top,
      "text-anchor": last && narrow ? "end" : "middle" }, (bx1 - bx0) / FACTORS.length < 125 ? f.short || f.name : f.name));
    if (!narrow) ig.append(T({ class: "factor-val", x: X, y: by + bh + 32, "text-anchor": "middle",
      fill: sig ? "var(--star)" : "var(--dim)" }, v ? `${b >= 0 ? "+" : "−"}${Math.abs(b).toFixed(2)}` : ""));
  });
  ig.append(S("polygon", { class: "glass", points: [apex, br, bl].map(p => p.join(",")).join(" ") }));
  if (animate) ig.querySelectorAll(".draw").forEach(p => p.style.setProperty("--len", p.getTotalLength() + 1));
}

/* ---------- the reading, in words ---------- */
function describe() {
  const s = chosen, mk = makeups.get(s.name);
  readingText.replaceChildren();
  const head = `${pct(s.cagr)} a year with ${pct(s.vol)} volatility over the last ${sky.years === 1 ? "year" : sky.years + " years"}. `;
  if (!mk) { readingText.append(head, "Splitting its light…"); return; }
  const mkt = mk.factors.MKT_RF.beta;
  const style = FACTORS.filter(f => f.k !== "MKT_RF")
    .map(f => ({ f, ...mk.factors[f.k] })).filter(x => x.p < 0.05 && Math.abs(x.beta) >= 0.05)
    .sort((a, b) => Math.abs(b.beta) - Math.abs(a.beta));
  const toward = style.filter(x => x.beta > 0).slice(0, 2).map(x => x.f.pos);
  const away = style.filter(x => x.beta < 0).slice(0, 2).map(x => x.f.neg);
  const join = a => a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0];
  let tilt = "Beyond the market, no factor stands out: its light is close to the market's own.";
  if (toward.length && away.length) tilt = `Beyond the market, it leans toward ${join(toward)} and away from ${join(away)}.`;
  else if (toward.length) tilt = `Beyond the market, it leans toward ${join(toward)}.`;
  else if (away.length) tilt = `Beyond the market, it leans away from ${join(away)}.`;
  readingText.append(head,
    el("b", { text: `It moves about ${Math.round(mkt * 100)}% as much as the market. ` }), tilt,
    ` Since ${new Date(mk.start).getFullYear()}, these six factors explain ${mk.r2}% of its monthly returns. ` +
    "Bright lines are exposures it carries, dark lines are ones it leans against, and faint lines could be noise.");
}

async function choose(s, animate = true) {
  chosen = s;
  pick.value = s.name;
  compareLink.href = `/compare/?${new URLSearchParams({ a: s.name, b: s.benchmark ? "NIFTY 50" : "NIFTY 500", bench: "NIFTY 500", period: "5" })}`;
  marks(); instrument(false); describe();
  if (!makeups.has(s.name)) {
    try { makeups.set(s.name, await api(`/api/makeup?name=${encodeURIComponent(s.name)}`)); }
    catch (e) { if (chosen === s) readingText.textContent = `This index's factors couldn't be measured: ${e.message}.`; return; }
  }
  if (chosen !== s) return;                  /* another star was chosen meanwhile */
  instrument(animate); describe();
}

/* ---------- pointer and keyboard ---------- */
function nearest(px, py, maxD = 26) {
  let best = null, bd = maxD;
  for (const s of sky.stars) { const d = Math.hypot(s.sx - px, s.sy - py); if (d < bd) { bd = d; best = s; } }
  return best;
}
stage.addEventListener("pointermove", e => {
  if (!sky || !L) return;
  const r = stage.getBoundingClientRect(), k = L.W / r.width;
  const h = nearest((e.clientX - r.left) * k, (e.clientY - r.top) * k);
  if (h !== hovered) { hovered = h; stage.style.cursor = h ? "pointer" : ""; marks(); }
});
stage.addEventListener("pointerleave", () => { hovered = null; marks(); });
stage.addEventListener("click", e => {
  if (!sky || !L || e.target.closest(".star")) return;
  const r = stage.getBoundingClientRect(), k = L.W / r.width;
  const h = nearest((e.clientX - r.left) * k, (e.clientY - r.top) * k);
  if (h) choose(h);
});
/* arrow keys move to the nearest star in that direction */
stage.addEventListener("keydown", e => {
  const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!dir || !chosen) return;
  e.preventDefault();
  let best = null, bs = Infinity;
  for (const s of sky.stars) {
    if (s === chosen) continue;
    const dx = s.sx - chosen.sx, dy = s.sy - chosen.sy, along = dx * dir[0] + dy * dir[1];
    if (along <= 0) continue;
    const across = Math.abs(dx * dir[1] - dy * dir[0]), score = along + across * 2.2;
    if (score < bs) { bs = score; best = s; }
  }
  if (best) choose(best);
});
pick.addEventListener("change", () => { const s = sky.stars.find(x => x.name === pick.value); if (s) choose(s); });

/* ---------- data ---------- */
async function load(years) {
  try {
    sky = await api(`/api/sky?years=${years}`);
  } catch (e) {
    readingText.textContent = `The sky couldn't load: ${e.message}. Reload the page to try again.`; return;
  }
  document.getElementById("obs-count").textContent = `${sky.stars.length} Nifty indices`;
  const sorted = [...sky.stars].sort((a, b) => a.display.localeCompare(b.display));
  pick.replaceChildren(...sorted.map(s => el("option", { value: s.name, text: s.display })));
  const keep = chosen && sky.stars.find(s => s.name === chosen.name);
  chosen = keep || sky.stars.find(s => s.name === "NIFTY500 VALUE 50") || sorted[0];
  draw();
  choose(chosen, !keep);
}
document.getElementById("years").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  e.currentTarget.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
  load(b.dataset.y);
});
let lastW = 0;
new ResizeObserver(() => { if (stage.clientWidth !== lastW) { lastW = stage.clientWidth; draw(); } }).observe(stage);
load(5);
