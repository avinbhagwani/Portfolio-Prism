/* One search box for Nifty indices and mutual funds, set inside a
   sentence. Indices are filtered in the page; funds are searched on
   mfapi.in through /api/funds. Keyboard: arrows, Enter, Escape. */
import { api, el } from "/prism.js";

let indexList = null;
const loadIndices = () => indexList ??= api("/api/indices").then(d => d.indices).catch(() => []);
const short = name => (name || "").split(" - ")[0].trim();
const plan = name => (name || "").split(" - ").slice(1).join(", ");

export function picker({ input, list, onPick, indices = true, funds = true, exclude = () => [] }) {
  let found = [], active = -1, timer = 0, ask = 0;
  const id = list.id || (list.id = `pk-${Math.random().toString(36).slice(2, 7)}`);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", id);
  input.setAttribute("aria-expanded", "false");
  list.setAttribute("role", "listbox");

  const open = on => {
    list.hidden = !on; input.setAttribute("aria-expanded", on);
    if (!on) { active = -1; input.removeAttribute("aria-activedescendant"); }
  };
  const show = (items, msg) => {
    found = items; active = -1;
    list.replaceChildren(...(items.length ? items.map((it, i) =>
      el("li", { id: `${id}-${i}`, role: "option", "aria-selected": "false",
        onpointerdown: e => { e.preventDefault(); pick(it); } },
        it.label, el("small", { text: it.sub })))
      : [el("li", { class: "empty", text: msg })]));
    open(true);
  };
  const mark = i => {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute("aria-selected", j === i));
    if (i >= 0) { input.setAttribute("aria-activedescendant", `${id}-${i}`); list.children[i]?.scrollIntoView({ block: "nearest" }); }
  };
  const pick = it => { open(false); input.value = ""; onPick(it); };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) { open(false); return; }
    timer = setTimeout(async () => {
      const me = ++ask, skip = new Set(exclude());
      const words = q.split(/\s+/);
      let items = [];
      if (indices) {
        const all = await loadIndices();
        items = all.filter(x => !skip.has(`index:${x.name}`) && words.every(w => x.display.toLowerCase().includes(w) || x.name.toLowerCase().includes(w)))
          .slice(0, 8).map(x => ({ kind: "index", key: x.name, label: x.display, sub: `Index, ${x.group}` }));
      }
      if (me !== ask) return;
      show(items, funds && q.length >= 3 ? "Searching funds…" : "Nothing matches yet. Keep typing.");
      if (!funds || q.length < 3) return;
      try {
        const r = await api(`/api/funds?q=${encodeURIComponent(q)}`);
        if (me !== ask) return;
        const fs = r.funds.filter(f => !skip.has(`fund:${f.code}`)).slice(0, 12)
          .map(f => ({ kind: "fund", key: f.code, label: short(f.name), sub: `Fund, ${plan(f.name) || f.code}`, name: f.name }));
        show([...items, ...fs], "Nothing matches that. Try part of the name, like “nifty mid” or “hdfc flexi”.");
      } catch {
        if (me === ask) show(items, "Fund search isn't answering right now. Try again in a minute.");
      }
    }, 220);
  });
  input.addEventListener("keydown", e => {
    if (list.hidden || !found.length) { if (e.key === "Escape") open(false); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); mark(Math.min(found.length - 1, active + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mark(Math.max(0, active - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(found[Math.max(0, active)]); }
    else if (e.key === "Escape") open(false);
  });
  input.addEventListener("blur", () => setTimeout(() => open(false), 120));
  return { close: () => open(false) };
}
