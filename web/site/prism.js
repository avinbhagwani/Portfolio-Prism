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
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" });

export const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Where a return sits on the visible spectrum: violet for the lowest,
   red for the highest. t runs 0..1 across the band. */
export const spectral = (t, light = 66) => `hsl(${Math.round(272 * (1 - t))} 92% ${light}%)`;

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
