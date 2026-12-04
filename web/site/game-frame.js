/* A game page's frame: load a game URL and grow the frame to fit each
   screen (the game posts its height). */
export function gameFrame(frame, wrap, msg) {
  addEventListener("message", e => {
    if (e.source !== frame.contentWindow || typeof e.data?.prismHeight !== "number") return;
    frame.style.height = `${Math.ceil(e.data.prismHeight) + 4}px`;
  });
  let n = 0;
  return async function load(url) {
    const me = ++n;
    wrap.classList.add("loading"); msg.textContent = "Loading the history…";
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `The game couldn't load (${r.status}).`);
      const html = await r.text();
      if (me !== n) return;
      frame.srcdoc = html;
      frame.onload = () => { if (me === n) { wrap.classList.remove("loading"); msg.textContent = ""; } };
    } catch (e) {
      if (me === n) { wrap.classList.remove("loading"); msg.textContent = e.message; }
    }
  };
}
