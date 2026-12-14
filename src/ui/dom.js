export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');
export const parseNum = s => {
  const v = parseFloat(String(s ?? '').trim().replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let toastHost;
export function toast(msg, type = 'info', ms = 4500) {
  if (!toastHost) {
    toastHost = h('<div class="toasts" role="status" aria-live="polite"></div>');
    document.body.appendChild(toastHost);
  }
  const t = h(`<div class="toast toast-${type}"></div>`);
  t.innerHTML = msg;
  toastHost.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

/**
 * Simple modal. actions: [{ label, primary, onClick }] — onClick returning false keeps it open.
 * Returns { el, close }.
 */
export function modal({ title, body, actions = [{ label: 'Tutup', primary: true }], onClose }) {
  const el = h(`<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head"><h3></h3><button class="icon-btn" data-x aria-label="Tutup">✕</button></div>
      <div class="modal-body"></div><div class="modal-actions"></div></div></div>`);
  el.querySelector('h3').textContent = title;
  const bodyEl = el.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  el.querySelector('[data-x]').onclick = close;
  el.addEventListener('pointerdown', e => { if (e.target === el) close(); });
  const bar = el.querySelector('.modal-actions');
  for (const a of actions) {
    const b = h(`<button class="btn ${a.primary ? 'btn-primary' : ''}"></button>`);
    b.textContent = a.label;
    b.onclick = () => { if (a.onClick?.() !== false) close(); };
    bar.appendChild(b);
  }
  document.body.appendChild(el);
  setTimeout(() => (el.querySelector('input,select') || el.querySelector('.btn-primary'))?.focus(), 30);
  return { el, close };
}
