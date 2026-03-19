// =============================================================
//  BLOCK-BASED INLINE EDITOR
//  Each line of the .md file = one "block"
//  Click a block → it becomes a raw textarea (MD syntax)
//  Blur → renders back to HTML
//  / at line start → slash command menu
//  Auto-saves to disk 500ms after any change
// =============================================================

// ── Block type definitions ─────────────────────────────────
const BLOCK_TYPES = [
  { cmd:"h1",       label:"Heading 1",    desc:"Large heading",      icon:"H1",   prefix:"# " },
  { cmd:"h2",       label:"Heading 2",    desc:"Medium heading",     icon:"H2",   prefix:"## " },
  { cmd:"h3",       label:"Heading 3",    desc:"Small heading",      icon:"H3",   prefix:"### " },
  { cmd:"bullet",   label:"Bullet List",  desc:"Unordered item",     icon:"•",    prefix:"- " },
  { cmd:"numbered", label:"Numbered",     desc:"Ordered list item",  icon:"1.",   prefix:"1. " },
  { cmd:"quote",    label:"Quote",        desc:"Blockquote",         icon:"❝",    prefix:"> " },
  { cmd:"code",     label:"Code Block",   desc:"Fenced code",        icon:"</>",  prefix:"```\n",  suffix:"\n```" },
  { cmd:"divider",  label:"Divider",      desc:"Horizontal rule",    icon:"—",    prefix:"---" },
  { cmd:"page",     label:"New Page",     desc:"Create linked page", icon:"◻",    prefix:null },
];

// ── State ──────────────────────────────────────────────────
let blocks       = [];      // array of { id, raw }
let activeId     = null;    // id of block being edited
let slashOpen    = false;
let slashStart   = -1;      // caret pos where / was typed
let slashFilter  = "";
let slashSelIdx  = 0;
let pendingPageBlock = null; // block id waiting for page name
let saveTimer    = null;

// ── DOM ────────────────────────────────────────────────────
const container      = document.getElementById("blocksContainer");
const slashMenu      = document.getElementById("slashMenu");
const slashList      = document.getElementById("slashList");
const sidebar        = document.getElementById("sidebar");
const sidebarToggle  = document.getElementById("sidebarToggle");
const openSidebarBtn = document.getElementById("openSidebarBtn");
const newPageBtn     = document.getElementById("newPageSidebarBtn");
const modalOverlay   = document.getElementById("modalOverlay");
const modalInput     = document.getElementById("modalInput");
const modalCancel    = document.getElementById("modalCancel");
const modalCreate    = document.getElementById("modalCreate");

// ── Init ───────────────────────────────────────────────────
function init() {
  const raw = window.RAW_CONTENT || "";
  const lines = raw.split("\n");
  blocks = lines.map((line, i) => ({ id: "b" + i + "_" + Math.random().toString(36).slice(2), raw: line }));
  if (!blocks.length) blocks.push(newBlock(""));
  renderAll();
}

function newBlock(raw) {
  return { id: "b_" + Date.now() + Math.random().toString(36).slice(2), raw };
}

// ── Render all blocks ──────────────────────────────────────
function renderAll() {
  container.innerHTML = "";
  blocks.forEach(b => container.appendChild(buildBlockEl(b)));
  // Add a phantom "click to add" zone at bottom
  const adder = document.createElement("div");
  adder.className = "block-adder";
  adder.addEventListener("click", () => {
    const b = newBlock("");
    blocks.push(b);
    renderAll();
    focusBlock(b.id);
  });
  container.appendChild(adder);
}

// ── Build a single block element (rendered view) ───────────
function buildBlockEl(block) {
  const wrap = document.createElement("div");
  wrap.className = "block";
  wrap.dataset.id = block.id;

  const view = document.createElement("div");
  view.className = "block-view";
  view.innerHTML = renderBlockHTML(block.raw);

  // Drag handle
  const handle = document.createElement("div");
  handle.className = "block-handle";
  handle.innerHTML = "⠿";
  handle.title = "Drag to reorder";

  // Plus button
  const plus = document.createElement("div");
  plus.className = "block-plus";
  plus.innerHTML = "+";
  plus.title = "Add block below";
  plus.addEventListener("click", (e) => {
    e.stopPropagation();
    const idx = blocks.findIndex(b => b.id === block.id);
    const nb = newBlock("");
    blocks.splice(idx + 1, 0, nb);
    renderAll();
    focusBlock(nb.id);
  });

  wrap.appendChild(handle);
  wrap.appendChild(plus);
  wrap.appendChild(view);

  // Click on view → switch to edit
  view.addEventListener("click", () => focusBlock(block.id));

  return wrap;
}

// ── Convert raw MD line(s) → rendered HTML ─────────────────
function renderBlockHTML(raw) {
  if (raw.trim() === "") return '<span class="block-placeholder">Click to edit or type / for commands</span>';
  if (raw.trim() === "---" || raw.trim() === "***" || raw.trim() === "___") return "<hr/>";

  // Page link shorthand  [[PageName]]
  raw = raw.replace(/\[\[([^\]]+)\]\]/g, (_, name) =>
    `<a class="page-link" href="/page/${encodeURIComponent(name)}">◻ ${name}</a>`
  );

  // Fenced code block (multi-line stored as single block with \n)
  if (raw.startsWith("```")) {
    const inner = raw.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
    return `<pre><code>${escHtml(inner)}</code></pre>`;
  }

  const line = raw;

  // Headings
  if (line.startsWith("### ")) return `<h3>${inlineRender(line.slice(4))}</h3>`;
  if (line.startsWith("## "))  return `<h2>${inlineRender(line.slice(3))}</h2>`;
  if (line.startsWith("# "))   return `<h1>${inlineRender(line.slice(2))}</h1>`;

  // Blockquote
  if (line.startsWith("> "))   return `<blockquote><p>${inlineRender(line.slice(2))}</p></blockquote>`;

  // Lists
  if (/^[-*+] /.test(line))    return `<ul><li>${inlineRender(line.slice(2))}</li></ul>`;
  if (/^\d+\. /.test(line))    return `<ol><li>${inlineRender(line.replace(/^\d+\. /, ""))}</li></ol>`;

  // Paragraph
  return `<p>${inlineRender(line)}</p>`;
}

// Inline MD: bold, italic, code, links
function inlineRender(s) {
  s = escHtml(s);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*(.+?)\*/g,     "<em>$1</em>");
  s = s.replace(/`(.+?)`/g,       "<code>$1</code>");
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return s;
}

function escHtml(s) {
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

// ── Focus / activate a block for editing ──────────────────
function focusBlock(id) {
  // Commit any currently active block first
  if (activeId && activeId !== id) commitActive();

  activeId = id;
  const wrap = container.querySelector(`.block[data-id="${id}"]`);
  if (!wrap) return;

  const block = blocks.find(b => b.id === id);
  if (!block) return;

  // Replace view with textarea
  const view = wrap.querySelector(".block-view");
  view.style.display = "none";

  const ta = document.createElement("textarea");
  ta.className = "block-input";
  ta.value = block.raw;
  ta.rows = 1;
  ta.spellcheck = true;
  autoResize(ta);

  wrap.appendChild(ta);
  ta.focus();

  // Place cursor at end
  ta.selectionStart = ta.selectionEnd = ta.value.length;

  // Events
  ta.addEventListener("input",   () => onBlockInput(id, ta));
  ta.addEventListener("keydown", (e) => onBlockKeydown(e, id, ta));
  ta.addEventListener("blur",    (e) => {
    // Small delay so slash menu clicks register
    setTimeout(() => {
      if (!slashOpen) commitActive();
    }, 120);
  });
}

function autoResize(ta) {
  ta.style.height = "auto";
  ta.style.height = ta.scrollHeight + "px";
}

// ── Commit active textarea back to rendered view ───────────
function commitActive() {
  if (!activeId) return;
  const id = activeId;
  activeId = null;

  const wrap = container.querySelector(`.block[data-id="${id}"]`);
  if (!wrap) return;

  const block = blocks.find(b => b.id === id);
  const ta = wrap.querySelector(".block-input");

  if (ta) {
    if (block) block.raw = ta.value;
    ta.remove();
  }

  const view = wrap.querySelector(".block-view");
  view.innerHTML = renderBlockHTML(block ? block.raw : "");
  view.style.display = "";

  scheduleSave();
  closeSlashMenu();
}

// ── Keydown inside a block textarea ───────────────────────
function onBlockKeydown(e, id, ta) {
  // Slash menu navigation
  if (slashOpen) {
    if (e.key === "ArrowDown")  { e.preventDefault(); moveSlash(1);  return; }
    if (e.key === "ArrowUp")    { e.preventDefault(); moveSlash(-1); return; }
    if (e.key === "Enter")      { e.preventDefault(); applySlash(id, ta); return; }
    if (e.key === "Escape")     { e.preventDefault(); closeSlashMenu(); return; }
    if (e.key === "Backspace" && slashFilter === "") { closeSlashMenu(); }
  }

  // Enter → commit current, create new block below, focus it
  if (e.key === "Enter" && !e.shiftKey && !slashOpen) {
    e.preventDefault();
    const block = blocks.find(b => b.id === id);
    if (block) block.raw = ta.value;

    // Split: text before cursor stays, text after goes to new block
    const pos    = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const after  = ta.value.slice(pos);

    // Strip list prefix from new block for continuation
    let newRaw = after;
    if (/^[-*+] /.test(before))   newRaw = "- " + after;
    if (/^\d+\. /.test(before))   newRaw = "1. " + after;

    if (block) block.raw = before;
    activeId = null; // prevent commitActive re-running

    const nb = newBlock(newRaw);
    const idx = blocks.findIndex(b => b.id === id);
    blocks.splice(idx + 1, 0, nb);
    renderAll();
    focusBlock(nb.id);
    return;
  }

  // Backspace on empty block → remove it, focus previous
  if (e.key === "Backspace" && ta.value === "" && !slashOpen) {
    e.preventDefault();
    const idx = blocks.findIndex(b => b.id === id);
    if (idx === 0 && blocks.length === 1) return; // keep at least one
    blocks.splice(idx, 1);
    activeId = null;
    renderAll();
    const prevIdx = Math.max(0, idx - 1);
    focusBlock(blocks[prevIdx].id);
    scheduleSave();
    return;
  }

  // Tab → indent (add 2 spaces)
  if (e.key === "Tab") {
    e.preventDefault();
    const pos = ta.selectionStart;
    ta.value = ta.value.slice(0, pos) + "  " + ta.value.slice(pos);
    ta.selectionStart = ta.selectionEnd = pos + 2;
    autoResize(ta);
  }

  // Arrow up/down → move between blocks
  if (e.key === "ArrowUp" && !slashOpen) {
    const idx = blocks.findIndex(b => b.id === id);
    if (idx > 0) { e.preventDefault(); commitAndFocus(id, ta, blocks[idx-1].id); }
  }
  if (e.key === "ArrowDown" && !slashOpen) {
    const idx = blocks.findIndex(b => b.id === id);
    if (idx < blocks.length - 1) { e.preventDefault(); commitAndFocus(id, ta, blocks[idx+1].id); }
  }
}

function commitAndFocus(currentId, ta, nextId) {
  const block = blocks.find(b => b.id === currentId);
  if (block) block.raw = ta.value;
  activeId = null;
  ta.remove();
  const wrap = container.querySelector(`.block[data-id="${currentId}"]`);
  if (wrap) {
    const view = wrap.querySelector(".block-view");
    view.innerHTML = renderBlockHTML(block ? block.raw : "");
    view.style.display = "";
  }
  focusBlock(nextId);
}

// ── Input handler: detect / for slash menu ─────────────────
function onBlockInput(id, ta) {
  autoResize(ta);

  const val = ta.value;
  const pos = ta.selectionStart;

  if (slashOpen) {
    const afterSlash = val.slice(slashStart + 1, pos);
    if (afterSlash.includes("\n")) { closeSlashMenu(); return; }
    slashFilter = afterSlash.toLowerCase();
    renderSlashItems();
    return;
  }

  // Detect / typed at start of line or after whitespace
  const charBefore = val[pos - 1];
  const charBefore2 = pos >= 2 ? val[pos - 2] : "\n";
  if (charBefore === "/" && (pos === 1 || charBefore2 === "\n" || charBefore2 === "" )) {
    slashStart  = pos - 1;
    slashFilter = "";
    slashSelIdx = 0;
    openSlashMenu(ta);
  }
}

// ── Slash menu ─────────────────────────────────────────────
function openSlashMenu(ta) {
  slashOpen = true;
  renderSlashItems();
  positionSlashMenu(ta);
  slashMenu.style.display = "block";
}

function closeSlashMenu() {
  slashOpen   = false;
  slashFilter = "";
  slashStart  = -1;
  slashMenu.style.display = "none";
}

function filteredCmds() {
  if (!slashFilter) return BLOCK_TYPES;
  return BLOCK_TYPES.filter(c =>
    c.cmd.includes(slashFilter) || c.label.toLowerCase().includes(slashFilter)
  );
}

function renderSlashItems() {
  const cmds = filteredCmds();
  slashList.innerHTML = "";
  if (!cmds.length) { closeSlashMenu(); return; }
  cmds.forEach((c, i) => {
    const li = document.createElement("li");
    li.className = "slash-item" + (i === slashSelIdx ? " selected" : "") +
                   (c.cmd === "page" ? " slash-item-page" : "");
    li.innerHTML = `<span class="slash-icon">${c.icon}</span>
      <div class="slash-info"><strong>${c.label}</strong><small>${c.desc}</small></div>`;
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      slashSelIdx = i;
      const ta = container.querySelector(`.block[data-id="${activeId}"] .block-input`);
      applySlash(activeId, ta);
    });
    slashList.appendChild(li);
  });
}

function moveSlash(dir) {
  const cmds = filteredCmds();
  slashSelIdx = (slashSelIdx + dir + cmds.length) % cmds.length;
  renderSlashItems();
}

function applySlash(id, ta) {
  const cmds = filteredCmds();
  if (!cmds.length) return;
  const cmd = cmds[slashSelIdx];
  closeSlashMenu();

  if (!ta) return;

  // Remove the "/<filter>" from textarea
  const before = ta.value.slice(0, slashStart);
  const after  = ta.value.slice(ta.selectionStart);

  if (cmd.cmd === "page") {
    ta.value = before + after;
    ta.selectionStart = ta.selectionEnd = slashStart;
    autoResize(ta);
    pendingPageBlock = id;
    showModal(true);
    return;
  }

  if (cmd.cmd === "code") {
    // Code block becomes its own multi-line block
    ta.value = "```\n\n```";
    ta.selectionStart = ta.selectionEnd = 4; // inside the fences
  } else if (cmd.cmd === "divider") {
    ta.value = "---";
    ta.selectionStart = ta.selectionEnd = 3;
  } else {
    ta.value = before + cmd.prefix + after;
    ta.selectionStart = ta.selectionEnd = (before + cmd.prefix).length;
  }

  autoResize(ta);
}

function positionSlashMenu(ta) {
  const rect = ta.getBoundingClientRect();
  const lineH = 26;
  const lines = ta.value.slice(0, slashStart).split("\n").length;
  let top  = rect.top + lines * lineH - ta.scrollTop + 4;
  let left = rect.left + 16;
  const mh = 340, mw = 280;
  if (top + mh > window.innerHeight) top = rect.top - mh;
  if (left + mw > window.innerWidth)  left = window.innerWidth - mw - 12;
  slashMenu.style.top  = top  + "px";
  slashMenu.style.left = left + "px";
}

// ── Auto-save ──────────────────────────────────────────────
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistToServer, 500);
}

async function persistToServer() {
  const content = blocks.map(b => b.raw).join("\n");
  await fetch("/api/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: window.PAGE_NAME, content }),
  });
  window.RAW_CONTENT = content;
}

// ── Sidebar toggle ─────────────────────────────────────────
sidebarToggle.addEventListener("click", () => {
  sidebar.classList.add("collapsed");
  openSidebarBtn.style.display = "flex";
});
openSidebarBtn.addEventListener("click", () => {
  sidebar.classList.remove("collapsed");
  openSidebarBtn.style.display = "none";
});

// ── New page modal ─────────────────────────────────────────
newPageBtn.addEventListener("click", () => showModal(false));
modalCancel.addEventListener("click", hideModal);
modalOverlay.addEventListener("click", e => { if (e.target === modalOverlay) hideModal(); });
modalInput.addEventListener("keydown", e => {
  if (e.key === "Enter")  modalCreate.click();
  if (e.key === "Escape") hideModal();
});

function showModal(fromSlash) {
  modalInput.value = "";
  modalOverlay.style.display = "flex";
  setTimeout(() => modalInput.focus(), 50);
}

function hideModal() {
  modalOverlay.style.display = "none";
  pendingPageBlock = null;
}

modalCreate.addEventListener("click", async () => {
  const name = modalInput.value.trim().replace(/[^\w\s\-]/g, "").trim();
  if (!name) return;
  hideModal();

  const res  = await fetch("/api/new-page", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const data = await res.json();
  if (!data.success) { showToast("Could not create page", "error"); return; }

  addPageToSidebar(data.name, data.url);
  showToast(`Page "${data.name}" created`, "success");

  // If triggered from slash command, set block raw to page link and commit immediately
  if (pendingPageBlock) {
    const id = pendingPageBlock;
    pendingPageBlock = null;
    const block = blocks.find(b => b.id === id);
    if (block) block.raw = `[[${data.name}]]`;
    // Commit: render the block as a page-link button right away
    activeId = id;
    commitActive();
    scheduleSave();
  }
});

function addPageToSidebar(name, url) {
  const list = document.getElementById("pageList");
  if (list.querySelector(`[data-page="${CSS.escape(name)}"]`)) return;
  const li = document.createElement("li");
  li.className = "page-item";
  li.dataset.page = name;
  li.innerHTML = `<a href="${url}"><span class="page-icon">◻</span><span class="page-label">${name}</span></a>
    <button class="delete-page-btn" data-page="${name}" title="Delete">×</button>`;
  li.querySelector(".delete-page-btn").addEventListener("click", deletePage);
  list.appendChild(li);
}

// ── Delete page ────────────────────────────────────────────
document.querySelectorAll(".delete-page-btn").forEach(b => b.addEventListener("click", deletePage));

async function deletePage(e) {
  const name = e.target.dataset.page;
  if (!confirm(`Delete "${name}"?`)) return;
  const res = await fetch(`/api/delete/${encodeURIComponent(name)}`, { method: "DELETE" });
  const data = await res.json();
  if (data.success) {
    document.querySelector(`.page-item[data-page="${CSS.escape(name)}"]`)?.remove();
    showToast(`"${name}" deleted`, "success");
    if (window.PAGE_NAME === name) window.location.href = "/";
  }
}

// ── Toast ──────────────────────────────────────────────────
function showToast(msg, type = "success") {
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity = "0"; t.style.transition = "opacity 0.3s"; }, 2000);
  setTimeout(() => t.remove(), 2400);
}

// Close slash menu on outside click
document.addEventListener("mousedown", e => {
  if (slashOpen && !slashMenu.contains(e.target)) closeSlashMenu();
});

// ── Boot ───────────────────────────────────────────────────
init();
