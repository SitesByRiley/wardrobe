// Pure outfit logic. These are style heuristics, tune the numbers to taste.
import { label } from './model.js';

export const SLOTS = ['top', 'bottom', 'shoes'];

const HUES = { red: 0, orange: 30, yellow: 55, green: 130, teal: 180, blue: 220, purple: 275, pink: 325 };
const LIGHTNESS = { black: 0, navy: 1, brown: 1, denim: 2, grey: 2, beige: 3, white: 4 };
const isNeutral = (family) => !Object.hasOwn(HUES, family);
const distance = (a, b) => {
  const d = Math.abs(HUES[a] - HUES[b]);
  return Math.min(d, 360 - d);
};
const clashes = (a, b) => distance(a, b) > 60 && distance(a, b) < 150;

function mainColours(pieces) {
  const mains = pieces.map((p) => p.family);
  const colours = [...new Set(mains.filter((f) => !isNeutral(f)))];

  if (!colours.length) {
    const [top, bottom] = [LIGHTNESS[mains[0]], LIGHTNESS[mains[1]]];
    return Math.abs(top - bottom) >= 2
      ? [78, 'All neutrals with light and dark contrast']
      : [70, 'All neutrals'];
  }
  if (colours.length === 1) {
    const [c] = colours;
    return mains.filter((f) => f === c).length === 1
      ? [85, `Neutrals with ${c} as the one colour`]
      : [74, `Built around ${c}`];
  }
  if (colours.length === 2) {
    const [a, b] = colours;
    const pair = `${label(a)} and ${b}`;
    if (distance(a, b) <= 60) return [72, `${pair} are neighbouring colours`];
    if (distance(a, b) >= 150) {
      return [mains.some(isNeutral) ? 70 : 62, `${pair} are opposite colours`];
    }
    return [35, `${pair} is a risky pairing`];
  }
  return [20, 'Three competing colours'];
}

export function scoreOutfit(pieces) {
  let [score, reason] = mainColours(pieces);
  const notes = [reason];

  // An accent that repeats a colour on another piece ties the outfit together.
  const echoed = new Set();
  for (const piece of pieces) {
    const accent = piece.family2;
    if (!accent || accent === piece.family) continue;
    const others = pieces.filter((p) => p !== piece);
    const match = others.find((p) => p.family === accent || p.family2 === accent);
    if (match) {
      if (!echoed.has(accent)) notes.push(`${accent} is picked up on the ${match.type === 'shoes' ? 'shoes' : match.type}`);
      echoed.add(accent);
    } else if (!isNeutral(accent) && others.some((p) => !isNeutral(p.family) && clashes(accent, p.family))) {
      score -= 8;
      notes.push(`the ${accent} accent competes a bit`);
    }
  }
  score += Math.min(echoed.size, 2) * 7;

  if (pieces.filter((p) => p.pattern === 'patterned').length > 1) {
    score -= 20;
    notes.push('more than one patterned piece');
  }
  return { score, reason: notes.join(', ') };
}

export const outfitKey = (outfit) => SLOTS.map((s) => outfit[s].id).join('|');

export const pool = (items, slot, occasion) =>
  items.filter((i) => i.type === slot && i.available && i.occasions.includes(occasion));

/**
 * locks maps a slot to an item id. avoid is a list of recently shown outfit keys.
 * Returns { missing } when a slot is empty, otherwise { outfit, score, reason, repeat }.
 */
export function generate(items, occasion, { locks = {}, avoid = [], random = Math.random } = {}) {
  const pools = SLOTS.map((slot) => {
    const options = pool(items, slot, occasion);
    return locks[slot] ? options.filter((i) => i.id === locks[slot]) : options;
  });
  const missing = SLOTS.filter((_, i) => !pools[i].length);
  if (missing.length) return { missing };

  const all = [];
  for (const top of pools[0]) {
    for (const bottom of pools[1]) {
      for (const shoes of pools[2]) {
        const outfit = { top, bottom, shoes };
        all.push({ outfit, key: outfitKey(outfit), ...scoreOutfit([top, bottom, shoes]) });
      }
    }
  }

  // Prefer unseen outfits. Once they run out, only refuse to repeat the one on screen.
  let fresh = all.filter((c) => !avoid.includes(c.key));
  if (!fresh.length) fresh = all.filter((c) => c.key !== avoid.at(-1));
  const repeat = !fresh.length;
  if (repeat) fresh = all;

  // Drop clearly worse options, then pick randomly with better scores more likely.
  const best = Math.max(...fresh.map((c) => c.score));
  const good = fresh.filter((c) => c.score >= best - 25);
  const weights = good.map((c) => Math.exp((c.score - best) / 10));
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  const index = weights.findIndex((w) => (roll -= w) < 0);
  const { outfit, score, reason } = good[index < 0 ? good.length - 1 : index];
  return { outfit, score, reason, repeat };
}
