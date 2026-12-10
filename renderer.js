const STATUSES = ['Yapılacak', 'Devam ediyor', 'Beklemede', 'Tamamlandı'];

let data = { tasks: [], meetings: [] };
let selectedMeetingId = null;
let saveTimer = null;

const $ = (id) => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (iso) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await window.store.save(data);
    if (selectedMeetingId) $('meeting-saved').textContent = 'Kaydedildi';
  }, 300);
}

/* ---------- Sekmeler ---------- */
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.view').forEach((v) =>
      v.classList.toggle('active', v.id === 'view-' + btn.dataset.view)
    );
  });
});

/* ---------- Görevler ---------- */
$('task-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('task-title').value.trim();
  if (!title) return;
  data.tasks.unshift({
    id: uid(),
    title,
    status: 'Yapılacak',
    note: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  $('task-title').value = '';
  save();
  renderTasks();
});

$('task-filter').addEventListener('change', renderTasks);

function updateTask(task, fields) {
  Object.assign(task, fields, { updatedAt: new Date().toISOString() });
  save();
}

function renderTasks() {
  const filter = $('task-filter').value;
  const list = $('task-list');
  list.innerHTML = '';

  const visible = data.tasks.filter((t) => filter === 'all' || t.status === filter);
  const open = data.tasks.filter((t) => t.status !== 'Tamamlandı').length;
  $('task-count').textContent = `${open} açık / ${data.tasks.length} toplam`;

  for (const task of visible) {
    const li = document.createElement('li');
    li.className = 'task';
    li.dataset.status = task.status;

    const head = document.createElement('div');
    head.className = 'task-head';

    const title = document.createElement('input');
    title.className = 'task-title';
    title.value = task.title;
    title.addEventListener('input', () => updateTask(task, { title: title.value }));

    const status = document.createElement('select');
    for (const s of STATUSES) {
      const o = document.createElement('option');
      o.value = o.textContent = s;
      if (s === task.status) o.selected = true;
      status.appendChild(o);
    }
    status.addEventListener('change', () => {
      updateTask(task, { status: status.value });
      renderTasks();
    });

    const noteBtn = document.createElement('button');
    noteBtn.textContent = task.note ? 'Not ●' : 'Not';

    const del = document.createElement('button');
    del.textContent = 'Sil';
    del.className = 'danger';
    del.addEventListener('click', () => {
      if (!confirm(`"${task.title}" silinsin mi?`)) return;
      data.tasks = data.tasks.filter((t) => t !== task);
      save();
      renderTasks();
    });

    head.append(title, status, noteBtn, del);

    const note = document.createElement('textarea');
    note.className = 'task-note';
    note.placeholder = 'Bu görevle ilgili not…';
    note.value = task.note || '';
    note.classList.toggle('hidden', !task.note);
    note.addEventListener('input', () => {
      updateTask(task, { note: note.value });
      noteBtn.textContent = note.value ? 'Not ●' : 'Not';
    });
    noteBtn.addEventListener('click', () => {
      note.classList.toggle('hidden');
      if (!note.classList.contains('hidden')) note.focus();
    });

    const meta = document.createElement('div');
    meta.className = 'task-meta muted';
    meta.textContent = `Oluşturuldu: ${fmt(task.createdAt)} · Güncellendi: ${fmt(task.updatedAt)}`;

    li.append(head, note, meta);
    list.appendChild(li);
  }
}

/* ---------- Toplantı notları ---------- */
$('meeting-new').addEventListener('click', () => {
  const m = { id: uid(), title: 'Yeni toplantı', date: today(), people: '', notes: '' };
  data.meetings.unshift(m);
  selectedMeetingId = m.id;
  save();
  renderMeetings();
  $('meeting-title').select();
});

function currentMeeting() {
  return data.meetings.find((m) => m.id === selectedMeetingId);
}

for (const [id, field] of [
  ['meeting-title', 'title'],
  ['meeting-date', 'date'],
  ['meeting-people', 'people'],
  ['meeting-notes', 'notes'],
]) {
  $(id).addEventListener('input', () => {
    const m = currentMeeting();
    if (!m) return;
    m[field] = $(id).value;
    $('meeting-saved').textContent = 'Kaydediliyor…';
    save();
    if (field === 'title' || field === 'date') renderMeetingList();
  });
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
  const sorted = [...data.meetings].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  for (const m of sorted) {
    const li = document.createElement('li');
    li.classList.toggle('active', m.id === selectedMeetingId);
    li.textContent = m.title || '(başlıksız)';
    const d = document.createElement('span');
    d.className = 'muted';
    d.textContent = m.date ? new Date(m.date).toLocaleDateString('tr-TR') : '';
    li.appendChild(d);
    li.addEventListener('click', () => {
      selectedMeetingId = m.id;
      renderMeetings();
    });
    list.appendChild(li);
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
  $('meeting-notes').value = m.notes || '';
  $('meeting-saved').textContent = '';
}

/* ---------- Linkler ---------- */
function normalizeUrl(u) {
  u = u.trim();
  return /^https?:\/\//i.test(u) ? u : 'https://' + u;
}

let editingLinkId = null;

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
    list.innerHTML = '<p class="muted empty">Henüz link yok. Timesheet, SharePoint gibi linklerini yukarıdan ekle.</p>';
    return;
  }
  data.links.forEach((link, i) => {
    const li = document.createElement('li');
    li.className = 'link';

    const info = document.createElement('div');
    info.className = 'link-info';
    info.title = 'Tarayıcıda aç';
    const name = document.createElement('span');
    name.className = 'link-name';
    name.textContent = link.name;
    const url = document.createElement('span');
    url.className = 'link-url muted';
    url.textContent = link.url;
    info.append(name, url);
    info.addEventListener('click', () => window.store.openUrl(link.url));

    const mk = (label, fn, cls) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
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
    }, 'danger');

    li.append(info, up, edit, del);
    list.appendChild(li);
  });
}

/* ---------- Başlat ---------- */
(async () => {
  data = await window.store.load();
  data.tasks ||= [];
  data.meetings ||= [];
  data.links ||= [];
  renderTasks();
  renderMeetings();
  renderLinks();
})();
