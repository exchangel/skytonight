// small helpers. the pages are template strings, so every text from outside has to go through esc()

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  if (value == null) return '';
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export const $ = (selector, root = document) => root.querySelector(selector);

export function setHtml(el, html) {
  if (el) el.innerHTML = html;
}

// one listener for all elements with data-action
export function delegate(root, eventName, handlers) {
  root.addEventListener(eventName, (event) => {
    const el = event.target.closest('[data-action]');
    if (!el || !root.contains(el)) return;
    const handler = handlers[el.dataset.action];
    if (handler) handler(el, event);
  });
}

// a sign as well, for people who cannot tell the colours apart
export const STATUS_SYMBOL = { good: '✓', ok: '~', bad: '✕', none: '?' };

export function toast(message) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2600);
}
