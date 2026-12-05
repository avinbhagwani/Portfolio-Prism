/* Shared helpers for every PRISM page. */

export const api = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Request failed (${r.status})`);
  return r.json();
};

export const pct = (x, signed = false) =>
  x == null ? "–" : `${signed && x > 0 ? "+" : ""}${x.toFixed(1)}%`.replace("-", "−");

export const lakh = (x) => `₹${(x / 1e5).toFixed(1)} lakh`;

export const month = (iso) =>
  new Date(String(iso).slice(0, 10) + "T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" });

export const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- light and dark ----------
   Chart colours are written for the night sky. On the light theme tone()
   darkens them, so lines and bars keep at least 3:1 against the pale ground
   (yellows and greens need the most). Pages redraw on "prism-theme". */
export const isLight = () => document.documentElement.dataset.theme === "light";
const LIGHT_HEX = {
  "#7FB2FF": "#1F5BD6", "#FFB35C": "#B35A00", "#C9CDF2": "#5B6294", "#5FE0B0": "#0B8A60",
  "#E58BFF": "#9A2FC0", "#FF7A86": "#C8283A", "#F2E36B": "#8A7300", "#FFD27A": "#A86200",
  "#EEF0FF": "#10153F", "#9AA3D9": "#4B5385", "#0B1040": "#F5F6FC", "#8890C8": "#8A91BE",
  "#5A63A8": "#AEB4D8", "#04062A": "#D9DDF0", "#FFFFFF": "#10153F",
};
const darkHue = (h, s, l) => {
  const yellow = Math.max(0, 1 - Math.abs(h - 75) / 70);       /* 1 at yellow-green, 0 far from it */
  return `hsl(${h} ${Math.min(s, 82)}% ${Math.round(Math.min(l, 43) - 10 * yellow)}%)`;
};
export const tone = (c) => {
  if (!isLight() || typeof c !== "string") return c;
  const hex = LIGHT_HEX[c.toUpperCase()];
  if (hex) return hex;
  const m = c.match(/^hsl\((\d+)\s+(\d+)%\s+(\d+)%\)$/);
  return m ? darkHue(+m[1], +m[2], +m[3]) : c;
};
export const onTheme = (fn) => addEventListener("prism-theme", fn);

/* Where a return sits on the visible spectrum: violet for the lowest,
   red for the highest. t runs 0..1 across the band. */
export const spectral = (t, light = 66) => tone(`hsl(${Math.round(272 * (1 - t))} 92% ${light}%)`);

export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
};
