/* ---------- state ---------- */
const LISTS = [
  { id: "todo",    title: "کارهای باقی‌مانده" },
  { id: "doing",   title: "در حال انجام" },
  { id: "done",    title: "انجام شده" },
];

let me = null;            // { id, name, role }
let cards = [];           // from server
let users = [];           // [{id, name, role}]
let searchTerm = "";
let filterUser = "";
let editingId = null;     // card id in modal, null = new

const $ = (id) => document.getElementById(id);
const esc = (s) => (s || "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const fa = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);

async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch("/api" + path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    throw new Error(
      "اتصال به سرور برقرار نشد.\n" +
      "اگر صفحه را مستقیم از فایل باز کرده‌اید، باید برنامه با سرور اجرا شود:\n" +
      "در پوشه برنامه دستور  python server.py  را اجرا کنید و سپس آدرس  http://localhost:8000  را باز کنید."
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "خطا در ارتباط با سرور");
  return data;
}

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.add("hidden"), 2200);
}

/* ---------- auth ---------- */
let authMode = "login";

function setAuthMode(m) {
  authMode = m;
  $("tabLogin").classList.toggle("active", m === "login");
  $("tabRegister").classList.toggle("active", m === "register");
  $("authSubmit").textContent = m === "login" ? "ورود" : "ثبت‌نام";
  $("authError").classList.add("hidden");
}
$("tabLogin").onclick = () => setAuthMode("login");
$("tabRegister").onclick = () => setAuthMode("register");

$("authSubmit").onclick = async () => {
  const name = $("authName").value.trim();
  const pass = $("authPass").value;
  if (!name || !pass) return authError("نام و رمز را وارد کنید");
  try {
    const data = await api(authMode === "login" ? "/login" : "/register", {
      method: "POST", body: { name, pass },
    });
    localStorage.setItem("boardUser", JSON.stringify(data.user));
    enterApp(data.user);
  } catch (e) {
    authError(e.message);
  }
};
$("authPass").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("authSubmit").click();
});

function authError(msg) {
  const el = $("authError");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function enterApp(user) {
  me = user;
  $("authScreen").classList.add("hidden");
  $("appScreen").classList.remove("hidden");
  $("welcomeName").textContent = `خوش آمدید، ${user.name}`;
  loadAll();
}

$("logoutBtn").onclick = () => {
  localStorage.removeItem("boardUser");
  location.reload();
};

/* ---------- data ---------- */
async function loadAll() {
  try {
    const [u, c] = await Promise.all([api("/users"), api("/cards")]);
    users = u.users;
    cards = c.cards;
    fillAssignee();
    fillFilter();
    render();
  } catch (e) {
    showToast(e.message);
  }
}

function fillAssignee() {
  $("mAssignee").innerHTML =
    `<option value="">— نامشخص —</option>` +
    users.map((u) => `<option value="${esc(u.name)}">${esc(u.name)}</option>`).join("");
}

function fillFilter() {
  $("filterUser").innerHTML =
    `<option value="">همه اعضا</option>` +
    users.map((u) => `<option value="${esc(u.name)}">${esc(u.name)}</option>`).join("");
  $("filterUser").value = filterUser;
}

/* ---------- board render ---------- */
function visibleCards(listId) {
  return cards.filter((c) => {
    if (c.list_id !== listId) return false;
    if (filterUser && c.assignee !== filterUser) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const hay = `${c.title} ${c.client} ${c.desc} ${c.material} ${c.print_method} ${c.assignee}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function dueState(due, done) {
  if (!due || done) return "";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const d = new Date(due + "T00:00:00");
  const diff = Math.ceil((d - today) / 86400000);
  return diff < 0 ? "overdue" : diff <= 2 ? "soon" : "";
}
function dueLabel(due) {
  if (!due) return "";
  const d = new Date(due + "T00:00:00");
  try {
    return fa(new Intl.DateTimeFormat("fa-IR-u-nu-latn", { calendar: "persian", year: "numeric", month: "numeric", day: "numeric" }).format(d).replace(/\//g, "/"));
  } catch (e) {
    return fa(`${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`);
  }
}

function render() {
  const board = $("board");
  board.innerHTML = "";
  LISTS.forEach((list) => board.appendChild(buildList(list)));
}

function buildList(list) {
  const el = document.createElement("section");
  el.className = "list";
  el.dataset.listId = list.id;
  const items = visibleCards(list.id);
  el.innerHTML = `
    <div class="list-head">
      <span class="list-title">${list.title}</span>
      <span class="list-count">${fa(items.length)}</span>
    </div>
    <div class="list-cards"></div>
    <button class="add-card-btn">+ افزودن کار</button>
  `;
  const wrap = el.querySelector(".list-cards");
  if (items.length === 0) {
    wrap.innerHTML = `<div class="empty-hint">${searchTerm || filterUser ? "موردی مطابق فیلتر نیست" : "کارت را اینجا رها کنید"}</div>`;
  } else {
    items.forEach((c) => wrap.appendChild(buildCard(c)));
  }
  el.querySelector(".add-card-btn").onclick = () => openModal(null, list.id);

  el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("drag-over"); });
  el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("drag-over"); });
  el.addEventListener("drop", (e) => {
    e.preventDefault();
    el.classList.remove("drag-over");
    const id = e.dataTransfer.getData("text/plain");
    moveCard(parseInt(id, 10), list.id);
  });
  return el;
}

function buildCard(c) {
  const el = document.createElement("article");
  el.className = "card" + (c.done ? " done" : "");
  el.draggable = true;
  el.dataset.cardId = c.id;
  const badges = [
    c.client ? `<span class="badge client">👤 ${esc(c.client)}</span>` : "",
    c.assignee ? `<span class="badge assignee">🛠 ${esc(c.assignee)}</span>` : "",
    c.material ? `<span class="badge">${esc(c.material)}</span>` : "",
    c.size ? `<span class="badge">${esc(c.size)}</span>` : "",
    c.due ? `<span class="badge due ${dueState(c.due, c.done)}">⏰ ${dueLabel(c.due)}</span>` : "",
    (c.desc || "").trim() ? `<span class="badge">📝 توضیحات</span>` : "",
  ].filter(Boolean).join("");
  el.innerHTML = `
    <div class="card-top">
      <div class="card-title">${esc(c.title)}</div>
      <button class="check-toggle" title="علامت انجام‌شده">✓</button>
    </div>
    ${badges ? `<div class="card-meta">${badges}</div>` : ""}
  `;
  el.querySelector(".check-toggle").onclick = async (e) => {
    e.stopPropagation();
    const target = c.done ? "todo" : "done";
    try {
      const data = await api(`/cards/${c.id}`, { method: "PUT", body: { done: !c.done, list_id: target } });
      Object.assign(c, data.card);
      render();
      showToast(c.done ? "انجام شد ✅" : "برگشت به کارهای باقی‌مانده");
    } catch (e2) { showToast(e2.message); }
  };
  el.onclick = () => openModal(c.id);
  el.addEventListener("dragstart", (e) => {
    e.dataTransfer.setData("text/plain", c.id);
    e.dataTransfer.effectAllowed = "move";
    el.classList.add("dragging");
  });
  el.addEventListener("dragend", () => el.classList.remove("dragging"));
  return el;
}

async function moveCard(id, listId) {
  const c = cards.find((x) => x.id === id);
  if (!c || (c.list_id === listId && !["todo", "done"].includes(listId))) return;
  try {
    const body = { list_id: listId };
    if (listId === "done") body.done = 1;
    if (["todo", "doing"].includes(listId) && c.done) body.done = 0;
    const data = await api(`/cards/${id}`, { method: "PUT", body });
    Object.assign(c, data.card);
    render();
    if (listId === "done") showToast("انجام شد ✅");
  } catch (e) { showToast(e.message); }
}

/* ---------- card modal ---------- */
function openModal(cardId, presetList = "todo") {
  editingId = cardId;
  const c = cardId ? cards.find((x) => x.id === cardId) : null;
  $("modalTitle").textContent = c ? "ویرایش کار" : "کار جدید";
  $("mTitle").value = c ? c.title : "";
  $("mClient").value = c ? c.client : "";
  $("mDesc").value = c ? c.desc : "";
  $("mSize").value = c ? c.size : "";
  $("mMaterial").value = c ? c.material : "";
  $("mPrint").value = c ? c.print_method : "";
  $("mAssignee").value = c ? (c.assignee || "") : me.name;
  $("mDue").value = c ? c.due : "";
  $("deleteCard").style.display = c ? "" : "none";
  $("cardModal").classList.remove("hidden");
  $("mTitle").focus();
  $("cardModal").dataset.listId = c ? c.list_id : presetList;
}

function closeModal() {
  $("cardModal").classList.add("hidden");
  editingId = null;
}

$("saveCard").onclick = async () => {
  const title = $("mTitle").value.trim();
  if (!title) return showToast("عنوان الزامی است");
  const body = {
    title,
    client: $("mClient").value.trim(),
    desc: $("mDesc").value.trim(),
    size: $("mSize").value.trim(),
    material: $("mMaterial").value.trim(),
    print_method: $("mPrint").value.trim(),
    assignee: $("mAssignee").value,
    due: $("mDue").value,
    list_id: $("cardModal").dataset.listId,
    created_by: me.name,
  };
  try {
    if (editingId) {
      const data = await api(`/cards/${editingId}`, { method: "PUT", body });
      const i = cards.findIndex((x) => x.id === editingId);
      cards[i] = data.card;
    } else {
      const data = await api("/cards", { method: "POST", body });
      cards.push(data.card);
    }
    render(); closeModal();
    showToast("ذخیره شد");
  } catch (e) { showToast(e.message); }
};

$("deleteCard").onclick = async () => {
  if (!editingId || !confirm("این کار حذف شود؟")) return;
  try {
    await api(`/cards/${editingId}`, { method: "DELETE" });
    cards = cards.filter((x) => x.id !== editingId);
    render(); closeModal();
    showToast("حذف شد");
  } catch (e) { showToast(e.message); }
};

$("closeModal").onclick = closeModal;
$("cancelModal").onclick = closeModal;
$("cardModal").addEventListener("click", (e) => { if (e.target === $("cardModal")) closeModal(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeModal(); $("statsPanel").classList.add("hidden"); }
});

/* ---------- search & filter ---------- */
$("searchInput").addEventListener("input", (e) => { searchTerm = e.target.value.trim(); render(); });
$("filterUser").addEventListener("change", (e) => { filterUser = e.target.value; render(); });

/* ---------- team stats ---------- */
$("statsBtn").onclick = async () => {
  try {
    const data = await api("/stats");
    const rows = data.stats.map((s) => `
      <tr>
        <td>${esc(s.name)}</td>
        <td class="num-done">${fa(s.done)}</td>
        <td class="num-todo">${fa(s.todo)}</td>
      </tr>`).join("");
    $("statsTable").innerHTML = `
      <table class="stats-table">
        <thead><tr><th>عضو تیم</th><th>انجام‌شده</th><th>باقی‌مانده</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
    $("statsPanel").classList.remove("hidden");
  } catch (e) { showToast(e.message); }
};
$("closeStats").onclick = () => $("statsPanel").classList.add("hidden");
$("statsPanel").addEventListener("click", (e) => {
  if (e.target === $("statsPanel")) $("statsPanel").classList.add("hidden");
});

/* ---------- boot ---------- */
const saved = localStorage.getItem("boardUser");
if (saved) {
  try { enterApp(JSON.parse(saved)); } catch (e) { localStorage.removeItem("boardUser"); }
}
