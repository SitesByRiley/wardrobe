// Pure data rules. No DOM or storage, so the outfit generator can reuse them.
export const TYPES = { top: 'Top', bottom: 'Bottom', shoes: 'Shoes', outer: 'Outer layer', accessory: 'Accessory' };
export const OCCASIONS = { casual: 'Casual', work: 'Work', out: 'Going out', gym: 'Gym' };
export const WARMTH = { 1: 'Light', 2: 'Medium', 3: 'Warm' };
export const FAMILIES = {
  black: '#111111', white: '#f5f5f5', grey: '#888888', navy: '#1f2a4d', denim: '#4f6d8f',
  beige: '#cdbb98', brown: '#6b4a30', red: '#c0392b', orange: '#e67e22', yellow: '#e8c52f',
  green: '#3e8e52', teal: '#238b8b', blue: '#2f6fd0', purple: '#7b4fb0', pink: '#df6fa0',
};

export const STYLES = {
  top: { plain: 'Plain', polo: 'Polo', graphic: 'Graphic', buttonup: 'Button-up', singlet: 'Singlet' },
  bottom: { pants: 'Long pants', jeans: 'Jeans', trackies: 'Trackies', shorts: 'Shorts' },
  shoes: { sneakers: 'Sneakers', boots: 'Boots', dress: 'Dress shoes', sport: 'Sports shoes', slides: 'Slides or thongs' },
  outer: { hoodie: 'Hoodie', jumper: 'Jumper', jacket: 'Jacket' },
  accessory: { hat: 'Hat', belt: 'Belt', jewellery: 'Jewellery', bag: 'Bag', other: 'Other' },
};
const NOUNS = {
  top: { plain: 'tee', graphic: 'graphic tee', buttonup: 'button-up' },
  bottom: { pants: 'pants' },
  shoes: { dress: 'dress shoes', sport: 'sports shoes', slides: 'slides' },
  accessory: { other: 'accessory' },
};

export const hasWarmth = (type) => type !== 'shoes';
// Plain and graphic tops already say whether they're patterned.
export const impliedPattern = (type, style) =>
  type !== 'top' ? null : style === 'plain' ? 'plain' : style === 'graphic' ? 'patterned' : null;

export const label = (family) => family[0].toUpperCase() + family.slice(1);

export function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min;
  const l = (max + min) / 2;
  if (!chroma) return { h: 0, s: 0, l, chroma };
  const s = chroma / (1 - Math.abs(2 * l - 1));
  let h = max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l, chroma };
}

// A first guess only. Denim is never guessed because it overlaps blue and navy.
export function guessFamily(hex) {
  const { h, s, l, chroma } = hexToHsl(hex);
  if (l < 0.15) return 'black';
  if (chroma < 0.1) return l > 0.8 ? 'white' : l < 0.25 ? 'black' : 'grey';
  if (h >= 200 && h < 255 && l < 0.32) return 'navy';
  if (h >= 20 && h < 55 && l >= 0.5 && s < 0.6) return 'beige';
  if (h >= 10 && h < 45 && l < 0.45) return 'brown';
  if (h < 15 || h >= 345) return 'red';
  if (h < 40) return 'orange';
  if (h < 65) return 'yellow';
  if (h < 165) return 'green';
  if (h < 195) return 'teal';
  if (h < 255) return 'blue';
  if (h < 300) return 'purple';
  return 'pink';
}

export function displayName(item) {
  if (item.name) return item.name;
  const noun = item.style
    ? NOUNS[item.type]?.[item.style] ?? STYLES[item.type][item.style].toLowerCase()
    : TYPES[item.type].toLowerCase();
  return `${label(item.family)} ${noun}`;
}

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const has = (obj, key) => Object.hasOwn(obj, key);

// Returns a clean copy of an item, or throws. Used for both the form and imports.
export function validateItem(raw) {
  const fail = (what) => { throw new Error(`Invalid item: ${what}`); };
  if (!raw || typeof raw !== 'object') fail('not an object');
  if (typeof raw.id !== 'string' || !raw.id) fail('id');
  if (!has(TYPES, raw.type)) fail('type');
  if (!isHex(raw.color) || !has(FAMILIES, raw.family)) fail('colour');
  const second = raw.color2 != null;
  if (second && (!isHex(raw.color2) || !has(FAMILIES, raw.family2))) fail('second colour');
  if (!['plain', 'patterned'].includes(raw.pattern)) fail('pattern');
  if (!Array.isArray(raw.occasions) || !raw.occasions.length || !raw.occasions.every((o) => has(OCCASIONS, o))) fail('occasions');
  if (hasWarmth(raw.type) && !has(WARMTH, raw.warmth)) fail('warmth');
  // Optional so items saved before styles existed still load and import.
  const style = raw.style ?? null;
  if (style !== null && !has(STYLES[raw.type], style)) fail('style');
  if (typeof raw.photo !== 'string' || (raw.photo && !raw.photo.startsWith('data:image/'))) fail('photo');
  if (!Number.isFinite(raw.createdAt) || !Number.isFinite(raw.updatedAt)) fail('dates');
  return {
    id: raw.id, name: String(raw.name ?? '').trim().slice(0, 60), type: raw.type, style,
    color: raw.color, family: raw.family,
    color2: second ? raw.color2 : null, family2: second ? raw.family2 : null,
    pattern: impliedPattern(raw.type, style) ?? raw.pattern, occasions: [...new Set(raw.occasions)],
    warmth: hasWarmth(raw.type) ? Number(raw.warmth) : null,
    available: raw.available !== false, photo: raw.photo,
    createdAt: raw.createdAt, updatedAt: raw.updatedAt,
  };
}

export function validateOutfit(raw) {
  const text = (v) => typeof v === 'string' && v;
  if (!raw || !['id', 'top', 'bottom', 'shoes'].every((k) => text(raw[k]))
    || !has(OCCASIONS, raw.occasion) || !Number.isFinite(raw.createdAt)) {
    throw new Error('Invalid saved outfit');
  }
  const { id, top, bottom, shoes, occasion, createdAt } = raw;
  return { id, top, bottom, shoes, occasion, createdAt };
}
