// Проекты модуля «Строительство зданий и сооружений» на сервере (/api/v1/vip/*).
// Ведут администратор и менеджер; наблюдатель (user.observer) только читает. Остальным сервер отвечает 403.
import { authHeaders, jsonAuthHeaders } from './platformUtils';

// На сайте адреса относительные. В мобильном приложении сервер другой: его адрес задаётся при сборке (VITE_API_HOST).
const HOST = ((typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_HOST) || '').replace(/\/+$/, '');
const BASE = `${HOST}/api/v1/vip`;
/** Адрес загруженного файла (фото, видео, документа): в приложении к нему добавляется адрес сервера */
export const fileUrl = (u) => (HOST && typeof u === 'string' && u.startsWith('/uploads/') ? HOST + u : u);
export const apiHost = () => HOST;

// ── Офлайн-кэш и очередь синхронизации проектов строительства ──
const K_LIST = 'qazgost_vip_projects_cache';
const K_PROJ_PREFIX = 'qazgost_vip_project_data:';
const K_OUTBOX = 'qazgost_vip_outbox';

const vipListeners = new Set();
let vipSyncState = { online: true, pending: 0, syncing: false, lastOk: null };

function readJson(k, fb) {
  try {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : fb;
  } catch { return fb; }
}
function writeJson(k, v) {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch { return false; }
}

function loadOutbox() {
  const arr = readJson(K_OUTBOX, []);
  return Array.isArray(arr) ? arr : [];
}
function saveOutbox(arr) {
  writeJson(K_OUTBOX, arr);
  emitVipState({ pending: arr.length });
}
function emitVipState(patch = {}) {
  vipSyncState = { ...vipSyncState, ...patch, pending: patch.pending ?? loadOutbox().length };
  vipListeners.forEach((fn) => fn(vipSyncState));
}
export function onVipSyncState(fn) {
  vipListeners.add(fn);
  fn({ ...vipSyncState, pending: loadOutbox().length });
  return () => vipListeners.delete(fn);
}
export function pendingVipCount() {
  return loadOutbox().length;
}
export function hasPendingVipSave(id) {
  return loadOutbox().some((x) => x.id === id && (x.op === 'save' || x.op === 'create'));
}

function cacheProjectSnapshot(id, record) {
  if (!id || !record) return;
  writeJson(`${K_PROJ_PREFIX}${id}`, {
    id,
    version: record.version ?? 0,
    updatedAt: record.updatedAt || new Date().toISOString(),
    data: record.data,
  });
}
function readCachedProject(id) {
  return readJson(`${K_PROJ_PREFIX}${id}`, null);
}
function removeCachedProject(id) {
  writeJson(`${K_PROJ_PREFIX}${id}`, null);
}
function summarizeProject(id, data, extra = {}) {
  return {
    id,
    name: (data && data.name) || 'Без названия',
    object: (data && data.object) || '',
    works: ((data && data.works) || []).length,
    staff: ((data && data.staff) || []).length,
    equipment: ((data && data.equipment) || []).length,
    updatedAt: extra.updatedAt || new Date().toISOString(),
    ...extra,
  };
}
function updateCachedListWith(id, data, deleted = false) {
  const cur = readJson(K_LIST, []);
  const next = Array.isArray(cur) ? cur.filter((x) => x.id !== id) : [];
  if (!deleted && data) next.unshift(summarizeProject(id, data));
  writeJson(K_LIST, next);
}

/** Накладывает несинхронизированные локальные изменения из очереди на список проектов. */
function applyOutboxToList(serverList) {
  const outbox = loadOutbox();
  if (!outbox.length) return serverList;
  const deleted = new Set(outbox.filter((x) => x.op === 'delete').map((x) => x.id));
  const byId = new Map();
  for (const item of serverList) {
    if (!deleted.has(item.id)) byId.set(item.id, { ...item });
  }
  for (const op of outbox) {
    if (op.op === 'create' || op.op === 'save') {
      const prev = byId.get(op.id) || {};
      byId.set(op.id, { ...prev, ...summarizeProject(op.id, op.data, { _dirty: true }) });
    }
  }
  return Array.from(byId.values());
}

/** Сохраняет правки проекта локально в кэш и ставит в очередь синхронизации. */
export function queueProjectSave(id, version, data) {
  const cached = readCachedProject(id);
  const useVersion = version ?? (cached ? cached.version : 0);
  cacheProjectSnapshot(id, { version: useVersion, data, updatedAt: new Date().toISOString() });
  updateCachedListWith(id, data, false);

  const outbox = loadOutbox();
  const createIdx = outbox.findIndex((x) => x.op === 'create' && x.id === id);
  if (createIdx >= 0) {
    outbox[createIdx] = { ...outbox[createIdx], data, updatedAt: new Date().toISOString() };
  } else {
    const saveIdx = outbox.findIndex((x) => x.op === 'save' && x.id === id);
    const entry = { op: 'save', id, version: useVersion, data, updatedAt: new Date().toISOString() };
    if (saveIdx >= 0) outbox[saveIdx] = entry;
    else outbox.push(entry);
  }
  saveOutbox(outbox);
}

export function clearQueuedProjectSave(id) {
  const outbox = loadOutbox().filter((x) => !(x.id === id && x.op === 'save'));
  saveOutbox(outbox);
}

export class VipError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code || '';
  }
}

async function call(path, options = {}) {
  let res;
  try {
    res = await fetch(BASE + path, options);
  } catch {
    throw new VipError('Нет связи с сервером. Проверьте интернет и повторите', 0, 'offline');
  }
  let data = null;
  try { data = await res.json(); } catch { /* пустой или не JSON */ }
  if (!res.ok) {
    const fallback = res.status === 401 ? 'Сессия закончилась — войдите заново'
      : res.status === 403 ? 'Проекты строительства ведут администратор и менеджер'
        : `Сервер ответил ошибкой ${res.status}`;
    throw new VipError((data && data.error) || fallback, res.status, data && data.code);
  }
  emitVipState({ online: true, lastOk: Date.now() });
  return data;
}

export const listProjects = async () => {
  try {
    const d = await call('/projects', { headers: authHeaders() });
    const items = d.items || [];
    writeJson(K_LIST, items);
    return applyOutboxToList(items);
  } catch (e) {
    if (e && e.code === 'offline') {
      emitVipState({ online: false });
      const cached = readJson(K_LIST, null);
      if (Array.isArray(cached)) return applyOutboxToList(cached);
    }
    throw e;
  }
};

export const getProject = async (id) => {
  const outbox = loadOutbox();
  const pendingOp = outbox.find((x) => x.id === id && (x.op === 'create' || x.op === 'save'));
  if (String(id).startsWith('local_vip_')) {
    const cached = readCachedProject(id);
    if (pendingOp || cached) {
      return {
        id,
        name: (pendingOp?.data || cached?.data)?.name || 'Новый проект',
        version: 0,
        data: pendingOp ? pendingOp.data : cached.data,
        updatedAt: (pendingOp || cached).updatedAt,
        _dirty: true,
        _offline: true,
      };
    }
  }
  try {
    const p = await call(`/projects/${encodeURIComponent(id)}`, { headers: authHeaders() });
    if (pendingOp) {
      return { ...p, data: pendingOp.data, _dirty: true };
    }
    cacheProjectSnapshot(id, p);
    return p;
  } catch (e) {
    if (e && e.code === 'offline') {
      emitVipState({ online: false });
      const cached = readCachedProject(id);
      if (pendingOp || cached) {
        return {
          id,
          name: (pendingOp?.data || cached?.data)?.name || 'Проект',
          version: cached ? cached.version : 0,
          data: pendingOp ? pendingOp.data : cached.data,
          updatedAt: (pendingOp || cached).updatedAt,
          _dirty: !!pendingOp,
          _fromCache: true,
        };
      }
    }
    throw e;
  }
};

export const createProject = (data) => call('/projects', { method: 'POST', headers: jsonAuthHeaders(), body: JSON.stringify({ data }) });
export const saveProject = async (id, version, data) => {
  const res = await call(`/projects/${encodeURIComponent(id)}`, { method: 'PUT', headers: jsonAuthHeaders(), body: JSON.stringify({ version, data }) });
  cacheProjectSnapshot(id, { version: res.version, data, updatedAt: res.updatedAt });
  updateCachedListWith(id, data, false);
  clearQueuedProjectSave(id);
  return res;
};
export const deleteProject = (id) => call(`/projects/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeaders() });

/** Создаёт проект на сервере или сохраняет в офлайн-очередь при потере связи. */
export async function createProjectOfflineSafe(data) {
  try {
    const p = await createProject(data);
    cacheProjectSnapshot(p.id, p);
    updateCachedListWith(p.id, p.data, false);
    return p;
  } catch (e) {
    if (e && e.code === 'offline') {
      emitVipState({ online: false });
      const tempId = `local_vip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      cacheProjectSnapshot(tempId, { version: 0, data, updatedAt: now });
      updateCachedListWith(tempId, data, false);
      const outbox = loadOutbox();
      outbox.push({ op: 'create', id: tempId, data, updatedAt: now });
      saveOutbox(outbox);
      return { id: tempId, name: data.name || 'Новый проект', version: 0, data, updatedAt: now, _queued: true };
    }
    throw e;
  }
}

/** Удаляет проект на сервере или ставит удаление в офлайн-очередь. */
export async function deleteProjectOfflineSafe(id) {
  const outbox = loadOutbox();
  if (String(id).startsWith('local_vip_')) {
    saveOutbox(outbox.filter((x) => x.id !== id));
    removeCachedProject(id);
    updateCachedListWith(id, null, true);
    return { ok: true, _queued: false };
  }
  try {
    await deleteProject(id);
    saveOutbox(outbox.filter((x) => x.id !== id));
    removeCachedProject(id);
    updateCachedListWith(id, null, true);
    return { ok: true };
  } catch (e) {
    if (e && e.code === 'offline') {
      emitVipState({ online: false });
      removeCachedProject(id);
      updateCachedListWith(id, null, true);
      const next = outbox.filter((x) => x.id !== id);
      next.push({ op: 'delete', id, updatedAt: new Date().toISOString() });
      saveOutbox(next);
      return { ok: true, _queued: true };
    }
    throw e;
  }
}

let vipFlushPromise = null;
/** Отправляет все отложенные офлайн-правки проектов на сервер. */
export async function flushVipOutbox() {
  if (vipFlushPromise) return vipFlushPromise;
  vipFlushPromise = (async () => {
    const queue = loadOutbox();
    if (!queue.length) return { flushed: 0, left: 0, conflicts: [] };
    emitVipState({ syncing: true });
    const remaining = [];
    const conflicts = [];
    const idMap = {};
    let flushed = 0;

    for (let i = 0; i < queue.length; i += 1) {
      const item = queue[i];
      try {
        if (item.op === 'create') {
          const p = await createProject(item.data);
          idMap[item.id] = p.id;
          removeCachedProject(item.id);
          cacheProjectSnapshot(p.id, p);
          updateCachedListWith(item.id, null, true);
          updateCachedListWith(p.id, p.data, false);
          try {
            if (localStorage.getItem('qazgost_vip_project') === item.id) {
              localStorage.setItem('qazgost_vip_project', p.id);
            }
          } catch { /* */ }
          flushed += 1;
        } else if (item.op === 'save') {
          const targetId = idMap[item.id] || item.id;
          const res = await saveProject(targetId, item.version, item.data);
          cacheProjectSnapshot(targetId, { version: res.version, data: item.data, updatedAt: res.updatedAt });
          updateCachedListWith(targetId, item.data, false);
          flushed += 1;
        } else if (item.op === 'delete') {
          const targetId = idMap[item.id] || item.id;
          await deleteProject(targetId);
          removeCachedProject(targetId);
          updateCachedListWith(targetId, null, true);
          flushed += 1;
        }
      } catch (e) {
        if (e && e.code === 'version_conflict') {
          conflicts.push({ id: item.id, error: e.message });
          remaining.push(item);
        } else if (e && e.code === 'offline') {
          emitVipState({ online: false });
          remaining.push(...queue.slice(i));
          break;
        } else if (e && e.status === 404 && item.op === 'delete') {
          flushed += 1;
        } else {
          remaining.push(item);
        }
      }
    }
    saveOutbox(remaining);
    emitVipState({ syncing: false });
    return { flushed, left: remaining.length, conflicts, idMap };
  })().finally(() => { vipFlushPromise = null; });
  return vipFlushPromise;
}

export const MEDIA_LIMITS = { photo: 20, video: 200 }; // МБ
const PHOTO_EXT = ['jpg', 'jpeg', 'png', 'webp', 'heic'];
const VIDEO_EXT = ['mp4', 'mov', 'm4v', 'webm'];
export const MEDIA_ACCEPT = [...PHOTO_EXT, ...VIDEO_EXT].map((e) => `.${e}`).join(',');

/** Тип файла по расширению и причина отказа до отправки (пустая строка — можно загружать) */
export function mediaProblem(file) {
  const ext = String(file.name || '').toLowerCase().split('.').pop();
  const kind = PHOTO_EXT.includes(ext) ? 'photo' : VIDEO_EXT.includes(ext) ? 'video' : '';
  if (!kind) return 'подходят фото (JPG, PNG, WEBP, HEIC) и видео (MP4, MOV, WEBM)';
  if (file.size === 0) return 'файл пустой';
  if (file.size > MEDIA_LIMITS[kind] * 1024 * 1024) return `${kind === 'photo' ? 'фото' : 'видео'} больше ${MEDIA_LIMITS[kind]} МБ`;
  return '';
}

/** Загрузка фото или видео с ходом выполнения: onProgress(доля 0…1). Возвращает { url, kind, name, size }. */
export function uploadMedia(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/media`);
    const headers = authHeaders();
    Object.keys(headers).forEach((k) => xhr.setRequestHeader(k, headers[k]));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onerror = () => reject(new VipError('Загрузка прервалась: нет связи с сервером', 0, 'offline'));
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* не JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && data && data.url) resolve(data);
      else reject(new VipError((data && data.error) || (xhr.status === 413 ? 'Файл слишком большой для сервера' : `Сервер ответил ошибкой ${xhr.status}`), xhr.status));
    };
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}
