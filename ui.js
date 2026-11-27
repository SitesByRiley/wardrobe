export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export const dot = (hex) => {
  const d = el('span', { className: 'dot' });
  d.style.background = hex;
  return d;
};

export function chip(text, pressed, onClick, swatch) {
  const b = el('button', { type: 'button', className: 'chip', onclick: onClick });
  b.setAttribute('aria-pressed', pressed);
  if (swatch) b.append(dot(swatch));
  b.append(text);
  return b;
}

export function picture(item) {
  if (item.photo) return el('img', { src: item.photo, alt: '' });
  const blank = el('span', { className: 'noPhoto' });
  blank.style.background = item.color;
  return blank;
}

let flashTimer;
export function flash(text) {
  const node = $('flash');
  // An open dialog covers the page, so the message has to live inside it.
  (document.querySelector('dialog[open]') ?? document.body).append(node);
  node.hidden = true;
  void node.offsetWidth; // restarts the animation on back-to-back saves
  node.textContent = `✓ ${text}`;
  node.hidden = false;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { node.hidden = true; }, 1400);
}
