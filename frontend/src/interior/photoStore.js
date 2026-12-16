// Фото комнат для «Редизайна интерьера» лежат в IndexedDB браузера: в localStorage они не помещаются.
// Ключ — «<id проекта>:<кадр>». Если IndexedDB недоступен (приватный режим), фото живут до закрытия вкладки.

const DB_NAME = 'qazgost_redesign';
const STORE = 'photos';
const memory = new Map();
let dbPromise = null;

function open() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
  }
  return dbPromise;
}

function run(mode, work) {
  return open().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, mode);
        const out = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(out && 'result' in out ? out.result : true);
        tx.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      } catch { resolve(null); }
    });
  });
}

/** Сохраняет фото. true — легло в IndexedDB, false — только в память вкладки. */
export async function putPhoto(key, dataUrl) {
  memory.set(key, dataUrl);
  return (await run('readwrite', (s) => s.put(dataUrl, key))) !== null;
}

export async function deletePhoto(key) {
  memory.delete(key);
  await run('readwrite', (s) => s.delete(key));
}

/** Все фото проекта: { кадр: dataUrl }. */
export async function loadPhotos(projectId) {
  const prefix = `${projectId}:`;
  const out = {};
  memory.forEach((v, k) => { if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v; });
  const range = typeof IDBKeyRange !== 'undefined' ? IDBKeyRange.bound(prefix, `${prefix}￿`) : null;
  const keys = range ? await run('readonly', (s) => s.getAllKeys(range)) : null;
  const vals = range ? await run('readonly', (s) => s.getAll(range)) : null;
  if (Array.isArray(keys) && Array.isArray(vals)) keys.forEach((k, i) => { out[String(k).slice(prefix.length)] = vals[i]; });
  return out;
}

export async function deleteProjectPhotos(projectId) {
  const prefix = `${projectId}:`;
  [...memory.keys()].forEach((k) => { if (k.startsWith(prefix)) memory.delete(k); });
  if (typeof IDBKeyRange === 'undefined') return;
  await run('readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, `${prefix}￿`)));
}

/** Удаляет фото проектов, которых больше нет (брошенные черновики). keep — id, которые нужно оставить. */
export async function pruneOrphans(keep) {
  const keys = await run('readonly', (s) => s.getAllKeys());
  if (!Array.isArray(keys)) return;
  const ids = new Set(keep);
  const dead = keys.filter((k) => !ids.has(String(k).split(':')[0]));
  if (dead.length) await run('readwrite', (s) => { dead.forEach((k) => s.delete(k)); return null; });
}
