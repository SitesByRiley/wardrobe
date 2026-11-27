import { TYPES, OCCASIONS, WARMTH, FAMILIES, label, guessFamily, displayName, validateItem } from './model.js';
import { allItems, saveItem, saveItems, deleteItem } from './db.js';
import { makeBackup, readBackup, newerThan } from './backup.js';

const $ = (id) => document.getElementById(id);
const MAX_PHOTO = 800;

let items = [];
let filter = { type: null, family: null };
let draft = null;
let busy = false;
let photoJob = 0;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const dot = (hex) => {
  const d = el('span', { className: 'dot' });
  d.style.background = hex;
  return d;
};

function chip(text, pressed, onClick, swatch) {
  const b = el('button', { type: 'button', className: 'chip', onclick: onClick });
  b.setAttribute('aria-pressed', pressed);
  if (swatch) b.append(dot(swatch));
  b.append(text);
  return b;
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2500);
}

// ---------- Wardrobe ----------

function render() {
  const families = Object.keys(FAMILIES).filter((f) => items.some((i) => i.family === f || i.family2 === f));
  if (filter.family && !families.includes(filter.family)) filter.family = null;

  const filterChips = (key, options) => [
    chip(key === 'type' ? 'All types' : 'All colours', !filter[key], () => { filter[key] = null; render(); }),
    ...options.map(([value, text, swatch]) =>
      chip(text, filter[key] === value, () => { filter[key] = value; render(); }, swatch)),
  ];
  $('typeFilters').replaceChildren(...filterChips('type', Object.entries(TYPES)));
  $('colourFilters').replaceChildren(...filterChips('family', families.map((f) => [f, label(f), FAMILIES[f]])));

  const shown = items
    .filter((i) => !filter.type || i.type === filter.type)
    .filter((i) => !filter.family || i.family === filter.family || i.family2 === filter.family)
    .sort((a, b) => b.createdAt - a.createdAt);

  $('count').textContent = !items.length ? 'Nothing here yet. Add your first item.'
    : `${shown.length} of ${items.length} item${items.length === 1 ? '' : 's'}`;

  $('grid').replaceChildren(...shown.map((item) => {
    let picture;
    if (item.photo) {
      picture = el('img', { src: item.photo, alt: '' });
    } else {
      picture = el('span', { className: 'noPhoto' });
      picture.style.background = item.color;
    }
    const text = displayName(item) + (item.available ? '' : ' (unavailable)');
    return el('button', {
      type: 'button',
      className: `card${item.available ? '' : ' unavailable'}`,
      onclick: () => openEditor(item),
    }, picture, el('span', { className: 'info' }, dot(item.color), el('span', { textContent: text })));
  }));
}

// ---------- Editor ----------

function blankItem(previous) {
  return {
    id: null, name: '', type: previous?.type ?? 'top', color: '#808080', family: 'grey',
    color2: null, family2: null, pattern: 'plain', occasions: [...(previous?.occasions ?? ['casual'])],
    warmth: previous?.warmth ?? 1, available: true, photo: '',
  };
}

function renderChoices() {
  const group = (target, options, isOn, choose) => {
    $(target).replaceChildren(...Object.entries(options).map(([value, text]) =>
      chip(text, isOn(value), () => { choose(value); renderChoices(); })));
  };
  group('typeField', TYPES, (v) => draft.type === v, (v) => { draft.type = v; });
  group('occasionField', OCCASIONS, (v) => draft.occasions.includes(v), (v) => {
    draft.occasions = draft.occasions.includes(v)
      ? draft.occasions.filter((o) => o !== v) : [...draft.occasions, v];
  });
  group('warmthField', WARMTH, (v) => draft.warmth === Number(v), (v) => { draft.warmth = Number(v); });
}

function openEditor(item, previous) {
  photoJob++;
  draft = item ? structuredClone(item) : blankItem(previous);
  $('editorTitle').textContent = item ? 'Edit item' : 'Add item';
  $('deleteBtn').hidden = !item;
  $('formError').textContent = '';
  $('photoInput').value = '';
  $('name').value = draft.name;
  $('pattern').value = draft.pattern;
  $('available').checked = draft.available;
  $('color').value = draft.color;
  $('family').value = draft.family;
  $('hasColor2').checked = draft.color2 !== null;
  $('color2Row').hidden = draft.color2 === null;
  $('color2').value = draft.color2 ?? '#ffffff';
  $('family2').value = draft.family2 ?? 'white';
  document.querySelector('input[name=target][value=color]').checked = true;
  renderChoices();
  showPreview(draft.photo).catch(() => { $('formError').textContent = 'Could not show the saved photo.'; });
  if (!$('editor').open) $('editor').showModal();
  $('editor').scrollTop = 0;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image. Try a JPEG or PNG.'));
    img.src = src;
  });
}

async function showPreview(src) {
  const job = photoJob;
  const canvas = $('preview');
  canvas.hidden = true;
  $('pickHint').hidden = true;
  if (!src) return;
  const img = await loadImage(src);
  if (job !== photoJob) return;
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
  canvas.hidden = false;
  $('pickHint').hidden = false;
}

// Median of a small square, which ignores creases and specks better than one pixel.
function sampleColour(x, y, radius) {
  const canvas = $('preview');
  const left = Math.max(0, Math.round(x - radius)), top = Math.max(0, Math.round(y - radius));
  const w = Math.max(1, Math.min(canvas.width - left, radius * 2));
  const h = Math.max(1, Math.min(canvas.height - top, radius * 2));
  const data = canvas.getContext('2d').getImageData(left, top, w, h).data;
  const channel = (offset) => {
    const values = [];
    for (let i = offset; i < data.length; i += 4) values.push(data[i]);
    values.sort((a, b) => a - b);
    return values[values.length >> 1].toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function setColour(key, hex) {
  const familyKey = key === 'color' ? 'family' : 'family2';
  $(key).value = hex;
  $(familyKey).value = guessFamily(hex);
}

$('photoInput').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const job = ++photoJob;
  const target = draft;
  const url = URL.createObjectURL(file);
  busy = true;
  $('formError').textContent = '';
  try {
    const img = await loadImage(url);
    if (job !== photoJob) return;
    const scale = Math.min(1, MAX_PHOTO / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = el('canvas', {
      width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale),
    });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // transparent PNGs would otherwise turn black as JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    target.photo = canvas.toDataURL('image/jpeg', 0.8);
    await showPreview(target.photo);
    if (job !== photoJob) return;
    const p = $('preview');
    setColour('color', sampleColour(p.width / 2, p.height / 2, Math.round(Math.min(p.width, p.height) * 0.1)));
  } catch (error) {
    $('formError').textContent = error.message;
  } finally {
    URL.revokeObjectURL(url);
    if (job === photoJob) busy = false;
  }
};

$('preview').onclick = (event) => {
  const canvas = $('preview');
  const box = canvas.getBoundingClientRect();
  const x = (event.clientX - box.left) * (canvas.width / box.width);
  const y = (event.clientY - box.top) * (canvas.height / box.height);
  setColour(document.querySelector('input[name=target]:checked').value, sampleColour(x, y, 6));
};

$('color').oninput = () => setColour('color', $('color').value);
$('color2').oninput = () => setColour('color2', $('color2').value);
$('hasColor2').onchange = () => {
  const on = $('hasColor2').checked;
  $('color2Row').hidden = !on;
  document.querySelector(`input[name=target][value=${on ? 'color2' : 'color'}]`).checked = true;
};

let saving = false;
$('form').onsubmit = async (event) => {
  event.preventDefault();
  if (saving) return;
  if (busy) { $('formError').textContent = 'Still processing the photo.'; return; }
  if (!draft.occasions.length) { $('formError').textContent = 'Pick at least one occasion.'; return; }
  const another = event.submitter?.value === 'another';
  const second = $('hasColor2').checked;
  const now = Date.now();
  saving = true;
  try {
    const item = validateItem({
      ...draft,
      id: draft.id ?? (crypto.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`),
      name: $('name').value, pattern: $('pattern').value, available: $('available').checked,
      color: $('color').value, family: $('family').value,
      color2: second ? $('color2').value : null, family2: second ? $('family2').value : null,
      createdAt: draft.createdAt ?? now, updatedAt: now,
    });
    await saveItem(item);
    items = [...items.filter((i) => i.id !== item.id), item];
    render();
    toast('Saved');
    if (another) {
      openEditor(null, item);
      $('editorTitle').textContent = 'Saved. Add next'; // the toast sits behind the dialog
    } else {
      $('editor').close();
    }
  } catch (error) {
    $('formError').textContent = `Not saved. ${error?.message ?? 'Storage may be full.'}`;
  } finally {
    saving = false;
  }
};

$('deleteBtn').onclick = async () => {
  if (!confirm('Delete this item?')) return;
  try {
    await deleteItem(draft.id);
    items = items.filter((i) => i.id !== draft.id);
    render();
    $('editor').close();
  } catch {
    $('formError').textContent = 'Could not delete the item.';
  }
};

$('editor').onclose = () => { photoJob++; busy = false; };

// ---------- Backup ----------

function readSetting(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeSetting(key, value) { try { localStorage.setItem(key, value); } catch { /* optional */ } }

function showLastBackup() {
  const when = Number(readSetting('lastBackup'));
  $('lastBackup').textContent = when
    ? `Last export: ${new Date(when).toLocaleDateString('en-AU')}` : 'No export recorded yet.';
}

$('backupBtn').onclick = () => { $('backupError').textContent = ''; showLastBackup(); $('backup').showModal(); };

$('exportBtn').onclick = async () => {
  $('backupError').textContent = '';
  if (!items.length) { $('backupError').textContent = 'Nothing to export yet.'; return; }
  const day = new Date().toLocaleDateString('en-CA');
  const file = new File([makeBackup(items)], `wardrobe-${day}.json`, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      const url = URL.createObjectURL(file);
      el('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    writeSetting('lastBackup', Date.now());
    showLastBackup();
  } catch (error) {
    if (error.name !== 'AbortError') $('backupError').textContent = 'Export failed.';
  }
};

$('importInput').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $('backupError').textContent = '';
  try {
    const changes = newerThan(readBackup(await file.text()), await allItems());
    await saveItems(changes);
    items = await allItems();
    render();
    $('backup').close();
    toast(`Imported ${changes.length} item${changes.length === 1 ? '' : 's'}`);
  } catch (error) {
    $('backupError').textContent = error?.message ?? 'Import failed.';
  } finally {
    event.target.value = '';
  }
};

// ---------- Start ----------

for (const select of [$('family'), $('family2')]) {
  select.append(...Object.keys(FAMILIES).map((f) => el('option', { value: f, textContent: label(f) })));
}
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
$('addBtn').onclick = () => openEditor(null);

try {
  items = await allItems();
  render();
} catch {
  $('count').textContent = 'Could not open storage. Private browsing can cause this.';
  $('addBtn').disabled = true;
}

navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register('sw.js').catch((e) => console.warn('Offline mode unavailable', e));
