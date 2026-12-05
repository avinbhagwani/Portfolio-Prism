/* Light or dark. Runs before the page paints, so there's no flash of the
   wrong theme. The first visit follows the device's setting; the switch in
   the header remembers a choice. Pages redraw their charts on "prism-theme". */
(() => {
  const root = document.documentElement, KEY = "prism-theme";
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  const device = matchMedia("(prefers-color-scheme: light)");
  const set = (t) => { root.dataset.theme = t; };
  set(saved || (device.matches ? "light" : "dark"));
  device.addEventListener("change", (e) => {
    if (saved) return;
    set(e.matches ? "light" : "dark");
    dispatchEvent(new CustomEvent("prism-theme"));
    sync();
  });

  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  let btn = null;
  function sync() {
    if (!btn) return;
    const light = root.dataset.theme === "light";
    btn.innerHTML = light ? MOON : SUN;
    btn.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
    btn.title = btn.getAttribute("aria-label");
  }
  function mount() {
    const nav = document.querySelector(".mast nav");
    if (!nav || nav.querySelector(".theme")) return;
    btn = document.createElement("button");
    btn.type = "button"; btn.className = "theme";
    btn.addEventListener("click", () => {
      saved = root.dataset.theme === "light" ? "dark" : "light";
      try { localStorage.setItem(KEY, saved); } catch (e) {}
      set(saved); sync();
      dispatchEvent(new CustomEvent("prism-theme"));
    });
    nav.append(btn); sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
