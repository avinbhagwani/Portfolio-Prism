/* A game page's frame: load a game URL in the site's current theme and grow
   the frame to fit each screen (the game posts its height). Switching the
   theme reloads the game in the new colours. */
import { isLight, onTheme } from "/prism.js";

export function gameFrame(frame, wrap, msg) {
  addEventListener("message", e => {
    if (e.source !== frame.contentWindow || typeof e.data?.prismHeight !== "number") return;
    frame.style.height = `${Math.ceil(e.data.prismHeight) + 4}px`;
  });
  let n = 0, last = null;
  async function load(url) {
    const me = ++n;
    last = url;
    wrap.classList.add("loading"); msg.textContent = "Loading the history…";
    try {
      const u = new URL(url, location.href);
      u.searchParams.set("theme", isLight() ? "light" : "dark");
      const r = await fetch(u);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `The game couldn't load (${r.status}).`);
      const html = await r.text();
      if (me !== n) return;
      frame.srcdoc = html;
      frame.onload = () => { if (me === n) { wrap.classList.remove("loading"); msg.textContent = ""; } };
    } catch (e) {
      if (me === n) { wrap.classList.remove("loading"); msg.textContent = e.message; }
    }
  }
  onTheme(() => { if (last) load(last); });
  return load;
}
