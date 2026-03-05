// script.js
/**
 * PulseLog - two-page static site (no framework).
 * - Updates: built-in default data + optional draft updates stored in localStorage (author mode).
 * - Feedback: stored in localStorage (MVP, device-local).
 *
 * Security notes:
 * - Rendering user input uses textContent + DOM createElement (no innerHTML injection) to avoid XSS.
 * - localStorage keys are namespaced to reduce collisions on GitHub Pages where multiple repos share origin.
 *   (See discussion of same-origin localStorage sharing.) [2](https://tomashubelbauer.github.io/github-pages-local-storage/)
 */

/* ---------------------------
   0) Utilities
--------------------------- */
function qs(sel, root = document){ return root.querySelector(sel); }
function qsa(sel, root = document){ return Array.from(root.querySelectorAll(sel)); }

function pad2(n){ return String(n).padStart(2, "0"); }
function todayISO(){
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
}

function sortByDateDesc(a, b){
  // Dates are ISO-like "YYYY-MM-DD". String compare works for this format.
  return (b.date || "").localeCompare(a.date || "");
}

function sortByTimeDesc(a, b){
  return (b.ts || 0) - (a.ts || 0);
}

function setActiveNav(){
  const page = document.body.dataset.page;
  const links = qsa(".nav-link");
  for(const a of links){
    const href = (a.getAttribute("href") || "").toLowerCase();
    const isUpdates = page === "updates" && href.includes("index.html");
    const isFeedback = page === "feedback" && href.includes("feedback.html");
    a.classList.toggle("is-active", isUpdates || isFeedback);
  }
}

function toastShow(el, ms = 1800){
  if(!el) return;
  el.hidden = false;
  window.clearTimeout(toastShow._t);
  toastShow._t = window.setTimeout(() => { el.hidden = true; }, ms);
}

/* ---------------------------
   1) localStorage namespace
--------------------------- */
function storagePrefix(){
  // Example: on GitHub Pages, multiple repos share origin:
  // https://user.github.io/repoA and https://user.github.io/repoB
  // localStorage is per-origin, not per-path, so keys may collide. [2](https://tomashubelbauer.github.io/github-pages-local-storage/)
  // We prefix with the first path segment (repo name) if present.
  const parts = (location.pathname || "/").split("/").filter(Boolean);
  const repo = parts.length ? parts[0] : "root";
  return `pulselog:${repo}:`;
}
function k(key){ return storagePrefix() + key; }

function loadJSON(key, fallback){
  try{
    const raw = localStorage.getItem(k(key));
    if(!raw) return fallback;
    const val = JSON.parse(raw);
    return val ?? fallback;
  }catch{
    return fallback;
  }
}
function saveJSON(key, val){
  localStorage.setItem(k(key), JSON.stringify(val));
}
function removeKey(key){
  localStorage.removeItem(k(key));
}

/* ---------------------------
   2) Data structures
--------------------------- */
/**
 * Update item structure:
 * {
 *   id: string,              // unique id
 *   date: "YYYY-MM-DD",      // display date
 *   type: "Feature" | "Improvement" | "Fix" | "Insight",
 *   title: string,
 *   body: string,            // 1-5 lines (fact-based)
 *   impact?: string,         // optional scope/impacted users
 *   source?: "default" | "draft"  // internal: indicates where it comes from
 * }
 */
const DEFAULT_UPDATES = [
  {
    id: "u-2026-03-01-a1",
    date: "2026-03-01",
    type: "Feature",
    title: "Customer-visible status banner",
    body: "Added a compact status banner for scheduled maintenance and incident notices.\nSupports a single, pinned message with timestamp and short link.\nDefault is hidden unless activated.",
    impact: "All customers / Web",
    source: "default",
  },
  {
    id: "u-2026-02-22-b1",
    date: "2026-02-22",
    type: "Improvement",
    title: "Faster table rendering on dense views",
    body: "Reduced layout thrash in data-heavy screens.\nScrolling now stays stable under frequent updates.\nNo UI change; performance only.",
    impact: "High-frequency users / Desktop",
    source: "default",
  },
  {
    id: "u-2026-02-18-c1",
    date: "2026-02-18",
    type: "Fix",
    title: "Resolved timezone offset in exported CSV",
    body: "Fixed an issue where timestamps were exported using local offset instead of UTC.\nExport now consistently uses ISO timestamps.",
    impact: "CSV exports / All regions",
    source: "default",
  },
  {
    id: "u-2026-02-10-d1",
    date: "2026-02-10",
    type: "Insight",
    title: "A small rule for reliable change logs",
    body: "Prefer measurable statements over promises.\nWrite what changed, who it affects, and how to verify.\nIf impact is unknown, say so explicitly.",
    impact: "Internal practice",
    source: "default",
  },
  {
    id: "u-2026-01-28-e1",
    date: "2026-01-28",
    type: "Improvement",
    title: "Keyboard focus visibility tightened",
    body: "Unified focus ring across inputs and buttons.\nImproves keyboard navigation without adding visual noise.",
    impact: "Accessibility / All users",
    source: "default",
  },
];

/**
 * Feedback item structure:
 * {
 *   id: string,
 *   ts: number,              // epoch ms
 *   type: "Bug" | "Suggestion" | "Experience",
 *   message: string,
 *   name?: string,
 *   role?: string
 * }
 */

/* ---------------------------
   3) Updates page
--------------------------- */
function isAdminMode(){
  const byHash = (location.hash || "").toLowerCase().includes("#admin");
  const byFlag = localStorage.getItem(k("admin")) === "1";
  return byHash || byFlag;
}

function setAdminFlag(on){
  localStorage.setItem(k("admin"), on ? "1" : "0");
}

function loadDraftUpdates(){
  const drafts = loadJSON("updates_drafts", []);
  if(!Array.isArray(drafts)) return [];
  // Normalize source marker
  return drafts.map(u => ({...u, source: "draft"}));
}

function saveDraftUpdates(list){
  saveJSON("updates_drafts", list);
}

function buildUpdateCard(item){
  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "card-head";

  const meta = document.createElement("div");
  meta.className = "meta";

  const date = document.createElement("span");
  date.className = "date";
  date.textContent = item.date || "—";

  const tag = document.createElement("span");
  tag.className = "tag";
  tag.dataset.kind = item.type || "Feature";
  tag.textContent = item.type || "Feature";

  const src = document.createElement("span");
  src.className = "muted small";
  src.style.fontFamily = "var(--mono)";
  src.textContent = item.source === "draft" ? "local draft" : "";

  meta.append(date, tag);
  if(item.source === "draft") meta.append(src);

  head.append(meta);

  const title = document.createElement("h3");
  title.className = "card-title";
  title.textContent = item.title || "(untitled)";

  const body = document.createElement("p");
  body.className = "card-body";
  body.textContent = item.body || "";

  const foot = document.createElement("div");
  foot.className = "card-foot";

  const impact = document.createElement("div");
  impact.className = "muted small";
  impact.style.fontFamily = "var(--mono)";
  impact.textContent = item.impact ? `Impact: ${item.impact}` : "Impact: —";

  const id = document.createElement("div");
  id.className = "faint small";
  id.style.fontFamily = "var(--mono)";
  id.textContent = item.id ? `#${item.id}` : "";

  foot.append(impact, id);

  card.append(head, title, body, foot);
  return card;
}

function renderUpdates(filter = "All"){
  const listEl = qs("#updatesList");
  const countEl = qs("#updatesCount");
  if(!listEl) return;

  const drafts = loadDraftUpdates();
  const all = [...DEFAULT_UPDATES.map(u => ({...u, source: "default"})), ...drafts]
    .sort(sortByDateDesc);

  const visible = filter === "All" ? all : all.filter(u => u.type === filter);

  listEl.replaceChildren();
  for(const item of visible){
    listEl.appendChild(buildUpdateCard(item));
  }

  if(countEl) countEl.textContent = String(visible.length);
}

function wireUpdateFilters(){
  const chips = qsa(".chip[data-filter]");
  if(!chips.length) return;

  function setActive(btn){
    for(const b of chips){
      const on = b === btn;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    }
  }

  for(const btn of chips){
    btn.addEventListener("click", () => {
      const f = btn.dataset.filter || "All";
      setActive(btn);
      renderUpdates(f);
    });
  }
}

function wireAdminPanel(){
  const panel = qs("#adminPanel");
  if(!panel) return;

  const adminOn = isAdminMode();
  panel.hidden = !adminOn;

  // If entering via hash, persist this preference so refresh keeps admin mode.
  if((location.hash || "").toLowerCase().includes("#admin")){
    setAdminFlag(true);
  }

  const form = qs("#adminForm");
  const status = qs("#adminStatus");
  const rememberBtn = qs("#rememberAdminBtn");
  const exitBtn = qs("#exitAdminBtn");
  const exportBtn = qs("#exportUpdatesBtn");
  const exportBox = qs("#exportBox");
  const exportText = qs("#exportText");
  const copyBtn = qs("#copyExportBtn");
  const clearBtn = qs("#clearDraftsBtn");

  if(rememberBtn){
    rememberBtn.addEventListener("click", () => {
      setAdminFlag(true);
      if(status) status.textContent = "Admin remembered on this device.";
    });
  }

  if(exitBtn){
    exitBtn.addEventListener("click", () => {
      setAdminFlag(false);
      // Remove #admin without reloading
      history.replaceState(null, "", location.pathname + location.search);
      panel.hidden = true;
      if(status) status.textContent = "Exited admin mode.";
    });
  }

  function setStatus(msg){
    if(status) status.textContent = msg;
  }

  function formValue(name){
    const el = form ? form.elements.namedItem(name) : null;
    if(!el) return "";
    // @ts-ignore
    return String(el.value || "").trim();
  }

  function clearExport(){
    if(exportBox) exportBox.hidden = true;
    if(exportText) exportText.value = "";
  }

  if(form){
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      clearExport();

      const title = formValue("title");
      const type = formValue("type");
      const body = formValue("body");
      const impact = formValue("impact");
      const date = formValue("date") || todayISO();

      // Validation (minimal but explicit)
      if(!title || !type || !body){
        setStatus("Missing required fields (title/type/body).");
        return;
      }

      const draft = {
        id: `draft-${Date.now().toString(36)}`,
        date,
        type,
        title,
        body,
        impact: impact || "",
        source: "draft",
      };

      const drafts = loadDraftUpdates().map(u => {
        // Remove source marker before storing (we re-add on load)
        const { source, ...rest } = u;
        return rest;
      });
      drafts.unshift(draft);

      saveDraftUpdates(drafts);
      setStatus("Draft saved to localStorage (this device).");
      // Reset only some fields to keep flow fast
      // @ts-ignore
      form.elements.namedItem("title").value = "";
      // @ts-ignore
      form.elements.namedItem("body").value = "";
      // @ts-ignore
      form.elements.namedItem("impact").value = "";

      renderUpdates(qs(".chip.is-active")?.dataset.filter || "All");
    });
  }

  if(exportBtn){
    exportBtn.addEventListener("click", () => {
      const drafts = loadDraftUpdates().map(u => {
        // Export without internal source field
        const { source, ...rest } = u;
        return rest;
      });
      const json = JSON.stringify(drafts, null, 2);
      if(exportText) exportText.value = json;
      if(exportBox) exportBox.hidden = false;
      setStatus(`Export ready (${drafts.length} draft items).`);
    });
  }

  if(copyBtn){
    copyBtn.addEventListener("click", async () => {
      if(!exportText) return;
      exportText.focus();
      exportText.select();

      try{
        if(navigator.clipboard?.writeText){
          await navigator.clipboard.writeText(exportText.value);
          setStatus("Copied to clipboard.");
        }else{
          // Fallback: selection already made
          document.execCommand("copy");
          setStatus("Copied (legacy).");
        }
      }catch{
        setStatus("Copy failed. Please copy manually.");
      }
    });
  }

  if(clearBtn){
    clearBtn.addEventListener("click", () => {
      removeKey("updates_drafts");
      clearExport();
      setStatus("Drafts cleared.");
      renderUpdates(qs(".chip.is-active")?.dataset.filter || "All");
    });
  }
}

/* ---------------------------
   4) Feedback page
--------------------------- */
function loadFeedback(){
  const items = loadJSON("feedback_items", []);
  return Array.isArray(items) ? items : [];
}
function saveFeedback(items){
  saveJSON("feedback_items", items);
}

function buildFeedbackCard(item){
  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "card-head";

  const meta = document.createElement("div");
  meta.className = "meta";

  const tag = document.createElement("span");
  tag.className = "tag";
  // Reuse styling by mapping to existing kinds
  // Bug => Fix-ish (red), Suggestion => Improvement-ish (blue), Experience => Insight-ish (yellow)
  const kind = item.type === "Bug" ? "Fix" : (item.type === "Suggestion" ? "Improvement" : "Insight");
  tag.dataset.kind = kind;
  tag.textContent = item.type;

  const time = document.createElement("span");
  time.className = "muted small";
  time.style.fontFamily = "var(--mono)";
  const d = new Date(item.ts || Date.now());
  time.textContent = `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

  meta.append(tag, time);

  head.append(meta);

  const msg = document.createElement("p");
  msg.className = "card-body";
  msg.textContent = item.message || "";

  const foot = document.createElement("div");
  foot.className = "card-foot";

  const who = document.createElement("div");
  who.className = "muted small";
  who.style.fontFamily = "var(--mono)";
  const name = (item.name || "").trim();
  const role = (item.role || "").trim();

  if(name && role) who.textContent = `${name} / ${role}`;
  else if(name) who.textContent = name;
  else if(role) who.textContent = role;
  else who.textContent = "—";

  const id = document.createElement("div");
  id.className = "faint small";
  id.style.fontFamily = "var(--mono)";
  id.textContent = item.id ? `#${item.id}` : "";

  foot.append(who, id);

  card.append(head, msg, foot);
  return card;
}

function renderFeedback(){
  const listEl = qs("#feedbackList");
  const emptyEl = qs("#feedbackEmpty");
  const countEl = qs("#feedbackCount");
  if(!listEl) return;

  const items = loadFeedback().sort(sortByTimeDesc);

  listEl.replaceChildren();
  if(items.length === 0){
    if(emptyEl) emptyEl.hidden = false;
  }else{
    if(emptyEl) emptyEl.hidden = true;
    for(const item of items){
      listEl.appendChild(buildFeedbackCard(item));
    }
  }
  if(countEl) countEl.textContent = String(items.length);
}

function wireFeedbackForm(){
  const form = qs("#feedbackForm");
  if(!form) return;

  const status = qs("#feedbackStatus");
  const toast = qs("#toast");
  const clearBtn = qs("#clearFeedbackBtn");

  function setStatus(msg){
    if(status) status.textContent = msg;
  }

  function fv(name){
    // @ts-ignore
    const el = form.elements.namedItem(name);
    if(!el) return "";
    // @ts-ignore
    return String(el.value || "").trim();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const type = fv("type");
    const message = fv("message");
    const name = fv("name");
    const role = fv("role");

    if(!type || !message){
      setStatus("Type and message are required.");
      return;
    }

    const item = {
      id: `f-${Date.now().toString(36)}`,
      ts: Date.now(),
      type,
      message,
      name: name || "",
      role: role || "",
    };

    const items = loadFeedback();
    items.unshift(item);
    saveFeedback(items);

    // Reset only required fields for speed
    // @ts-ignore
    form.elements.namedItem("type").value = "";
    // @ts-ignore
    form.elements.namedItem("message").value = "";
    setStatus("Saved to localStorage (this device).");
    toastShow(toast, 1600);
    renderFeedback();
  });

  if(clearBtn){
    clearBtn.addEventListener("click", () => {
      removeKey("feedback_items");
      setStatus("Local feedback cleared.");
      renderFeedback();
    });
  }
}

/* ---------------------------
   5) Boot
--------------------------- */
document.addEventListener("DOMContentLoaded", () => {
  setActiveNav();

  const page = document.body.dataset.page;
  if(page === "updates"){
    wireUpdateFilters();
    wireAdminPanel();
    renderUpdates("All");
  }
  if(page === "feedback"){
    wireFeedbackForm();
    renderFeedback();
  }
});