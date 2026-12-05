import { api, el } from "/prism.js";

const $ = (id) => document.getElementById(id);
const status = $("status");

const day = (iso) => iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const ago = (iso) => {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) { const d = Math.floor(s / 86400); return `${d} day${d > 1 ? "s" : ""} ago`; }
  return day(iso);
};
const meta = (p) => {
  const m = el("p", { class: "meta" });
  if (p.date) m.append(el("time", { datetime: p.date, text: day(p.date) }), " · ");
  m.append(`${p.minutes} min read`);
  return m;
};
const html = (s) => { const t = document.createElement("template"); t.innerHTML = s; return t.content; };
const postHref = (slug) => `/writing/?post=${encodeURIComponent(slug)}`;

function postRow(p, withSub = true) {
  const text = el("div", {}, meta(p), el("h3", { text: p.title }));
  if (withSub && p.subtitle) text.append(el("p", { class: "sub", text: p.subtitle }));
  const a = el("a", { href: postHref(p.slug) }, text);
  if (p.cover) a.append(el("img", { src: p.cover, alt: "", loading: "lazy" }));
  return el("li", {}, a);
}

function noteItem(n) {
  const text = el("div", { class: "note-text clamped" });
  text.append(html(n.html));
  const li = el("li", {}, el("p", { class: "meta" }, el("time", { datetime: n.date || "", text: ago(n.date) })), text);
  if (n.image) li.append(el("img", { src: n.image, alt: "", loading: "lazy" }));
  const foot = el("p", { class: "note-foot" });
  const more = el("button", { type: "button", text: "Read all of it", "aria-expanded": "false" });
  more.hidden = true;
  more.addEventListener("click", () => {
    const open = text.classList.toggle("clamped") === false;
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? "Show less" : "Read all of it";
  });
  const counts = [n.likes && `${n.likes} like${n.likes > 1 ? "s" : ""}`,
                  n.restacks && `${n.restacks} restack${n.restacks > 1 ? "s" : ""}`,
                  n.replies && `${n.replies} repl${n.replies > 1 ? "ies" : "y"}`].filter(Boolean);
  foot.append(more, el("a", { href: n.url, rel: "noopener", text: "Open on Substack" }));
  if (counts.length) foot.append(el("span", { text: counts.join(", ") }));
  li.append(foot);
  requestAnimationFrame(() => { more.hidden = text.scrollHeight <= text.clientHeight + 2; });
  return li;
}

async function showList() {
  const d = await api("/api/writing");
  $("subscribe").href = d.subscribe;
  $("open-substack").href = d.substack;
  $("all-notes").href = d.notesUrl;

  const [first, ...rest] = d.posts;
  if (first) {
    const f = $("feature");
    if (first.cover) f.append(el("a", { href: postHref(first.slug), tabindex: "-1", "aria-hidden": "true" },
      el("img", { src: first.cover, alt: "" })));
    const m = meta(first);
    m.prepend(el("span", { class: "latest", text: "Latest · " }));
    f.append(el("div", {}, m,
      el("h2", {}, el("a", { href: postHref(first.slug), text: first.title })),
      el("p", { class: "sub", text: first.subtitle || "" }),
      el("a", { class: "btn", href: postHref(first.slug), text: "Read it" })));
  }
  const posts = $("posts");
  if (rest.length) rest.forEach((p) => posts.append(postRow(p)));
  else posts.append(el("li", { class: "note", text: d.postsError
      ? "The articles couldn't be loaded just now. They're all on Substack." : "More articles soon." }));

  const notes = $("notes");
  if (d.notes.length) d.notes.forEach((n) => notes.append(noteItem(n)));
  else notes.append(el("li", { class: "note", text: "The notes couldn't be loaded just now. They're all on Substack." }));

  $("list").hidden = false;
}

async function showPost(slug) {
  let d;
  try { d = await api(`/api/writing/post?slug=${encodeURIComponent(slug)}`); }
  catch (e) { status.innerHTML = ""; status.append(e.message, " ", el("a", { href: "/writing/", text: "See all writing." })); return; }

  document.title = `${d.title} · Prism`;
  $("a-title").textContent = d.title;
  $("a-sub").textContent = d.subtitle || "";
  const by = $("a-byline");
  by.append(el("b", { text: "Avin Bhagwani" }), " · ");
  if (d.date) by.append(el("time", { datetime: d.date, text: day(d.date) }), " · ");
  by.append(`${d.minutes} min read`);

  const body = $("a-body");
  if (d.cover) body.append(el("img", { class: "cover", src: d.cover, alt: "" }));
  if (d.html) body.append(html(d.html));
  else body.append(el("p", { class: "note", text: "This article couldn't be shown here. It's on Substack." }));
  body.querySelectorAll("a").forEach((a) => { a.rel = "noopener"; });
  if (d.remainingMinutes) body.classList.add("fade");

  $("cont-meta").textContent = d.remainingMinutes ? `${d.remainingMinutes} more min to read` : "The full article";
  $("cont-go").href = d.url;
  $("cont-sub").href = d.subscribe;
  if (d.related) $("related").append(el("a", { href: d.related.href, text: d.related.label }));

  if (d.more.length) d.more.forEach((p) => $("more").append(postRow(p, false)));
  else $("more-wrap").hidden = true;
  $("reader").hidden = false;
}

const slug = new URLSearchParams(location.search).get("post");
(slug ? showPost(slug) : showList())
  .then(() => { if (!status.querySelector("a")) status.textContent = ""; })
  .catch((e) => { status.textContent = `Writing couldn't be loaded just now (${e.message}). It's all on Substack.`; })
  .finally(() => $("main").setAttribute("aria-busy", "false"));
