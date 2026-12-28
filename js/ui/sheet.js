// the panel from the bottom, in the middle on a wide screen. only one is open at a time

import { ICONS } from './icons.js';
import { t } from '../../core/i18n.js';

let current = null;

function root() {
  return document.getElementById('sheet-root');
}

function onKey(event) {
  if (event.key === 'Escape') closeSheet();
}

export function openSheet(html, { className = '', onClose = null } = {}) {
  // closes the one before, with its onClose
  closeSheet({ restoreFocus: false });
  const r = root();
  r.innerHTML = `
    <div class="sheet-backdrop" data-sheet-close></div>
    <div class="sheet ${className}" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <button class="icon-btn sheet-close" data-sheet-close aria-label="${t('common.close')}">${ICONS.close}</button>
      <div class="sheet-body">${html}</div>
    </div>`;
  r.classList.add('open');
  document.body.classList.add('sheet-open');
  current = { onClose, lastFocus: document.activeElement };
  r.querySelectorAll('[data-sheet-close]').forEach((el) => el.addEventListener('click', () => closeSheet()));
  document.addEventListener('keydown', onKey);
  r.querySelector('.sheet').focus({ preventScroll: true });
  return r.querySelector('.sheet-body');
}

// keeps the scroll position
export function updateSheet(html) {
  const body = root().querySelector('.sheet-body');
  if (body) body.innerHTML = html;
}

export function isSheetOpen() {
  return current !== null;
}

export function closeSheet({ restoreFocus = true } = {}) {
  if (!current) return;
  const { onClose, lastFocus } = current;
  current = null;
  const r = root();
  r.classList.remove('open');
  r.innerHTML = '';
  document.body.classList.remove('sheet-open');
  document.removeEventListener('keydown', onKey);
  if (restoreFocus && lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  if (onClose) onClose();
}
