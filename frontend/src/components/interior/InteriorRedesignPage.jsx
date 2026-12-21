// «Редизайн интерьера» для заказчика — тестовая версия.
// Шаг 1: съёмка комнаты, тип помещения, размеры, стиль, объём изменений и бюджет → сохранённое задание.
// Шаг 2: концепт стиля — картинка по описанию от бесплатного сервиса без ключа (не по фото комнаты).
// Шаг 3: ведомость материалов из расчёта, мебель-ориентир, бригады из каталога. Шаг 4: итог и заявка.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../plan3d/Plan3D.css';
import './Redesign.css';
import { loadTechmaps, calcSmeta, shrinkPhoto } from '../smeta/smetaApi';
import { jsonAuthHeaders } from '../../services/platformUtils';
import {
  ROOM_TYPES, SHOTS, STYLES, MAX_EXTRA_PHOTOS, BUDGET_PRESETS, SCENARIO_NAMES, EMPTY_PROJECT,
  scopeFor, roomGeometry, estimateParts, sumEstimates, budgetVerdict, defaultName, missing, briefText,
  roughPerimeter, styleOf, roomType, money, toNum,
  conceptUrl, retrySeconds, MAX_CONCEPTS, CONCEPT_PAUSE_S, furnitureList, furnitureTotal, mergePurchases, matchBrigades, summary, orderText,
} from '../../interior/redesign';
import { createPlatformOrder } from '../../services/orderSyncService';
import { putPhoto, deletePhoto, loadPhotos, deleteProjectPhotos, pruneOrphans } from '../../interior/photoStore';

const LIST_KEY = 'qazgost_redesign_projects';
const DRAFT_KEY = 'qazgost_redesign_draft';
const MAX_PROJECTS = 20;
const MAX_FILE = 25 * 1024 * 1024;

const readJSON = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? fb; } catch { return fb; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const newId = () => `rd${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error('Не удалось прочитать файл'));
  r.readAsDataURL(file);
});
const estimateSig = (p) => JSON.stringify([p.roomType, toNum(p.area), toNum(p.perimeter), toNum(p.height), p.city, [...(p.scope || [])].sort()]);
const dateStr = (ts) => new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

const STEPS = [
  { n: 1, title: 'Комната и пожелания', state: 'работает' },
  { n: 2, title: 'Концепт стиля', state: 'тест: пример, не по фото' },
  { n: 3, title: 'Материалы, мебель, бригады', state: 'работает' },
  { n: 4, title: 'Итог и заявка', state: 'работает' },
];
const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error('Не удалось прочитать картинку'));
  r.readAsDataURL(blob);
});
const range = (r) => `${money(r[0]).replace(' ₸', '')}–${money(r[1])}`;

export default function InteriorRedesignPage({ onOpenTool }) {
  const [projects, setProjects] = useState(() => readJSON(LIST_KEY, []));
  const [p, setP] = useState(() => {
    const d = readJSON(DRAFT_KEY, null);
    return d && d.id ? { ...EMPTY_PROJECT, ...d } : { ...EMPTY_PROJECT, id: newId() };
  });
  const [thumbs, setThumbs] = useState(() => (readJSON(DRAFT_KEY, null) || {}).thumbs || {});
  const [photos, setPhotos] = useState({});
  const [cities, setCities] = useState([]);
  const [notice, setNotice] = useState(null);
  const [problems, setProblems] = useState([]);
  const [est, setEst] = useState({ busy: false, error: '' });
  const [busyShot, setBusyShot] = useState('');
  const [askDelete, setAskDelete] = useState('');
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [concepts, setConcepts] = useState({});
  const [concept, setConcept] = useState({ busy: false, error: '', wait: 0 });
  const [ai, setAi] = useState({ enabled: false, left: 0 });
  const [mine, setMine] = useState({ busy: false, error: '' });
  const [tier, setTier] = useState('std');
  const [lists, setLists] = useState({ busy: false, error: '', results: null, brigades: null, sig: '' });
  const fileRef = useRef(null);
  const pendingShot = useRef('');
  const topRef = useRef(null);

  const set = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const saved = projects.some((x) => x.id === p.id);
  const photoCount = Object.keys(thumbs).length;
  const extraIds = Object.keys(thumbs).filter((k) => k.startsWith('x')).sort();
  const scopeList = useMemo(() => scopeFor(p.roomType), [p.roomType]);
  const style = styleOf(p.style);
  const geo = roomGeometry(p);
  const estimateFresh = p.estimate && p.estimate.sig === estimateSig(p);
  const verdict = estimateFresh ? budgetVerdict(p.budget, p.estimate, p.furnitureInBudget) : null;
  const listsFresh = !!lists.results && lists.sig === estimateSig(p) && estimateFresh;
  const materials = useMemo(() => (listsFresh ? mergePurchases(lists.results, tier) : []), [listsFresh, lists.results, tier]);
  const furniture = useMemo(() => furnitureList(p), [p.roomType, p.area, p.scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const furnitureSum = furnitureTotal(furniture, tier);
  const brigades = useMemo(() => (listsFresh && lists.brigades ? matchBrigades(lists.brigades, p) : []), [listsFresh, lists.brigades, p.scope, p.city]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = summary(p, tier, estimateFresh ? p.estimate[tier] : 0, furnitureSum.mid);
  const conceptIds = Object.keys(concepts).filter((k) => k[0] === 'c').sort();
  const mineIds = Object.keys(concepts).filter((k) => k[0] === 'r').sort(); // ваша комната в выбранном стиле

  // города — те же, что в «Оценке стоимости»
  useEffect(() => {
    let alive = true;
    loadTechmaps().then((c) => {
      if (!alive) return;
      const list = Object.keys(c.regions || {}).sort((a, b) => a.localeCompare(b, 'ru'));
      setCities(list);
      setP((x) => (x.city ? x : { ...x, city: list.includes('Караганда') ? 'Караганда' : list[0] || '' }));
    }).catch(() => { /* без списка городов расчёт недоступен — сообщим при нажатии */ });
    return () => { alive = false; };
  }, []);

  // фото текущего проекта и уборка брошенных черновиков
  useEffect(() => {
    let alive = true;
    loadPhotos(p.id).then((map) => {
      if (!alive) return;
      const shots = {}; const pics = {};
      Object.entries(map).forEach(([k, v]) => { if (/^[cr]\d$/.test(k)) pics[k] = v; else shots[k] = v; });
      setPhotos(shots); setConcepts(pics);
    });
    pruneOrphans([p.id, ...projects.map((x) => x.id)]);
    return () => { alive = false; };
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // черновик формы переживает обновление страницы
  useEffect(() => { writeJSON(DRAFT_KEY, { ...p, thumbs }); }, [p, thumbs]);

  // пункт «Сантехника» исчезает, когда помещение сменили на сухое
  useEffect(() => {
    const allowed = new Set(scopeList.map((s) => s.id));
    if ((p.scope || []).some((id) => !allowed.has(id))) set('scope', p.scope.filter((id) => allowed.has(id)));
  }, [scopeList]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickPhoto = (shotId) => { pendingShot.current = shotId; fileRef.current?.click(); };

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    const shotId = pendingShot.current;
    if (!file || !shotId) return;
    if (!/^image\//.test(file.type)) { setNotice({ kind: 'error', text: 'Это не фотография. Выберите снимок в формате JPG, PNG или HEIC.' }); return; }
    if (file.size > MAX_FILE) { setNotice({ kind: 'error', text: 'Фото больше 25 МБ. Сделайте снимок обычной камерой телефона.' }); return; }
    setBusyShot(shotId);
    setNotice(null);
    try {
      const raw = await fileToDataUrl(file);
      const full = await shrinkPhoto(raw, 1600, 0.82);
      const thumb = await shrinkPhoto(full, 360, 0.72);
      if (!/^data:image\/(jpeg|png|webp)/.test(full)) throw new Error('Браузер не смог открыть это фото. Сохраните его как JPG и добавьте снова.');
      const stored = await putPhoto(`${p.id}:${shotId}`, full);
      if (!stored) setMemoryOnly(true);
      setPhotos((m) => ({ ...m, [shotId]: full }));
      setThumbs((m) => ({ ...m, [shotId]: thumb }));
      setProblems([]);
    } catch (err) {
      setNotice({ kind: 'error', text: err.message || 'Не удалось добавить фото.' });
    } finally {
      setBusyShot('');
    }
  };

  const removePhoto = (shotId) => {
    deletePhoto(`${p.id}:${shotId}`);
    setPhotos((m) => { const n = { ...m }; delete n[shotId]; return n; });
    setThumbs((m) => { const n = { ...m }; delete n[shotId]; return n; });
  };

  const addExtra = () => {
    const free = Array.from({ length: MAX_EXTRA_PHOTOS }, (_, i) => `x${i + 1}`).find((id) => !thumbs[id]);
    if (free) pickPhoto(free);
  };

  // обратный отсчёт до следующей бесплатной картинки
  useEffect(() => {
    if (!(concept.wait > 0)) return undefined;
    const t = setTimeout(() => setConcept((c) => ({ ...c, wait: Math.max(0, c.wait - 1) })), 1000);
    return () => clearTimeout(t);
  }, [concept.wait]);

  const makeConcept = async () => {
    if (!roomType(p.roomType) || !styleOf(p.style)) { setConcept({ busy: false, error: 'Выберите тип помещения и стиль — по ним рисуется концепт.', wait: 0 }); return; }
    const slot = Array.from({ length: MAX_CONCEPTS }, (_, i) => `c${i}`).find((k) => !concepts[k]);
    if (!slot) { setConcept({ busy: false, error: `Сохранено ${MAX_CONCEPTS} концепта. Уберите лишний, чтобы нарисовать новый.`, wait: 0 }); return; }
    setConcept({ busy: true, error: '', wait: 0 });
    try {
      const res = await fetch(conceptUrl(p, Number(slot.slice(1))));
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (res.status === 402 || res.status === 429) {
          const wait = retrySeconds(res.headers.get('Retry-After'), body && body.error && body.error.message);
          setConcept({ busy: false, error: `Сервис картинок бесплатный: одна картинка раз в ${CONCEPT_PAUSE_S} секунд на один адрес в сети.`, wait });
          return;
        }
        throw new Error(`Сервис картинок ответил ошибкой ${res.status}. Попробуйте позже.`);
      }
      const blob = await res.blob();
      if (!/^image\//.test(blob.type)) throw new Error('Сервис картинок вернул не картинку. Попробуйте позже.');
      const data = await blobToDataUrl(blob);
      await putPhoto(`${p.id}:${slot}`, data);
      setConcepts((m) => ({ ...m, [slot]: data }));
      setP((x) => ({ ...x, conceptMeta: { ...(x.conceptMeta || {}), [slot]: `${styleOf(x.style).title}, ${roomType(x.roomType).title.toLowerCase()}` } }));
      setConcept({ busy: false, error: '', wait: CONCEPT_PAUSE_S });
    } catch (err) {
      setConcept({ busy: false, error: err instanceof TypeError ? 'Нет связи с сервисом картинок. Проверьте интернет или попробуйте позже.' : (err.message || 'Не удалось получить картинку.'), wait: 0 });
    }
  };

  // подключена ли на сервере генерация по фото (ключ Cloudflare) и сколько картинок осталось сегодня
  useEffect(() => {
    let alive = true;
    fetch('/api/v1/interior/redesign').then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d) setAi({ enabled: Boolean(d.enabled), left: Number(d.left) || 0 }); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const shotForAi = photos.entry || Object.values(photos)[0] || '';

  const makeMine = async () => {
    const r = roomType(p.roomType); const st = styleOf(p.style);
    if (!r || !st) { setMine({ busy: false, error: 'Выберите тип помещения и стиль — по ним перерисовывается комната.' }); return; }
    if (!shotForAi) { setMine({ busy: false, error: 'Сначала добавьте фото комнаты в шаге 1 — лучше всего «Общий вид от входа».' }); return; }
    const slot = Array.from({ length: MAX_CONCEPTS }, (_, i) => `r${i}`).find((k) => !concepts[k]);
    if (!slot) { setMine({ busy: false, error: `Сохранено ${MAX_CONCEPTS} варианта. Уберите лишний, чтобы нарисовать новый.` }); return; }
    setMine({ busy: true, error: '' });
    try {
      const image = await shrinkPhoto(shotForAi, 504, 0.88); // модель принимает опорное фото меньше 512 px
      const res = await fetch('/api/v1/interior/redesign', { method: 'POST', headers: jsonAuthHeaders(), body: JSON.stringify({ image, room: r.en, style: st.en }) });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body || !/^data:image\//.test(body.image || '')) throw new Error((body && body.error) || `Сервис картинок ответил ошибкой ${res.status}. Попробуйте позже.`);
      await putPhoto(`${p.id}:${slot}`, body.image);
      setConcepts((m) => ({ ...m, [slot]: body.image }));
      setP((x) => ({ ...x, conceptMeta: { ...(x.conceptMeta || {}), [slot]: `Ваша комната: ${styleOf(x.style).title.toLowerCase()}` } }));
      setAi((a) => ({ ...a, left: Number(body.left) || 0 }));
      setMine({ busy: false, error: '' });
    } catch (err) {
      setMine({ busy: false, error: err instanceof TypeError ? 'Нет связи с сервером. Проверьте интернет и повторите.' : (err.message || 'Не удалось получить картинку.') });
    }
  };

  const removeConcept = (slot) => {
    deletePhoto(`${p.id}:${slot}`);
    setConcepts((m) => { const n = { ...m }; delete n[slot]; return n; });
  };

  const buildLists = async () => {
    const parts = estimateParts(p);
    if (!(toNum(p.area) > 0)) { setLists((l) => ({ ...l, error: 'Укажите площадь комнаты — по ней считаются материалы.' })); return; }
    if (!p.city) { setLists((l) => ({ ...l, error: 'Не удалось загрузить список городов. Проверьте интернет и обновите страницу.' })); return; }
    setLists((l) => ({ ...l, busy: true, error: '' }));
    try {
      const geometry = roomGeometry(p);
      const [results, catalog] = await Promise.all([
        Promise.all(parts.map((part) => calcSmeta({ category: part.part, geometry, params: part.params, city: p.city, mode: 'full' }))),
        fetch('/api/v1/contractors', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      const sig = estimateSig(p);
      if (parts.length) setP((x) => ({ ...x, estimate: { ...sumEstimates(parts, results), at: Date.now(), sig: estimateSig(x) } }));
      setLists({ busy: false, error: '', results, brigades: catalog && Array.isArray(catalog.items) ? catalog.items : null, sig });
    } catch (err) {
      setLists((l) => ({ ...l, busy: false, error: err.message || 'Не удалось собрать списки.' }));
    }
  };

  const sendOrder = () => {
    const miss = missing(p, photoCount);
    if (miss.length) { setProblems(miss); setNotice({ kind: 'error', text: `Перед заявкой заполните задание: ${miss.join('; ')}.` }); return; }
    const name = (p.name || '').trim() || defaultName(p);
    const order = createPlatformOrder({
      title: `Редизайн: ${name}`, category: 'Отделочные работы', amount: total.repair, city: p.city || 'Караганда', type: 'estimate',
      description: orderText(p, total),
      estimateData: { source: 'redesign', tier, repair: total.repair, furniture: total.furniture, style: p.style, roomType: p.roomType, area: toNum(p.area) },
    });
    const record = { ...p, name, orderId: order.id, orderAt: Date.now(), thumbs, updatedAt: Date.now(), createdAt: p.createdAt || Date.now() };
    const next = [record, ...projects.filter((x) => x.id !== p.id)].slice(0, MAX_PROJECTS);
    writeJSON(LIST_KEY, next);
    setProjects(next);
    setP(record);
    setProblems([]);
    setNotice({ kind: 'ok', text: `Заявка ${order.id} отправлена: её видят менеджер QazGost и исполнители. Статус — в разделе «Мои заказы».` });
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const toggleScope = (id) => set('scope', (p.scope || []).includes(id) ? p.scope.filter((x) => x !== id) : [...(p.scope || []), id]);

  const runEstimate = async () => {
    const parts = estimateParts(p);
    if (!(toNum(p.area) > 0)) { setEst({ busy: false, error: 'Укажите площадь комнаты — без неё ремонт не посчитать.' }); return; }
    if (!parts.length) { setEst({ busy: false, error: 'Отметьте в «Что меняем» хотя бы стены, пол, потолок, свет или двери: мебель и декор считаются на следующих шагах.' }); return; }
    if (!p.city) { setEst({ busy: false, error: 'Не удалось загрузить список городов. Проверьте интернет и обновите страницу.' }); return; }
    setEst({ busy: true, error: '' });
    try {
      const geometry = roomGeometry(p);
      const results = await Promise.all(parts.map((part) => calcSmeta({ category: part.part, geometry, params: part.params, city: p.city, mode: 'fast' })));
      const totals = sumEstimates(parts, results);
      setP((x) => ({ ...x, estimate: { ...totals, at: Date.now(), sig: estimateSig(x) } }));
      setEst({ busy: false, error: '' });
    } catch (err) {
      setEst({ busy: false, error: err.message || 'Не удалось посчитать ремонт.' });
    }
  };

  const save = () => {
    const miss = missing(p, photoCount);
    setProblems(miss);
    if (miss.length) { setNotice(null); return; }
    const record = { ...p, name: (p.name || '').trim() || defaultName(p), thumbs, updatedAt: Date.now(), createdAt: p.createdAt || Date.now() };
    const next = [record, ...projects.filter((x) => x.id !== p.id)].slice(0, MAX_PROJECTS);
    if (!writeJSON(LIST_KEY, next)) { setNotice({ kind: 'error', text: 'Браузер не дал сохранить проект: закончилось место или включён приватный режим.' }); return; }
    projects.filter((x) => !next.some((y) => y.id === x.id)).forEach((x) => deleteProjectPhotos(x.id));
    setProjects(next);
    setP(record);
    setNotice({ kind: 'ok', text: `Проект «${record.name}» сохранён. Когда появятся варианты дизайна по фото, он уже будет готов к работе.` });
  };

  const openProject = (rec) => {
    setP({ ...EMPTY_PROJECT, ...rec });
    setThumbs(rec.thumbs || {});
    if (rec.id !== p.id) setConcepts({}); // у того же проекта картинки уже загружены
    setLists({ busy: false, error: '', results: null, brigades: null, sig: '' });
    setConcept({ busy: false, error: '', wait: 0 });
    setProblems([]);
    setNotice(null);
    setEst({ busy: false, error: '' });
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const startNew = () => {
    if (!saved) deleteProjectPhotos(p.id);
    setP({ ...EMPTY_PROJECT, id: newId(), city: p.city });
    setThumbs({});
    setPhotos({});
    setConcepts({});
    setLists({ busy: false, error: '', results: null, brigades: null, sig: '' });
    setProblems([]);
    setNotice(null);
    setEst({ busy: false, error: '' });
  };

  const removeProject = (id) => {
    const next = projects.filter((x) => x.id !== id);
    writeJSON(LIST_KEY, next);
    setProjects(next);
    setAskDelete('');
    if (id === p.id) { setP({ ...EMPTY_PROJECT, id: newId(), city: p.city }); setThumbs({}); setPhotos({}); setConcepts({}); }
    deleteProjectPhotos(id);
  };

  const toEstimate = () => {
    if (!(toNum(p.area) > 0)) { setNotice({ kind: 'error', text: 'Укажите площадь комнаты — её передадим в «Оценку стоимости».' }); return; }
    const prev = readJSON('qazgost_estimate_draft', null);
    const base = prev && prev.v === 1 ? prev : { v: 1 };
    writeJSON('qazgost_estimate_draft', { ...base, at: Date.now(), geo: { ...roomGeometry(p), source: 'redesign' }, result: null, photoAnalysis: null });
    if (onOpenTool) onOpenTool('c-estimate');
  };

  const copyBrief = async () => {
    try {
      await navigator.clipboard.writeText(`${(p.name || '').trim() || defaultName(p)}\n${briefText(p)}`);
      setNotice({ kind: 'ok', text: 'Задание скопировано — его можно отправить бригаде или дизайнеру.' });
    } catch {
      setNotice({ kind: 'error', text: 'Браузер не дал скопировать текст. Выделите задание справа и скопируйте вручную.' });
    }
  };

  const tile = (id, title, hint, required) => {
    const has = !!thumbs[id];
    return (
      <div className={`rd-shot${has ? ' has' : ''}`} key={id}>
        <button type="button" className="rd-shot-btn" onClick={() => pickPhoto(id)} disabled={busyShot === id} aria-label={has ? `Заменить фото: ${title}` : `Добавить фото: ${title}`} data-testid={`rd-shot-${id}`}>
          {has ? <img src={photos[id] || thumbs[id]} alt="" /> : (
            <span className="rd-shot-empty">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.4" /></svg>
              <span>{busyShot === id ? 'Обрабатываем…' : 'Снять или выбрать'}</span>
            </span>
          )}
        </button>
        <div className="rd-shot-cap">
          <strong>{title}{required && !has ? ' — обязательно' : ''}</strong>
          {hint && <span>{hint}</span>}
        </div>
        {has && <button type="button" className="rd-shot-del" onClick={() => removePhoto(id)} aria-label={`Убрать фото: ${title}`}>✕</button>}
      </div>
    );
  };

  return (
    <div className="p3 rd" ref={topRef}>
      <input ref={fileRef} type="file" accept="image/*" className="p3-file" onChange={onFile} data-testid="rd-file" />

      <header className="p3-panel rd-head">
        <div>
          <h2 className="p3-title">Редизайн интерьера <span className="rd-test">тестовая версия</span></h2>
          <p className="p3-sub">Снимите комнату, выберите стиль и бюджет — получите задание на редизайн, пример комнаты в этом стиле, списки материалов и мебели, бригады и заявку. Вариант дизайна именно по вашим фото появится позже.</p>
        </div>
        <ol className="rd-steps" aria-label="Шаги редизайна">
          {STEPS.map((s) => <li key={s.n} className="on"><b>{s.n}</b><span><strong>{s.title}</strong><em>{s.state}</em></span></li>)}
        </ol>
      </header>

      {projects.length > 0 && (
        <section className="p3-panel rd-saved" aria-label="Мои проекты">
          <div className="rd-saved-top">
            <h3 className="p3-h3">Мои проекты</h3>
            <button type="button" className="p3-btn" onClick={startNew} data-testid="rd-new">+ Новый проект</button>
          </div>
          <ul className="rd-saved-list">
            {projects.map((rec) => (
              <li key={rec.id} className={rec.id === p.id ? 'on' : ''}>
                <button type="button" className="rd-saved-open" onClick={() => openProject(rec)}>
                  {rec.thumbs && Object.values(rec.thumbs)[0] ? <img src={Object.values(rec.thumbs)[0]} alt="" /> : <span className="rd-saved-ph" />}
                  <span><strong>{rec.name}</strong><em>{styleOf(rec.style)?.title || 'без стиля'} · {dateStr(rec.updatedAt || Date.now())}</em></span>
                </button>
                {askDelete === rec.id ? (
                  <span className="rd-saved-ask">
                    <button type="button" className="p3-btn p3-btn--danger" onClick={() => removeProject(rec.id)}>Удалить</button>
                    <button type="button" className="p3-btn" onClick={() => setAskDelete('')}>Оставить</button>
                  </span>
                ) : (
                  <button type="button" className="rd-saved-del" onClick={() => setAskDelete(rec.id)} aria-label={`Удалить проект «${rec.name}»`}>✕</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {notice && <div className="p3-notice" data-kind={notice.kind} role={notice.kind === 'error' ? 'alert' : 'status'}><p>{notice.text}</p></div>}

      <div className="rd-cols">
        <div className="rd-main">
          <section className="p3-panel rd-card">
            <h3 className="p3-h3">Снимите комнату</h3>
            <p className="p3-muted">Четыре кадра с разных точек — по ним строится новый дизайн. С телефона откроется камера, с компьютера — выбор файла.</p>
            <div className="rd-shots">
              {SHOTS.map((s) => tile(s.id, s.title, s.hint, s.required))}
              {extraIds.map((id, i) => tile(id, `Дополнительное фото ${i + 1}`, ''))}
            </div>
            {extraIds.length < MAX_EXTRA_PHOTOS && <button type="button" className="p3-btn rd-more" onClick={addExtra}>+ Ещё фото</button>}
            {memoryOnly && <p className="p3-muted">Браузер не разрешил хранить фото (приватный режим): они пропадут, когда закроете вкладку.</p>}
          </section>

          <section className="p3-panel rd-card">
            <h3 className="p3-h3">Что за помещение</h3>
            <div className="p3-chips" role="group" aria-label="Тип помещения">
              {ROOM_TYPES.map((r) => (
                <button type="button" key={r.id} className="p3-chip" aria-pressed={p.roomType === r.id} onClick={() => set('roomType', r.id)} data-testid={`rd-room-${r.id}`}>{r.title}</button>
              ))}
            </div>
            <div className="rd-fields">
              <div className="p3-field">
                <label htmlFor="rd-area">Площадь, м²</label>
                <input id="rd-area" className="p3-input" type="number" inputMode="decimal" min="1" max="2000" step="0.1" value={p.area} onChange={(e) => set('area', e.target.value)} placeholder="18" data-testid="rd-area" />
              </div>
              <div className="p3-field">
                <label htmlFor="rd-height">Высота потолка, м</label>
                <input id="rd-height" className="p3-input" type="number" inputMode="decimal" min="2" max="12" step="0.05" value={p.height} onChange={(e) => set('height', e.target.value)} data-testid="rd-height" />
              </div>
              <div className="p3-field">
                <label htmlFor="rd-perimeter">Периметр, м</label>
                <input id="rd-perimeter" className="p3-input" type="number" inputMode="decimal" min="0" step="0.1" value={p.perimeter} onChange={(e) => set('perimeter', e.target.value)} placeholder={toNum(p.area) > 0 ? `примерно ${String(roughPerimeter(p.area)).replace('.', ',')}` : 'сумма длин стен'} data-testid="rd-perimeter" />
              </div>
              <div className="p3-field">
                <label htmlFor="rd-city">Город</label>
                <select id="rd-city" className="p3-input" value={p.city} onChange={(e) => set('city', e.target.value)} data-testid="rd-city">
                  {!cities.length && <option value="">загружаем…</option>}
                  {cities.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <p className="p3-muted">Периметр можно не заполнять — возьмём примерный по площади. Точный нужен, если комната вытянутая или сложной формы.</p>
          </section>

          <section className="p3-panel rd-card">
            <h3 className="p3-h3">Стиль</h3>
            <div className="rd-styles" role="group" aria-label="Стиль интерьера">
              {STYLES.map((s) => (
                <button type="button" key={s.id} className="rd-style" aria-pressed={p.style === s.id} onClick={() => set('style', s.id)} data-testid={`rd-style-${s.id}`}>
                  <span className="rd-palette" aria-hidden="true">{s.palette.map((c) => <i key={c} style={{ background: c }} />)}</span>
                  <strong>{s.title}</strong>
                  <span>{s.mood}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="p3-panel rd-card">
            <h3 className="p3-h3">Что меняем</h3>
            <div className="rd-scope">
              {scopeList.map((s) => (
                <label className="p3-check" key={s.id}>
                  <input type="checkbox" checked={(p.scope || []).includes(s.id)} onChange={() => toggleScope(s.id)} data-testid={`rd-scope-${s.id}`} />
                  <span className="p3-check-name">{s.title}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="p3-panel rd-card">
            <h3 className="p3-h3">Бюджет</h3>
            <div className="rd-budget">
              <div className="p3-field">
                <label htmlFor="rd-budget">Сколько готовы потратить, ₸</label>
                <input id="rd-budget" className="p3-input" type="number" inputMode="numeric" min="0" step="50000" value={p.budget} onChange={(e) => set('budget', e.target.value)} placeholder="1 500 000" data-testid="rd-budget" />
              </div>
              <div className="p3-chips" role="group" aria-label="Быстрый выбор бюджета">
                {BUDGET_PRESETS.map((b) => (
                  <button type="button" key={b} className="p3-chip" aria-pressed={toNum(p.budget) === b} onClick={() => set('budget', String(b))}>{b >= 1000000 ? `${String(b / 1000000).replace('.', ',')} млн` : `${b / 1000} тыс.`}</button>
                ))}
              </div>
            </div>
            <label className="p3-check">
              <input type="checkbox" checked={!!p.furnitureInBudget} onChange={(e) => set('furnitureInBudget', e.target.checked)} />
              <span className="p3-check-name">В эту сумму входят мебель и декор</span>
            </label>
            <div className="p3-field">
              <label htmlFor="rd-wishes">Пожелания</label>
              <textarea id="rd-wishes" className="p3-input rd-text" rows={3} maxLength={1000} value={p.wishes} onChange={(e) => set('wishes', e.target.value)} placeholder="Например: больше света, рабочее место у окна, оставить диван" />
            </div>
          </section>

          <section className="p3-panel rd-card" data-testid="rd-step2">
            <h3 className="p3-h3">Шаг 2. Концепт стиля</h3>
            <p className="p3-muted">Пример комнаты в выбранном стиле — чтобы увидеть настроение, цвета и материалы. Это не ваша комната: картинку рисует бесплатный сервис Pollinations по описанию (тип помещения и стиль), одна картинка раз в {CONCEPT_PAUSE_S} секунд, с его значком в углу. Ваши фото и данные туда не отправляются.</p>
            {conceptIds.length > 0 && (
              <div className="rd-concepts">
                {conceptIds.map((k) => (
                  <figure key={k} className="rd-concept">
                    <img src={concepts[k]} alt={`Концепт: ${(p.conceptMeta && p.conceptMeta[k]) || 'пример интерьера'}`} />
                    <figcaption>{(p.conceptMeta && p.conceptMeta[k]) || 'Пример'}</figcaption>
                    <button type="button" className="rd-shot-del" onClick={() => removeConcept(k)} aria-label="Убрать концепт">✕</button>
                  </figure>
                ))}
              </div>
            )}
            <div className="rd-actions">
              <button type="button" className="p3-btn p3-btn--gold" onClick={makeConcept} disabled={concept.busy || concept.wait > 0 || conceptIds.length >= MAX_CONCEPTS} data-testid="rd-concept">
                {concept.busy ? 'Рисуем, около 10 секунд…' : concept.wait > 0 ? `Следующая через ${concept.wait} с` : conceptIds.length ? 'Ещё вариант' : 'Показать концепт'}
              </button>
            </div>
            {concept.error && <p className="p3-field-error" role="alert">{concept.error}</p>}

            {ai.enabled && (
              <div className="rd-mine" data-testid="rd-mine">
                <h4 className="p3-h4">Ваша комната в этом стиле</h4>
                <p className="p3-muted">Берём ваше фото «Общий вид от входа» и перерисовываем отделку, мебель и свет в выбранном стиле — стены, окна и ракурс остаются. Это эскиз ИИ, а не проект: размеры и детали могут отличаться. Фото отправляется на обработку в Cloudflare Workers AI. Бесплатных картинок на сегодня: {ai.left}.</p>
                {mineIds.length > 0 && (
                  <div className="rd-concepts">
                    {shotForAi && (
                      <figure className="rd-concept"><img src={shotForAi} alt="Ваше фото комнаты" /><figcaption>Сейчас</figcaption></figure>
                    )}
                    {mineIds.map((k) => (
                      <figure key={k} className="rd-concept">
                        <a href={concepts[k]} target="_blank" rel="noreferrer"><img src={concepts[k]} alt={(p.conceptMeta && p.conceptMeta[k]) || 'Ваша комната в выбранном стиле'} /></a>
                        <figcaption>{(p.conceptMeta && p.conceptMeta[k]) || 'Ваша комната'}</figcaption>
                        <button type="button" className="rd-shot-del" onClick={() => removeConcept(k)} aria-label="Убрать вариант">✕</button>
                      </figure>
                    ))}
                  </div>
                )}
                <div className="rd-actions">
                  <button type="button" className="p3-btn p3-btn--gold" onClick={makeMine} disabled={mine.busy || ai.left <= 0 || mineIds.length >= MAX_CONCEPTS} data-testid="rd-mine-btn">
                    {mine.busy ? 'Рисуем вашу комнату, до минуты…' : ai.left <= 0 ? 'На сегодня картинки закончились' : mineIds.length ? 'Ещё вариант моей комнаты' : 'Показать мою комнату в этом стиле'}
                  </button>
                </div>
                {mine.error && <p className="p3-field-error" role="alert">{mine.error}</p>}
              </div>
            )}
          </section>

          <section className="p3-panel rd-card" data-testid="rd-step3">
            <h3 className="p3-h3">Шаг 3. Материалы, мебель и бригады</h3>
            <div className="rd-tier">
              <div className="p3-chips" role="group" aria-label="Уровень отделки">
                {['eco', 'std', 'prem'].map((k) => <button type="button" key={k} className="p3-chip" aria-pressed={tier === k} onClick={() => setTier(k)} data-testid={`rd-tier-${k}`}>{SCENARIO_NAMES[k]}</button>)}
              </div>
              <button type="button" className="p3-btn" onClick={buildLists} disabled={lists.busy} data-testid="rd-lists">{lists.busy ? 'Собираем…' : listsFresh ? 'Обновить списки' : 'Собрать списки'}</button>
            </div>
            {lists.error && <p className="p3-field-error" role="alert">{lists.error}</p>}
            {lists.results && !listsFresh && !lists.busy && <p className="p3-muted">Размеры или состав работ изменились — обновите списки.</p>}

            {listsFresh && (
              <>
                <div className="rd-block">
                  <h4 className="p3-h4">Материалы на ремонт <span>{materials.length ? `${materials.length} позиций, ${money(materials.reduce((s, m) => s + m.total, 0))}` : ''}</span></h4>
                  {materials.length === 0 ? <p className="p3-muted">В отмеченных работах материалов нет — отметьте стены, пол, потолок или свет.</p> : (
                    <div className="rd-table-wrap">
                      <table className="rd-table" data-testid="rd-materials">
                        <thead><tr><th>Материал</th><th className="r">Кол-во</th><th className="r">Цена</th><th className="r">Сумма</th></tr></thead>
                        <tbody>
                          {materials.map((m) => (
                            <tr key={m.name}>
                              <td>{m.url ? <a href={m.url} target="_blank" rel="noopener noreferrer">{m.name}</a> : m.name}{m.source && <em>{m.source}</em>}</td>
                              <td className="r">{String(m.qty).replace('.', ',')} {m.unit}</td><td className="r">{money(m.price)}</td><td className="r">{money(m.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {onOpenTool && <button type="button" className="p3-btn rd-more" onClick={() => onOpenTool('c-materials')}>Открыть маркетплейс материалов</button>}
                </div>

                <div className="rd-block">
                  <h4 className="p3-h4">Бригады <span>{p.city}</span></h4>
                  {brigades.length === 0 ? (
                    <p className="p3-muted">{lists.brigades ? 'В каталоге пока нет бригад под эти работы. Отправьте заявку на шаге 4 — менеджер QazGost подберёт исполнителя.' : 'Каталог бригад сейчас не отвечает. Заявку на шаге 4 всё равно можно отправить.'}</p>
                  ) : (
                    <ul className="rd-brigades" data-testid="rd-brigades">
                      {brigades.map((b) => (
                        <li key={b.id}>
                          <span><strong>{b.name}</strong><em>{[b.companyName, b.city, b.size ? `${b.size} чел.` : '', b.rating ? `рейтинг ${b.rating}` : ''].filter(Boolean).join(' · ')}</em></span>
                          {b.companyPhone && <a className="p3-btn" href={`tel:${String(b.companyPhone).replace(/[^+\d]/g, '')}`}>{b.companyPhone}</a>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {onOpenTool && <button type="button" className="p3-btn rd-more" onClick={() => onOpenTool('c-catalog')}>Весь каталог подрядчиков</button>}
                </div>
              </>
            )}

            <div className="rd-block">
              <h4 className="p3-h4">Мебель и декор <span>ориентир</span></h4>
              {furniture.length === 0 ? <p className="p3-muted">Мебель и декор не отмечены в «Что меняем».</p> : (
                <>
                  <div className="rd-table-wrap">
                    <table className="rd-table" data-testid="rd-furniture">
                      <thead><tr><th>Что нужно</th><th className="r">Кол-во</th><th className="r">Цена, «{SCENARIO_NAMES[tier]}»</th></tr></thead>
                      <tbody>
                        {furniture.map((f) => <tr key={f.id}><td>{f.title}</td><td className="r">{f.qty} {f.per}</td><td className="r">{range(f[tier])}</td></tr>)}
                        <tr className="sum"><td colSpan={2}>Всего примерно</td><td className="r">{range([furnitureSum.min, furnitureSum.max])}</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="p3-muted">Это примерные рыночные цены, а не предложения продавцов: по ним удобно прикинуть бюджет. Точные цены — у продавца мебели.</p>
                </>
              )}
            </div>
          </section>

          <section className="p3-panel rd-card" data-testid="rd-step4">
            <h3 className="p3-h3">Шаг 4. Итог и заявка</h3>
            {!estimateFresh ? <p className="p3-muted">Сначала соберите списки на шаге 3 или нажмите «Прикинуть» в задании — появится стоимость ремонта.</p> : (
              <>
                <dl className="rd-total" data-testid="rd-total">
                  <dt>Ремонт, «{SCENARIO_NAMES[tier]}»</dt><dd>{money(total.repair)}</dd>
                  <dt>Мебель и декор, ориентир{p.furnitureInBudget ? '' : ' (вне бюджета)'}</dt><dd>{furniture.length ? money(total.furniture) : '—'}</dd>
                  <dt className="big">Итого</dt><dd className="big">{money(total.total)}</dd>
                  <dt>Бюджет</dt><dd>{total.budget > 0 ? money(total.budget) : 'не указан'}</dd>
                </dl>
                <p className={`rd-verdict${total.ok === false ? ' warn' : ''}`}>{total.text}</p>
                {p.orderId ? (
                  <div className="p3-notice" data-kind="ok" role="status"><p>Заявка {p.orderId} отправлена {dateStr(p.orderAt || Date.now())}. {onOpenTool ? 'Статус и отклики — в «Моих заказах».' : ''}</p></div>
                ) : (
                  <p className="p3-muted">Заявка уйдёт менеджеру QazGost и исполнителям с вашим заданием и этими суммами. Предоплата не нужна.</p>
                )}
                <div className="rd-actions">
                  {!p.orderId && <button type="button" className="p3-btn p3-btn--gold" onClick={sendOrder} data-testid="rd-order">Отправить заявку</button>}
                  {p.orderId && onOpenTool && <button type="button" className="p3-btn" onClick={() => onOpenTool('c-orders')}>Открыть «Мои заказы»</button>}
                </div>
              </>
            )}
          </section>
        </div>

        <aside className="rd-side">
          <section className="p3-panel rd-card rd-brief" aria-label="Задание на редизайн">
            <h3 className="p3-h3">Задание на редизайн</h3>
            <div className="p3-field">
              <label htmlFor="rd-name">Название проекта</label>
              <input id="rd-name" className="p3-input" type="text" maxLength={80} value={p.name} onChange={(e) => set('name', e.target.value)} placeholder={defaultName(p)} />
            </div>
            <dl className="rd-kv">
              <dt>Фото</dt><dd>{photoCount ? `${photoCount} из ${SHOTS.length + MAX_EXTRA_PHOTOS}` : 'пока нет'}</dd>
              <dt>Помещение</dt><dd>{roomType(p.roomType) ? `${roomType(p.roomType).title}${geo.area > 0 ? `, ${String(geo.area).replace('.', ',')} м²` : ''}` : 'не выбрано'}</dd>
              <dt>Стиль</dt><dd>{style ? <span className="rd-kv-style"><span className="rd-palette rd-palette--s" aria-hidden="true">{style.palette.map((c) => <i key={c} style={{ background: c }} />)}</span>{style.title}</span> : 'не выбран'}</dd>
              <dt>Меняем</dt><dd>{scopeList.filter((s) => (p.scope || []).includes(s.id)).map((s) => s.title.toLowerCase()).join(', ') || 'ничего не отмечено'}</dd>
              <dt>Бюджет</dt><dd>{toNum(p.budget) > 0 ? `${money(p.budget)}${p.furnitureInBudget ? ' с мебелью' : ' без мебели'}` : 'не указан'}</dd>
            </dl>
            {style && <p className="p3-muted">Материалы стиля: {style.materials}.</p>}

            <div className="rd-est">
              <div className="rd-est-top">
                <strong>Ориентир по ремонту</strong>
                <button type="button" className="p3-btn" onClick={runEstimate} disabled={est.busy} data-testid="rd-estimate">{est.busy ? 'Считаем…' : estimateFresh ? 'Пересчитать' : 'Прикинуть'}</button>
              </div>
              {est.error && <p className="p3-field-error" role="alert">{est.error}</p>}
              {p.estimate && !estimateFresh && !est.busy && <p className="p3-muted">Размеры или состав работ изменились — пересчитайте.</p>}
              {estimateFresh && (
                <>
                  <ul className="rd-est-rows" data-testid="rd-est-rows">
                    {['eco', 'std', 'prem'].map((k) => (
                      <li key={k} className={verdict && verdict.fit === k ? 'fit' : ''}><span>{SCENARIO_NAMES[k]}</span><b>{money(p.estimate[k])}</b></li>
                    ))}
                  </ul>
                  {verdict && <p className={`rd-verdict${verdict.fit ? '' : ' warn'}`} data-testid="rd-verdict">{verdict.text}</p>}
                  <p className="p3-muted">Работы и материалы, без мебели и декора. Цены: {p.city}; расценки те же, что в «Оценке стоимости».</p>
                </>
              )}
              {!p.estimate && !est.error && <p className="p3-muted">Посчитаем ремонт в выбранном объёме по вашей площади и покажем, укладывается ли он в бюджет.</p>}
            </div>

            {problems.length > 0 && (
              <div className="p3-notice" data-kind="error" role="alert">
                <p>Чтобы сохранить проект: {problems.join('; ')}.</p>
              </div>
            )}
            <div className="rd-actions">
              <button type="button" className="p3-btn p3-btn--gold" onClick={save} data-testid="rd-save">{saved ? 'Сохранить изменения' : 'Сохранить проект'}</button>
              <button type="button" className="p3-btn" onClick={copyBrief}>Скопировать задание</button>
            </div>
          </section>

          <section className="p3-panel rd-card">
            <h3 className="p3-h3">Что можно сделать уже сейчас</h3>
            <div className="rd-links">
              <button type="button" className="p3-btn" onClick={toEstimate} data-testid="rd-to-estimate">Посчитать ремонт подробно</button>
              {onOpenTool && <button type="button" className="p3-btn" onClick={() => onOpenTool('c-catalog')}>Найти бригаду</button>}
              {onOpenTool && <button type="button" className="p3-btn" onClick={() => onOpenTool('c-materials')}>Посмотреть материалы</button>}
            </div>
            <p className="p3-muted">Проект и фото хранятся в этом браузере. На сервер уходит только заявка с шага 4.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
