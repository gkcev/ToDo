const STATUSES = ['Yapılacak', 'Devam ediyor', 'Beklemede', 'Tamamlandı'];
const PRIORITIES = ['Yüksek', 'Orta', 'Düşük'];
const prioRank = (t) => { const i = PRIORITIES.indexOf(t.priority); return i < 0 ? 1 : i; }; // eski görevler: Orta

let data = { tasks: [], notes: [], meetings: [], links: [] };
let taskFilter = 'all';
let selectedNoteId = null;
let selectedMeetingId = null;
let editingLinkId = null;
let saveTimer = null;
let toastTimer = null;
let dragTaskId = null;
const openTaskNotes = new Set(); // bu oturumda notu açık bırakılan görevler

const $ = (id) => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nowIso = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (iso) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
const fmtDate = (iso) => new Date(iso).toLocaleDateString('tr-TR');
const norm = (s) => (s || '').toLocaleLowerCase('tr');
const searchQuery = (id) => norm($(id).value.trim());
const matches = (q, ...fields) => !q || fields.some((f) => norm(f).includes(q));

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

function save(savedLabelId) {
  clearTimeout(saveTimer);
  if (savedLabelId) $(savedLabelId).textContent = 'Kaydediliyor…';
  saveTimer = setTimeout(async () => {
    await window.store.save(data);
    for (const id of ['note-saved', 'meeting-saved']) {
      if ($(id).textContent) $(id).textContent = 'Kaydedildi';
    }
  }, 300);
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
}

function autosize(t) {
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 'px';
}

function updateBadges() {
  const open = data.tasks.filter((t) => t.status !== 'Tamamlandı').length;
  $('badge-tasks').textContent = open || '';
  $('badge-notes').textContent = data.notes.length || '';
}

/* ---------- Biçimli görünüm (basit markdown) ---------- */
const URL_RE = /(https?:\/\/[^\s)]+)/;

function inline(text) {
  const frag = document.createDocumentFragment();
  // **kalın**, `kod` ve linkleri ayır; geri kalanı düz metin
  for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/)) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) frag.append(el('strong', { textContent: part.slice(2, -2) }));
    else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) frag.append(el('code', { textContent: part.slice(1, -1) }));
    else if (URL_RE.test(part) && part.match(URL_RE)[0] === part) {
      const a = el('a', { textContent: part, href: part });
      a.addEventListener('click', (e) => { e.preventDefault(); window.store.openUrl(part); });
      frag.append(a);
    } else frag.append(part);
  }
  return frag;
}

const indentOf = (s) => s.match(/^[\t ]*/)[0].replace(/\t/g, '    ').length;
const LIST_RE = /^([\t ]*)([-*•◦▪]|\d+[.)]?)[\t ]+(.*)$/;
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

function renderMarkdown(src, box) {
  box.innerHTML = '';
  const lines = (src || '').replace(/\r/g, '').split('\n');
  let stack = []; // açık listeler: {indent, list}
  const closeLists = () => { stack = []; };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { closeLists(); continue; }

    let m;
    if ((m = t.match(/^(#{1,3})\s+(.*)$/))) {
      closeLists();
      box.append(el('h' + (m[1].length + 1), {}, inline(m[2])));
      continue;
    }
    if (/^(-{3,}|_{3,}|\*{3,})$/.test(t)) { closeLists(); box.append(el('hr')); continue; }
    if (t.startsWith('|')) {
      closeLists();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++].trim());
      i--;
      const table = el('table');
      let header = true;
      for (const r of rows) {
        if (/^\|?[\s:|-]+\|?$/.test(r) && r.includes('-')) continue; // ayraç satırı
        const tr = el('tr');
        for (const c of splitRow(r)) tr.append(el(header ? 'th' : 'td', {}, inline(c)));
        (header ? table.createTHead() : (table.tBodies[0] || table.createTBody())).append(tr);
        header = false;
      }
      box.append(el('div', { className: 'table-wrap' }, table));
      continue;
    }
    if ((m = line.match(LIST_RE)) && (/^[-*•◦▪]$/.test(m[2]) || /^\d+[.)]$/.test(m[2]) || /\t/.test(line))) {
      const indent = indentOf(line) + (m[2] === '◦' || m[2] === '▪' ? 2 : 0);
      const ordered = /^\d/.test(m[2]);
      const tag = ordered ? 'ol' : 'ul';
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
      let top = stack[stack.length - 1];
      if (top && top.indent === indent && top.list.tagName.toLowerCase() !== tag) { stack.pop(); top = stack[stack.length - 1]; }
      if (!top || top.indent < indent) {
        const list = el(tag);
        if (ordered) list.start = parseInt(m[2], 10) || 1;
        const parentLi = top && top.list.lastElementChild;
        (parentLi || box).append(list);
        stack.push({ indent, list });
        top = stack[stack.length - 1];
      }
      top.list.append(el('li', {}, inline(m[3])));
      continue;
    }
    if (t.startsWith('>')) { closeLists(); box.append(el('blockquote', {}, inline(t.replace(/^>\s?/, '')))); continue; }
    closeLists();
    box.append(el('p', {}, inline(t)));
  }
  if (!box.childNodes.length) box.append(el('p', { className: 'muted', textContent: 'Boş. Yazmak için çift tıkla ya da Düzenle\'ye bas.' }));
}

/* Görüntüle / Düzenle anahtarı */
function makeModeToggle(viewId, textareaId, buttonId, getText) {
  const state = { editing: false };
  const apply = () => {
    $(viewId).classList.toggle('hidden', state.editing);
    $(textareaId).classList.toggle('hidden', !state.editing);
    $(buttonId).textContent = state.editing ? 'Görüntüle' : 'Düzenle';
    if (!state.editing) renderMarkdown(getText(), $(viewId));
  };
  const set = (editing) => { state.editing = editing; apply(); if (editing) $(textareaId).focus(); };
  $(buttonId).addEventListener('click', () => set(!state.editing));
  $(viewId).addEventListener('dblclick', () => set(true));
  // Farklı bir kayda geçerken: içerik varsa görünüm, boşsa düzenleme modu
  return (text) => { state.editing = !(text || '').trim(); apply(); };
}

/* ---------- Sekmeler ---------- */
function showView(name) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  if (name === 'tasks') document.querySelectorAll('.task-note').forEach(autosize);
}
document.querySelectorAll('.tab').forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));

/* ---------- Görevler ---------- */
$('task-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('task-title').value.trim();
  if (!title) return;
  data.tasks.unshift({ id: uid(), title, status: 'Yapılacak', priority: $('task-priority').value, note: '', createdAt: nowIso(), updatedAt: nowIso() });
  $('task-title').value = '';
  save();
  renderTasks();
});

$('task-filter').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  taskFilter = chip.dataset.filter;
  document.querySelectorAll('#task-filter .chip').forEach((c) => c.classList.toggle('active', c === chip));
  renderTasks();
});

function updateTask(task, fields) {
  Object.assign(task, fields, { updatedAt: nowIso() });
  save();
}

function taskToNote(task) {
  const note = { id: uid(), title: task.title, body: task.note || '', createdAt: task.createdAt, updatedAt: nowIso() };
  data.notes.unshift(note);
  data.tasks = data.tasks.filter((t) => t !== task);
  save();
  renderTasks();
  renderNotes();
  toast(`"${task.title}" Notlar'a taşındı`);
}

function moveTask(fromId, toId, after) {
  if (!fromId || fromId === toId) return;
  const from = data.tasks.findIndex((t) => t.id === fromId);
  if (from < 0) return;
  const [moved] = data.tasks.splice(from, 1);
  let to = data.tasks.findIndex((t) => t.id === toId);
  const target = data.tasks[to];
  if (target && prioRank(target) !== prioRank(moved)) {
    moved.priority = PRIORITIES[prioRank(target)];
    moved.updatedAt = nowIso();
    toast(`Öncelik: ${moved.priority}`);
  }
  if (to < 0) { data.tasks.splice(from, 0, moved); return; }
  if (after) to += 1;
  data.tasks.splice(to, 0, moved);
  save();
  renderTasks();
}

const isDone = (t) => t.status === 'Tamamlandı';

function renderTasks() {
  const list = $('task-list');
  list.innerHTML = '';
  updateBadges();

  const q = searchQuery('task-search');
  const visible = data.tasks
    .filter((t) => (taskFilter === 'all' || t.status === taskFilter) && matches(q, t.title, t.note))
    // Tamamlananlar en altta, sonra öncelik; sort kararlı: aynı grupta elle verilen sıra korunur
    .sort((a, b) => isDone(a) - isDone(b) || prioRank(a) - prioRank(b));
  const open = data.tasks.filter((t) => t.status !== 'Tamamlandı').length;
  $('task-count').textContent = q ? `${visible.length} sonuç` : `${open} açık · ${data.tasks.length} toplam`;

  if (!visible.length) {
    list.append(el('p', { className: 'muted empty', textContent: q ? 'Aramayla eşleşen görev yok.' : data.tasks.length ? 'Bu filtrede görev yok.' : 'Henüz görev yok. Yukarıdan ekleyebilirsin.' }));
    return;
  }

  for (const [i, task] of visible.entries()) {
    const li = el('li', { className: 'task' });
    li.dataset.status = task.status;
    li.dataset.priority = PRIORITIES[prioRank(task)];

    // Sürükle-bırak: yalnızca tutamaçtan tutunca sürüklenir (metin seçimi bozulmasın)
    const handle = el('span', { className: 'drag-handle', textContent: '⠿', title: 'Sürükleyerek sırasını değiştir' });
    handle.addEventListener('mousedown', () => { li.draggable = true; });
    handle.addEventListener('mouseup', () => { li.draggable = false; });
    li.addEventListener('dragstart', (e) => {
      dragTaskId = task.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', task.id);
      requestAnimationFrame(() => li.classList.add('dragging'));
    });
    li.addEventListener('dragend', () => {
      dragTaskId = null;
      li.draggable = false;
      document.querySelectorAll('.task').forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after'));
    });
    li.addEventListener('dragover', (e) => {
      if (!dragTaskId || dragTaskId === task.id) return;
      // Açık ve tamamlanan görevler ayrı gruplar; aralarında sürükleme olmaz
      const dragged = data.tasks.find((t) => t.id === dragTaskId);
      if (!dragged || isDone(dragged) !== isDone(task)) return;
      e.preventDefault();
      const r = li.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      li.classList.toggle('drop-after', after);
      li.classList.toggle('drop-before', !after);
    });
    li.addEventListener('dragleave', () => li.classList.remove('drop-before', 'drop-after'));
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      const after = li.classList.contains('drop-after');
      moveTask(dragTaskId, task.id, after);
    });

    const num = el('span', { className: 'task-num', textContent: `${i + 1}.` });

    // Kapalıyken "…" ile kısalan tek satır; tıklayınca tamamı görünen, düzenlenebilir kutu açılır.
    const titleText = el('div', { className: 'task-title', textContent: task.title, tabIndex: 0, title: 'Tamamını okumak veya düzenlemek için tıkla' });
    const title = el('textarea', { className: 'task-title-edit hidden', value: task.title, rows: 1 });
    const openTitle = () => {
      titleText.classList.add('hidden');
      title.classList.remove('hidden');
      title.focus();
      title.setSelectionRange(title.value.length, title.value.length);
    };
    titleText.addEventListener('click', openTitle);
    titleText.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); openTitle(); } });
    title.addEventListener('input', () => updateTask(task, { title: title.value.replace(/\s*\n\s*/g, ' ') }));
    title.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === 'Escape') && !e.isComposing) { e.preventDefault(); title.blur(); }
    });
    title.addEventListener('blur', () => {
      if (document.activeElement === title) return; // başka uygulamaya geçildi: açık kalsın
      title.value = titleText.textContent = task.title;
      title.classList.add('hidden');
      titleText.classList.remove('hidden');
    });

    const status = el('select', { className: 'status-pill', title: 'Durum' });
    for (const s of STATUSES) status.append(el('option', { value: s, textContent: s, selected: s === task.status }));
    status.addEventListener('change', () => {
      updateTask(task, { status: status.value });
      renderTasks();
    });

    const prio = el('select', { className: 'prio-pill', title: 'Öncelik (yüksekler otomatik en üstte)' });
    for (const p of PRIORITIES) prio.append(el('option', { value: p, textContent: p, selected: p === PRIORITIES[prioRank(task)] }));
    prio.addEventListener('change', () => {
      updateTask(task, { priority: prio.value });
      renderTasks();
    });

    const noteWrap = el('div', { className: 'task-note-wrap' });
    const note = el('textarea', { className: 'task-note', placeholder: 'Not yaz…', value: task.note || '', rows: 1 });
    const noteDate = el('span', { className: 'note-date' });
    const showNoteDate = () => { noteDate.textContent = task.note && (task.noteUpdatedAt || task.updatedAt) ? ` · ${fmt(task.noteUpdatedAt || task.updatedAt)}` : ''; };
    showNoteDate();
    noteWrap.append(el('div', { className: 'note-label' }, 'Not', noteDate), note);
    // Varsayılan: not gizli. Bu oturumda açılanlar yeniden çizimde açık kalır.
    const startOpen = openTaskNotes.has(task.id);
    noteWrap.classList.toggle('hidden', !startOpen);

    const closedLabel = () => (note.value ? 'Notu göster' : '+ Not');
    const noteBtn = el('button', { className: 'ghost', textContent: startOpen ? 'Notu gizle' : closedLabel(), title: 'Notu göster / gizle' });
    if (task.note) noteBtn.classList.add('has-note');
    noteBtn.addEventListener('click', () => {
      const hide = !noteWrap.classList.contains('hidden');
      noteWrap.classList.toggle('hidden', hide);
      if (hide) openTaskNotes.delete(task.id); else openTaskNotes.add(task.id);
      noteBtn.textContent = hide ? closedLabel() : 'Notu gizle';
      if (!hide) { autosize(note); note.focus(); }
    });
    note.addEventListener('input', () => {
      autosize(note);
      updateTask(task, { note: note.value, noteUpdatedAt: nowIso() });
      noteBtn.classList.toggle('has-note', !!note.value);
      showNoteDate();
    });

    const toNoteBtn = el('button', { className: 'ghost', textContent: 'Not\'a taşı', title: 'Bu bir görev değil, bilgi: Notlar sekmesine taşı' });
    toNoteBtn.addEventListener('click', () => taskToNote(task));

    const del = el('button', { className: 'ghost danger', textContent: 'Sil' });
    del.addEventListener('click', () => {
      if (!confirm(`"${task.title}" silinsin mi?`)) return;
      data.tasks = data.tasks.filter((t) => t !== task);
      save();
      renderTasks();
    });

    const head = el('div', { className: 'task-head' },
      handle, num, titleText, title, prio, status, el('div', { className: 'task-actions' }, noteBtn, toNoteBtn, del));
    const meta = el('div', { className: 'task-meta muted', textContent: `Oluşturuldu ${fmt(task.createdAt)} · Güncellendi ${fmt(task.updatedAt)}` });

    li.append(head, noteWrap, meta);
    list.append(li);
  }
  requestAnimationFrame(() => document.querySelectorAll('.task-note').forEach(autosize));
}

/* ---------- Notlar ---------- */
const currentNote = () => data.notes.find((n) => n.id === selectedNoteId);

$('note-new').addEventListener('click', () => {
  const n = { id: uid(), title: '', body: '', createdAt: nowIso(), updatedAt: nowIso() };
  data.notes.unshift(n);
  selectedNoteId = n.id;
  $('note-search').value = '';
  save();
  renderNotes();
  $('note-title').focus();
});

$('note-search').addEventListener('input', renderNoteList);

const resetNoteMode = makeModeToggle('note-view', 'note-body', 'note-mode', () => currentNote()?.body || '');

for (const [id, field] of [['note-title', 'title'], ['note-body', 'body']]) {
  $(id).addEventListener('input', () => {
    const n = currentNote();
    if (!n) return;
    n[field] = $(id).value;
    n.updatedAt = nowIso();
    showNoteMeta(n);
    save('note-saved');
    renderNoteList();
  });
}

$('note-to-task').addEventListener('click', () => {
  const n = currentNote();
  if (!n) return;
  data.tasks.unshift({ id: uid(), title: n.title || '(başlıksız)', status: 'Yapılacak', priority: 'Orta', note: n.body, createdAt: n.createdAt, updatedAt: nowIso() });
  data.notes = data.notes.filter((x) => x !== n);
  selectedNoteId = null;
  save();
  renderNotes();
  renderTasks();
  toast(`"${n.title || '(başlıksız)'}" Görevler'e taşındı`);
});

$('note-delete').addEventListener('click', () => {
  const n = currentNote();
  if (!n || !confirm(`"${n.title || '(başlıksız)'}" silinsin mi?`)) return;
  data.notes = data.notes.filter((x) => x !== n);
  selectedNoteId = null;
  save();
  renderNotes();
});

function renderNoteList() {
  const list = $('note-list');
  list.innerHTML = '';
  updateBadges();
  const q = searchQuery('note-search');
  const shown = data.notes.filter((n) => matches(q, n.title, n.body));
  if (!shown.length) {
    list.append(el('p', { className: 'muted', textContent: q ? 'Eşleşen not yok.' : 'Henüz not yok.' }));
    return;
  }
  for (const n of shown) {
    const firstLine = (n.body || '').split('\n').map((l) => l.replace(/^[\s#>*•◦-]+/, '').trim()).find(Boolean) || '';
    const li = el('li', {},
      el('span', { className: 'item-title', textContent: n.title || '(başlıksız)' }),
      el('span', { className: 'item-preview muted' },
        el('span', { className: 'item-date', textContent: n.updatedAt ? fmtDate(n.updatedAt) : '' }),
        firstLine ? ' · ' + firstLine : ''));
    li.classList.toggle('active', n.id === selectedNoteId);
    li.addEventListener('click', () => { selectedNoteId = n.id; renderNotes(); });
    list.append(li);
  }
}

function showNoteMeta(n) {
  const parts = [];
  if (n.createdAt) parts.push(`Oluşturuldu ${fmt(n.createdAt)}`);
  if (n.updatedAt) parts.push(`Güncellendi ${fmt(n.updatedAt)}`);
  $('note-meta').textContent = parts.join(' · ');
}

function renderNotes() {
  renderNoteList();
  const n = currentNote();
  document.querySelector('#note-editor .empty').classList.toggle('hidden', !!n);
  document.querySelector('#note-editor .editor-body').classList.toggle('hidden', !n);
  if (!n) return;
  $('note-title').value = n.title;
  $('note-body').value = n.body || '';
  $('note-saved').textContent = '';
  showNoteMeta(n);
  resetNoteMode(n.body);
}

/* ---------- Toplantı notları ---------- */
const currentMeeting = () => data.meetings.find((m) => m.id === selectedMeetingId);

$('meeting-new').addEventListener('click', () => {
  const m = { id: uid(), title: 'Yeni toplantı', date: today(), people: '', notes: '' };
  data.meetings.unshift(m);
  selectedMeetingId = m.id;
  save();
  renderMeetings();
  $('meeting-title').select();
});

for (const [id, field] of [
  ['meeting-title', 'title'],
  ['meeting-date', 'date'],
  ['meeting-people', 'people'],
]) {
  $(id).addEventListener('input', () => {
    const m = currentMeeting();
    if (!m) return;
    m[field] = $(id).value;
    save('meeting-saved');
    if (field === 'title' || field === 'date') renderMeetingList();
  });
}

/* ---------- Biçimli toplantı editörü ---------- */
// İçerik HTML olarak saklanır; yüklerken, kaydederken ve yapıştırırken yalnızca izinli
// etiketler/özellikler bırakılır (script, olay öznitelikleri vb. hiçbir zaman geçmez).
const RICH_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'BR', 'P', 'DIV', 'SPAN', 'FONT',
  'UL', 'OL', 'LI', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'CODE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'HR', 'A']);
const RICH_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'HEAD', 'TITLE', 'META',
  'LINK', 'IMG', 'PICTURE', 'VIDEO', 'AUDIO', 'CANVAS', 'SVG', 'MATH', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'FORM']);
const RICH_RENAME = { H1: 'H2', H5: 'H4', H6: 'H4' };
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i;
const STYLE_OK = {
  'background-color': (v) => COLOR_RE.test(v) && !/^rgba\([^)]*,\s*0\)$/.test(v),
  color: (v) => COLOR_RE.test(v),
};

// paste: dışarıdan gelen renk/boyutları at (koyu modda okunmaz olabiliyor), kalın/liste/başlık kalsın
function sanitizeRich(html, { paste = false } = {}) {
  const src = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html').body;
  const out = document.createElement('div');
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) { to.append(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = RICH_RENAME[n.tagName] || n.tagName.toUpperCase();
      if (RICH_DROP.has(tag)) continue;
      if (!RICH_TAGS.has(tag)) { walk(n, to); continue; } // bilinmeyen etiketi aç, içeriği kalsın
      const e = document.createElement(tag);
      if (tag === 'A') {
        const href = n.getAttribute('href') || '';
        if (/^https?:\/\//i.test(href)) e.setAttribute('href', href);
      }
      if (tag === 'FONT' && !paste) {
        const c = n.getAttribute('color'), s = n.getAttribute('size');
        if (c && COLOR_RE.test(c)) e.setAttribute('color', c);
        if (s && /^[1-7]$/.test(s)) e.setAttribute('size', s);
      }
      if ((tag === 'OL') && /^\d{1,4}$/.test(n.getAttribute('start') || '')) e.setAttribute('start', n.getAttribute('start'));
      if (!paste && n.style) {
        for (const [prop, ok] of Object.entries(STYLE_OK)) {
          const v = n.style.getPropertyValue(prop).trim();
          if (v && ok(v)) e.style.setProperty(prop, v);
        }
      }
      if (paste && n.style) { // Word/Outlook kalın-italiği stil olarak verir
        if (/^(bold|[6-9]00)$/.test(n.style.fontWeight) && tag === 'SPAN') { const b = document.createElement('B'); walk(n, b); to.append(b); continue; }
        if (n.style.fontStyle === 'italic' && tag === 'SPAN') { const i = document.createElement('I'); walk(n, i); to.append(i); continue; }
      }
      walk(n, e);
      if ((tag === 'SPAN' || tag === 'FONT') && !e.attributes.length) { to.append(...e.childNodes); continue; }
      to.append(e);
    }
  };
  walk(src, out);
  return out.innerHTML;
}

const rich = $('meeting-notes');
const RICH_COLORS = [['Varsayılan', ''], ['Kırmızı', '#e5484d'], ['Turuncu', '#f08c00'], ['Yeşil', '#30a46c'],
  ['Mavi', '#3b82f6'], ['Mor', '#8e4ec6'], ['Pembe', '#e93d82'], ['Gri', '#8b8d98']];
const RICH_MARKS = [['Vurgu yok', ''], ['Sarı', 'rgba(255, 200, 0, 0.35)'], ['Yeşil', 'rgba(48, 164, 108, 0.3)'],
  ['Mavi', 'rgba(59, 130, 246, 0.28)'], ['Pembe', 'rgba(233, 61, 130, 0.28)']];
const NO_COLOR = '#010203'; // "Varsayılan" için geçici işaret, hemen kaldırılır

function saveRich() {
  const m = currentMeeting();
  if (!m) return;
  m.html = sanitizeRich(rich.innerHTML);
  m.notes = rich.innerText.trim(); // arama ve eski sürümle uyum için düz metin
  save('meeting-saved');
}

function richCmd(cmd, value = null, css = false) {
  rich.focus();
  document.execCommand('styleWithCSS', false, css);
  document.execCommand(cmd, false, value);
  // "Varsayılan" rengi ve "Vurgu yok": işaret rengini temizle
  rich.querySelectorAll(`font[color="${NO_COLOR}"]`).forEach((f) => f.removeAttribute('color'));
  rich.querySelectorAll('[style]').forEach((x) => { if (/^(transparent|rgba\(0, 0, 0, 0\))$/.test(x.style.backgroundColor)) x.style.removeProperty('background-color'); });
  rich.querySelectorAll('font:not([color]):not([size]), span:not([style]), span[style=""]').forEach((x) => x.replaceWith(...x.childNodes));
  updateToolbar();
  saveRich();
}

const keepSelection = (b) => b.addEventListener('mousedown', (e) => e.preventDefault());
document.querySelectorAll('#meeting-toolbar .rt-btn').forEach((b) => {
  keepSelection(b);
  b.addEventListener('click', () => richCmd(b.dataset.cmd));
});
for (const [name, c] of RICH_COLORS) {
  const b = el('button', { className: 'rt-swatch' + (c ? '' : ' none'), title: name });
  b.style.setProperty('--sw', c || 'var(--text)');
  keepSelection(b);
  b.addEventListener('click', () => richCmd('foreColor', c || NO_COLOR));
  $('rt-colors').append(b);
}
for (const [name, c] of RICH_MARKS) {
  const b = el('button', { className: 'rt-swatch mark' + (c ? '' : ' none'), title: name });
  b.style.setProperty('--sw', c || 'transparent');
  keepSelection(b);
  b.addEventListener('click', () => richCmd('hiliteColor', c || 'transparent', true));
  $('rt-marks').append(b);
}
// Açılır listeler seçimi kaybettirir: odaklanmadan önce seçimi sakla, sonra geri koy
let savedRange = null;
const rememberRange = () => {
  const s = getSelection();
  if (s.rangeCount && rich.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange();
};
const restoreRange = () => {
  rich.focus();
  if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
};
for (const id of ['rt-block', 'rt-size']) $(id).addEventListener('mousedown', rememberRange);
$('rt-block').addEventListener('change', (e) => { restoreRange(); richCmd('formatBlock', e.target.value); });
$('rt-size').addEventListener('change', (e) => { restoreRange(); richCmd('fontSize', e.target.value); e.target.value = ''; });

function updateToolbar() {
  if (!rich.contains(getSelection().anchorNode)) return;
  document.querySelectorAll('#meeting-toolbar .rt-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.cmd !== 'removeFormat' && document.queryCommandState(b.dataset.cmd));
  });
  const block = (document.queryCommandValue('formatBlock') || '').toLowerCase();
  $('rt-block').value = ['h2', 'h3', 'h4'].includes(block) ? block : 'p';
}
document.addEventListener('selectionchange', () => { rememberRange(); updateToolbar(); });

rich.addEventListener('input', saveRich);
rich.addEventListener('paste', (e) => {
  const html = e.clipboardData.getData('text/html');
  e.preventDefault();
  if (html) document.execCommand('insertHTML', false, sanitizeRich(html, { paste: true }));
  else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
});
rich.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { // listede girinti
    e.preventDefault();
    document.execCommand(e.shiftKey ? 'outdent' : 'indent');
  }
});
// Linkler: ⌘ ile tıklayınca tarayıcıda açılır; düz tıklama düzenlemeye devam eder
rich.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  if (e.metaKey || e.ctrlKey) window.store.openUrl(a.getAttribute('href') || '');
});

function loadRich(m) {
  if (m.html != null) rich.innerHTML = sanitizeRich(m.html);
  else if ((m.notes || '').trim()) { // eski markdown notu: biçimli hale çevir
    renderMarkdown(m.notes, rich);
    rich.innerHTML = sanitizeRich(rich.innerHTML);
  } else rich.innerHTML = '';
}

$('meeting-delete').addEventListener('click', () => {
  const m = currentMeeting();
  if (!m || !confirm(`"${m.title}" silinsin mi?`)) return;
  data.meetings = data.meetings.filter((x) => x !== m);
  selectedMeetingId = null;
  save();
  renderMeetings();
});

function renderMeetingList() {
  const list = $('meeting-list');
  list.innerHTML = '';
  const q = searchQuery('meeting-search');
  const sorted = [...data.meetings]
    .filter((m) => matches(q, m.title, m.people, m.notes, m.date && fmtDate(m.date)))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (!sorted.length) {
    list.append(el('p', { className: 'muted', textContent: q ? 'Eşleşen toplantı yok.' : 'Henüz toplantı notu yok.' }));
    return;
  }
  for (const m of sorted) {
    const li = el('li', {},
      el('span', { className: 'item-title', textContent: m.title || '(başlıksız)' }),
      el('span', { className: 'item-preview muted', textContent: m.date ? fmtDate(m.date) : '' }));
    li.classList.toggle('active', m.id === selectedMeetingId);
    li.addEventListener('click', () => { selectedMeetingId = m.id; renderMeetings(); });
    list.append(li);
  }
}

function renderMeetings() {
  renderMeetingList();
  const m = currentMeeting();
  document.querySelector('#meeting-editor .empty').classList.toggle('hidden', !!m);
  document.querySelector('#meeting-editor .editor-body').classList.toggle('hidden', !m);
  if (!m) return;
  $('meeting-title').value = m.title;
  $('meeting-date').value = m.date || '';
  $('meeting-people').value = m.people || '';
  $('meeting-saved').textContent = '';
  loadRich(m);
}

/* ---------- Linkler ---------- */
function normalizeUrl(u) {
  u = u.trim();
  return /^https?:\/\//i.test(u) ? u : 'https://' + u;
}

$('link-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const url = $('link-url').value.trim();
  if (!url) return;
  const name = $('link-name').value.trim() || url;
  const existing = data.links.find((l) => l.id === editingLinkId);
  if (existing) Object.assign(existing, { name, url: normalizeUrl(url) });
  else data.links.push({ id: uid(), name, url: normalizeUrl(url) });
  editingLinkId = null;
  $('link-submit').textContent = 'Ekle';
  $('link-name').value = '';
  $('link-url').value = '';
  $('link-name').focus();
  save();
  renderLinks();
});

function renderLinks() {
  const list = $('link-list');
  list.innerHTML = '';
  if (!data.links.length) {
    list.append(el('p', { className: 'muted empty', textContent: 'Henüz link yok. Timesheet, SharePoint gibi linklerini yukarıdan ekle.' }));
    return;
  }
  const q = searchQuery('link-search');
  const shown = data.links.filter((l) => matches(q, l.name, l.url));
  if (!shown.length) {
    list.append(el('p', { className: 'muted empty', textContent: 'Aramayla eşleşen link yok.' }));
    return;
  }
  shown.forEach((link) => {
    const i = data.links.indexOf(link);
    const info = el('div', { className: 'link-info', title: 'Tarayıcıda aç' },
      el('span', { className: 'link-name', textContent: link.name }),
      el('span', { className: 'link-url muted', textContent: link.url }));
    info.addEventListener('click', () => window.store.openUrl(link.url));

    const mk = (label, fn, cls = 'ghost') => {
      const b = el('button', { className: cls, textContent: label });
      b.addEventListener('click', fn);
      return b;
    };
    const up = mk('↑', () => {
      if (i === 0) return;
      [data.links[i - 1], data.links[i]] = [data.links[i], data.links[i - 1]];
      save();
      renderLinks();
    });
    const edit = mk('Düzenle', () => {
      editingLinkId = link.id;
      $('link-name').value = link.name;
      $('link-url').value = link.url;
      $('link-submit').textContent = 'Kaydet';
      $('link-name').focus();
    });
    const del = mk('Sil', () => {
      if (!confirm(`"${link.name}" silinsin mi?`)) return;
      data.links = data.links.filter((l) => l !== link);
      save();
      renderLinks();
    }, 'ghost danger');

    list.append(el('li', { className: 'link' }, info, up, edit, del));
  });
}

/* ---------- Arama ---------- */
$('task-search').addEventListener('input', renderTasks);
$('meeting-search').addEventListener('input', renderMeetingList);
$('link-search').addEventListener('input', renderLinks);

const SEARCH_BY_VIEW = { tasks: 'task-search', notes: 'note-search', meetings: 'meeting-search', links: 'link-search' };
document.addEventListener('keydown', (e) => {
  const box = document.activeElement;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    const view = document.querySelector('.tab.active')?.dataset.view;
    const input = $(SEARCH_BY_VIEW[view]);
    if (input) { input.focus(); input.select(); }
  } else if (e.key === 'Escape' && box?.classList.contains('search') && box.value) {
    box.value = '';
    box.dispatchEvent(new Event('input'));
  }
});

/* ---------- Başlat ---------- */
(async () => {
  data = await window.store.load();
  data.tasks ||= [];
  data.notes ||= [];
  data.meetings ||= [];
  data.links ||= [];
  renderTasks();
  renderNotes();
  renderMeetings();
  renderLinks();
})();
