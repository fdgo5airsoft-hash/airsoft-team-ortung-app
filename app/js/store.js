let db;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('airsoft-mesh', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (s, mode, f) => {
  const t = (await open()).transaction(s, mode), q = f(t.objectStore(s));
  return new Promise((ok, no) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
};
export const get = (s, k) => run(s, 'readonly', o => o.get(k)).catch(() => undefined);
export const put = (s, k, v) => run(s, 'readwrite', o => o.put(v, k));
export const del = (s, k) => run(s, 'readwrite', o => o.delete(k)).catch(() => {});
export const clear = s => run(s, 'readwrite', o => o.clear()).catch(() => {});
export const count = s => run(s, 'readonly', o => o.count()).catch(() => 0);
export const local = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem('am.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('am.' + k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};
