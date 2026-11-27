import { OCCASIONS, TYPES, displayName, validateOutfit } from './model.js';
import { SLOTS, generate, scoreOutfit, outfitKey, pool } from './generator.js';
import { allOutfits, saveOutfit, deleteOutfit } from './db.js';
import { $, el, chip, picture, flash } from './ui.js';

const HISTORY = 12;

let items = [];
let saved = [];
let occasion = 'casual';
let current = null; // { top, bottom, shoes } as item ids
let locks = {};
let history = [];
let note = '';

const find = (id) => items.find((i) => i.id === id);
const resolve = (ids) => {
  const entries = SLOTS.map((s) => [s, find(ids[s])]);
  return entries.every(([, item]) => item) ? Object.fromEntries(entries) : null;
};

function roll() {
  const result = generate(items, occasion, { locks, avoid: history });
  if (result.missing) {
    current = null;
    note = '';
  } else {
    current = Object.fromEntries(SLOTS.map((s) => [s, result.outfit[s].id]));
    history = [...history, outfitKey(result.outfit)].slice(-HISTORY);
    note = result.repeat
      ? (Object.keys(locks).length === SLOTS.length ? 'Everything is locked. Unlock a piece to reroll.' : 'This is the only combination.')
      : '';
  }
  render();
}

function reset() {
  current = null;
  locks = {};
  history = [];
  note = '';
}

function render() {
  $('todayOccasions').replaceChildren(...Object.entries(OCCASIONS).map(([value, text]) =>
    chip(text, occasion === value, () => { if (occasion !== value) { occasion = value; reset(); render(); } })));

  const outfit = current && resolve(current);
  const missing = SLOTS.filter((s) => !pool(items, s, occasion).length);

  $('outfit').replaceChildren(...(outfit ? SLOTS.map((slot) => {
    const item = outfit[slot];
    const locked = locks[slot] === item.id;
    const button = chip(locked ? 'Locked' : 'Lock', locked, () => {
      if (locked) delete locks[slot]; else locks[slot] = item.id;
      note = '';
      render();
    });
    return el('div', { className: 'piece' }, picture(item),
      el('span', { textContent: displayName(item) }), button);
  }) : []));

  let message = '';
  if (!outfit) {
    message = missing.length
      ? `For ${OCCASIONS[occasion].toLowerCase()}, you need an available ${missing.map((s) => TYPES[s].toLowerCase()).join(' and ')}.`
      : 'Pick an occasion and generate.';
  }
  const result = outfit && scoreOutfit(SLOTS.map((s) => outfit[s]));
  $('reason').textContent = outfit
    ? `${result.score < 50 ? 'Weak match: ' : ''}${result.reason}.${note ? ` ${note}` : ''}` : message;

  $('generateBtn').textContent = outfit ? 'Reroll' : 'Generate';
  $('generateBtn').disabled = !outfit && missing.length > 0;
  $('saveOutfitBtn').hidden = !outfit;
  const isSaved = outfit && saved.some((o) => o.id === outfitKey(outfit));
  $('saveOutfitBtn').disabled = isSaved;
  $('saveOutfitBtn').textContent = isSaved ? 'Saved' : 'Save outfit';

  renderSaved();
}

function renderSaved() {
  const rows = [...saved].sort((a, b) => b.createdAt - a.createdAt).flatMap((record) => {
    const outfit = resolve(record);
    if (!outfit) return [];
    const names = SLOTS.map((s) => displayName(outfit[s])).join(', ');
    const unavailable = SLOTS.some((s) => !outfit[s].available);
    const open = el('button', {
      type: 'button', className: 'savedOpen',
      onclick: () => {
        reset();
        occasion = record.occasion;
        current = Object.fromEntries(SLOTS.map((s) => [s, record[s]]));
        history = [record.id];
        render();
        scrollTo({ top: 0 });
      },
    }, ...SLOTS.map((s) => picture(outfit[s])),
    el('span', { textContent: OCCASIONS[record.occasion] + (unavailable ? ' (item unavailable)' : '') }));
    open.setAttribute('aria-label', `Show ${names}`);
    const remove = el('button', {
      type: 'button', textContent: 'Remove',
      onclick: async () => {
        if (!confirm('Remove this saved outfit?')) return;
        try {
          await deleteOutfit(record.id);
          saved = saved.filter((o) => o.id !== record.id);
          render();
        } catch { $('reason').textContent = 'Could not remove that outfit.'; }
      },
    });
    return [el('div', { className: 'savedRow' }, open, remove)];
  });
  $('savedTitle').hidden = !rows.length;
  $('saved').replaceChildren(...rows);
}

export async function refreshToday(latest) {
  items = latest;
  saved = await allOutfits();
  // Forget anything that points at a deleted, unavailable or re-tagged item.
  for (const slot of SLOTS) {
    if (locks[slot] && !pool(items, slot, occasion).some((i) => i.id === locks[slot])) delete locks[slot];
  }
  if (current && !SLOTS.every((s) => pool(items, s, occasion).some((i) => i.id === current[s]))) current = null;
  render();
}

$('generateBtn').onclick = roll;
$('saveOutfitBtn').onclick = async () => {
  const outfit = current && resolve(current);
  if (!outfit) return;
  try {
    const record = validateOutfit({ ...current, id: outfitKey(outfit), occasion, createdAt: Date.now() });
    await saveOutfit(record);
    saved = [...saved.filter((o) => o.id !== record.id), record];
    render();
    flash('Outfit saved');
  } catch { $('reason').textContent = 'Not saved. Storage may be full.'; }
};
