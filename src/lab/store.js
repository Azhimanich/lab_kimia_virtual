// Persistence: everything lives in the browser's localStorage on the user's own device.
// Nothing is sent to a server. Keys are namespaced with "labkimia:".
const NS = 'labkimia:';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(NS + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value));
  } catch {
    /* storage full or disabled (private mode): the app keeps working without saving */
  }
}

/** All saved entries whose key starts with `prefix`, as [key, value] pairs. */
export function entries(prefix) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(NS + prefix)) out.push([k.slice(NS.length), JSON.parse(localStorage.getItem(k))]);
    }
  } catch { /* ignore */ }
  return out;
}

export function remove(key) {
  try { localStorage.removeItem(NS + key); } catch { /* ignore */ }
}

/** Trigger a file download of `text` (used for CSV export). */
export function download(filename, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
