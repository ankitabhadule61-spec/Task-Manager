/* Toasts, overlays/modals, confirm dialog and the click-action registry */
import { esc, icon } from './util.js';

export const actions = {};            // name -> (el, event) => void   (used with data-action="name")
export const registerActions = (o) => Object.assign(actions, o);

export function toast(message, type = 'ok', action) {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : ''}`;
  el.innerHTML = `<span>${esc(message)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { action.fn(); el.remove(); };
    el.appendChild(b);
  }
  host.appendChild(el);
  setTimeout(() => el.remove(), action ? 6000 : 3200);
}

const stack = [];
export function openOverlay(html, { kind = 'center', onClose } = {}) {
  const el = document.createElement('div');
  el.className = `overlay ${kind === 'center' ? 'center' : ''}`;
  el.innerHTML = html;
  el.addEventListener('mousedown', (e) => { if (e.target === el) api.close(); });
  document.body.appendChild(el);
  const api = {
    el,
    close() {
      const i = stack.indexOf(api);
      if (i === -1) return;
      stack.splice(i, 1);
      el.remove();
      if (onClose) onClose();
    },
  };
  stack.push(api);
  return api;
}
export const closeTopOverlay = () => { const top = stack[stack.length - 1]; if (top) { top.close(); return true; } return false; };
export const hasOverlay = () => stack.length > 0;

export function confirmDialog({ title, text, ok = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const o = openOverlay(`
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head"><h3>${esc(title)}</h3></div>
        <div class="modal-body"><p class="muted" style="margin:0">${esc(text || '')}</p></div>
        <div class="modal-foot"><button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button></div>
      </div>`, { onClose: () => { if (!done) resolve(false); } });
    o.el.querySelector('[data-no]').onclick = () => o.close();
    o.el.querySelector('[data-yes]').onclick = () => { done = true; o.close(); resolve(true); };
    o.el.querySelector('[data-yes]').focus();
  });
}

export const closeBtn = (attr = 'data-close') => `<button class="icon-btn" ${attr} aria-label="Close">${icon('x')}</button>`;
