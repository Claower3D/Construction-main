// Всё, чем приложение отличается от браузера. Подключается ПЕРВЫМ, до кода сайта.
//  1. адреса /api и /uploads → сервер QazGost (внутри приложения адрес страницы — https://localhost);
//  2. картинки, которых нет внутри приложения, → с сайта;
//  3. скачивание файлов → папка «Загрузки» телефона;
//  4. «новое окно» с документом → просмотр внутри приложения, печать → печать Android;
//  5. внешние ссылки (WhatsApp, 2ГИС, сайт) → в свои приложения.
export const API_HOST = String(import.meta.env?.VITE_API_HOST || '').replace(/\/+$/, '');
export const SITE = 'https://qazgost.kz';
const SERVER_PATH = /^\/(api|uploads|health|ai-service)(\/|$|\?)/;

/** Куда на самом деле идёт запрос: '/api/…' и 'https://localhost/api/…' → сервер, остальное без изменений */
export function serverUrl(url, origin, host = API_HOST) {
  const s = String(url);
  const local = origin && s.startsWith(`${origin}/`) ? s.slice(origin.length) : s;
  return SERVER_PATH.test(local) ? host + local : s;
}

const bridge = () => (typeof window !== 'undefined' ? window.QGNative : null);
export const isNative = () => !!bridge();

let notify = () => {};
/** Полоска внизу экрана: notify({ text, actions: [{ label, run }] }) */
export const onNotify = (fn) => { notify = fn; return () => { notify = () => {}; }; };
let openDoc = null;
export const onOpenDoc = (fn) => { openDoc = fn; return () => { openDoc = null; }; };

const blobs = new Map(); // адрес blob: → сам файл. Страницы освобождают адрес сразу после нажатия, а сохранить ещё надо

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});
export const safeName = (name) => String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'QazGost';

// по типу файла телефон решает, чем его открыть; страницы часто его не указывают
const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf', csv: 'text/csv', html: 'text/html', json: 'application/json', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', mp4: 'video/mp4', glb: 'model/gltf-binary', dxf: 'application/dxf' };
export const mimeOf = (name, type) => MIME[String(name).split('.').pop().toLowerCase()] || (type || 'application/octet-stream').split(';')[0];

let nativeClick = null;
export async function saveBlob(blob, name) {
  const file = safeName(name);
  const b = bridge();
  if (!b) { // обычный браузер (проверка на компьютере)
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = file;
    nativeClick.call(a);
    return;
  }
  const mime = mimeOf(file, blob.type);
  const uri = b.saveFile(file, mime, await toBase64(blob));
  if (!uri) { notify({ text: 'Не удалось сохранить файл. Проверьте место на телефоне.' }); return; }
  notify({ text: `Сохранено в «Загрузки»: ${file}`, actions: [{ label: 'Открыть', run: () => b.openFile(uri, mime) }, { label: 'Отправить', run: () => b.shareFile(uri, mime) }] });
}

async function download(href, name) {
  try {
    const kept = blobs.get(href);
    if (kept) { await saveBlob(kept, name); return; }
    const res = await fetch(href);
    if (!res.ok) throw new Error(String(res.status));
    await saveBlob(await res.blob(), name || decodeURIComponent(new URL(href, window.location.href).pathname.split('/').pop() || 'file'));
  } catch {
    notify({ text: 'Файл не скачался. Проверьте интернет и попробуйте ещё раз.' });
  }
}

export function openExternal(url) {
  const u = String(url).replaceAll(window.location.origin, SITE).replaceAll(encodeURIComponent(window.location.origin), encodeURIComponent(SITE));
  const b = bridge();
  if (b) { if (!b.openUrl(u)) notify({ text: 'На телефоне нет приложения, чтобы открыть эту ссылку.' }); }
  else nativeOpen(u, '_blank', 'noopener');
  return null;
}

/** Ссылки на скачивание и наружу: одинаково для страницы и для документов внутри приложения */
function handleAnchor(a, win) {
  const href = a.href || '';
  if (a.hasAttribute('download') && /^(blob:|data:|https?:)/.test(href)) { download(href, a.getAttribute('download')); return true; }
  if (/^(https?:)/.test(href) && !href.startsWith(`${window.location.origin}/`) && win) { openExternal(href); return true; }
  if (/^(tel:|mailto:|whatsapp:|geo:)/.test(href)) { if (!isNative()) return false; openExternal(href); return true; }
  return false;
}

/** Ставит перехват в окно: в основное и в окно документа (у него свои document и URL) */
export function patchWindow(win) {
  const proto = win.HTMLAnchorElement.prototype;
  const click = proto.click;
  if (!nativeClick) nativeClick = click;
  proto.click = function patchedClick() { if (!handleAnchor(this, win)) click.call(this); };
  win.document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button) return;
    const a = e.target?.closest?.('a[href]');
    if (a && handleAnchor(a, win)) e.preventDefault();
  });
  const create = win.URL.createObjectURL.bind(win.URL);
  const revoke = win.URL.revokeObjectURL.bind(win.URL);
  win.URL.createObjectURL = (obj) => { const u = create(obj); if (obj instanceof Blob || obj instanceof win.Blob) blobs.set(u, obj); return u; };
  win.URL.revokeObjectURL = (u) => { revoke(u); setTimeout(() => blobs.delete(u), 30000); };
}

/** Печать страницы документа: на телефоне — системное окно печати (там же «Сохранить как PDF») */
export function printHtml(win, title) {
  const b = bridge();
  if (b) b.printHtml(`<!DOCTYPE html>${win.document.documentElement.outerHTML}`, safeName(title || win.document.title || 'QazGost'));
  else win.__qgPrint();
}

let nativeOpen = null;
function appOpen(url = '', target) {
  const u = String(url || '');
  if (u && u !== 'about:blank') {
    if (/^(blob:|data:)/.test(u)) { download(u, 'QazGost'); return null; }
    const abs = new URL(u, window.location.href).href;
    if (SERVER_PATH.test(u)) return openExternal(serverUrl(u));
    if (abs.startsWith(`${window.location.origin}/`)) { window.history.pushState({}, '', abs); window.dispatchEvent(new PopStateEvent('popstate')); return window; }
    return openExternal(abs);
  }
  return openDoc ? openDoc(target) : null; // окно документа рисует DocViewer
}

/** Голосовой ввод: у страницы внутри приложения своего нет, подставляем распознавание телефона с тем же интерфейсом */
function makeSpeech(b) {
  let live = null;
  const fire = (r, type, extra) => { const ev = Object.assign(new Event(type), extra); r.dispatchEvent(ev); r[`on${type}`]?.(ev); };
  window.__qgSpeech = (type, text) => {
    const r = live;
    if (!r) return;
    if (type === 'start') { fire(r, 'start'); return; }
    if (type === 'partial' && !r.interimResults) return;
    if (text && (type === 'partial' || type === 'final')) {
      const one = Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: type === 'final' });
      fire(r, 'result', { resultIndex: 0, results: [one] });
    }
    if (type === 'partial') return;
    if (type === 'error') fire(r, 'error', { error: text });
    live = null;
    fire(r, 'end');
  };
  return class AppSpeechRecognition extends EventTarget {
    lang = 'ru-RU'; continuous = false; interimResults = false; maxAlternatives = 1;
    start() { if (live && live !== this) { const old = live; live = null; fire(old, 'end'); } live = this; b.listen(this.lang || 'ru-RU'); }
    stop() { b.stopListening(false); }
    abort() { b.stopListening(true); if (live === this) { live = null; fire(this, 'end'); } }
  };
}

export function installNative() {
  const origin = window.location.origin;
  const rawFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string' || input instanceof URL) return rawFetch(serverUrl(input, origin), init);
    const to = serverUrl(input.url, origin);
    return rawFetch(to === input.url ? input : new Request(to, input), init);
  };
  nativeOpen = window.open.bind(window);
  patchWindow(window);
  window.open = appOpen;

  const nat = bridge();
  const Speech = nat && nat.canListen() ? makeSpeech(nat) : undefined;
  if (nat) { // встроенный в WebView вариант объявлен, но не работает — убираем, чтобы кнопки микрофона не обманывали
    for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      if (Speech) Object.defineProperty(window, k, { value: Speech, configurable: true, writable: true });
      else try { delete window[k]; } catch { /* нечего убирать */ }
    }
  }

  // загруженные фото лежат на сервере (/uploads/…), новые картинки сайта могли ещё не попасть в приложение
  window.addEventListener('error', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLImageElement) || el.dataset.qgRetry) return;
    const src = el.currentSrc || el.src || '';
    if (!src.startsWith(`${origin}/`)) return;
    el.dataset.qgRetry = '1';
    const p = src.slice(origin.length);
    el.src = SERVER_PATH.test(p) ? API_HOST + p : SITE + p;
  }, true);

  // ссылки, которые человек копирует или отправляет, должны открываться у других
  const clip = navigator.clipboard;
  if (clip?.writeText) {
    const write = clip.writeText.bind(clip);
    try { clip.writeText = (t) => write(String(t).replaceAll(origin, SITE)); } catch { /* только чтение */ }
  }
  if (!navigator.share && bridge()) {
    const share = async (d = {}) => { bridge().shareText([d.title, d.text, d.url].filter(Boolean).join('\n').replaceAll(origin, SITE)); };
    try { Object.defineProperty(navigator, 'share', { value: share, configurable: true }); } catch { /* уже есть */ }
  }
}
