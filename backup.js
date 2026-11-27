import { validateItem, validateOutfit } from './model.js';

const APP = 'riley-wardrobe';

export function makeBackup(items, outfits) {
  return JSON.stringify({ app: APP, version: 1, exportedAt: new Date().toISOString(), items, outfits });
}

// Validates the whole file before anything is written.
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
  if (data?.app !== APP || data.version !== 1 || !Array.isArray(data.items)) {
    throw new Error('That is not a wardrobe backup this version can read.');
  }
  const outfits = data.outfits ?? []; // older backups have none
  if (!Array.isArray(outfits)) throw new Error('The saved outfits in that file are damaged.');
  return { items: data.items.map(validateItem), outfits: outfits.map(validateOutfit) };
}

export function newerThan(incoming, existing) {
  const have = new Map(existing.map((i) => [i.id, i.updatedAt]));
  return incoming.filter((i) => !have.has(i.id) || i.updatedAt > have.get(i.id));
}
