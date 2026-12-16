// «Редизайн интерьера» для заказчика — тестовая версия, шаг 1 из 4:
// съёмка комнаты, тип помещения, размеры, стиль, объём изменений и бюджет → сохранённое задание.
// Варианты дизайна по фото (шаг 2), материалы-мебель-бригады (шаг 3) и заявка (шаг 4) добавляются позже.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../plan3d/Plan3D.css';
import './Redesign.css';
import { loadTechmaps, calcSmeta, shrinkPhoto } from '../smeta/smetaApi';
import {
  ROOM_TYPES, SHOTS, STYLES, MAX_EXTRA_PHOTOS, BUDGET_PRESETS, SCENARIO_NAMES, EMPTY_PROJECT,
  scopeFor, roomGeometry, estimateParts, sumEstimates, budgetVerdict, defaultName, missing, briefText,
  roughPerimeter, styleOf, roomType, money, toNum,
} from '../../interior/redesign';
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

const NEXT_STEPS = [
  { n: 2, title: 'Варианты дизайна по фото', text: 'По вашим снимкам — несколько вариантов комнаты в выбранном стиле.' },
  { n: 3, title: 'Материалы, мебель и бригады', text: 'Под выбранный вариант: материалы из маркетплейса, мебель и бригады в вашем городе.' },
  { n: 4, title: 'Бюджет и заявка', text: 'Итог по деньгам и заявка подрядчику одной кнопкой.' },
];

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
    loadPhotos(p.id).then((map) => { if (alive) setPhotos(map); });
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
    setProblems([]);
    setNotice(null);
    setEst({ busy: false, error: '' });
  };

  const removeProject = (id) => {
    const next = projects.filter((x) => x.id !== id);
    writeJSON(LIST_KEY, next);
    setProjects(next);
    setAskDelete('');
    if (id === p.id) { setP({ ...EMPTY_PROJECT, id: newId(), city: p.city }); setThumbs({}); setPhotos({}); }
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
          <p className="p3-sub">Снимите комнату, выберите стиль и бюджет — получится задание на редизайн. Сейчас работает первый шаг; варианты дизайна по фото, подбор материалов, мебели и бригад появятся следующими.</p>
        </div>
        <ol className="rd-steps" aria-label="Шаги редизайна">
          <li className="on"><b>1</b><span><strong>Комната и пожелания</strong><em>работает</em></span></li>
          {NEXT_STEPS.map((s) => <li key={s.n}><b>{s.n}</b><span><strong>{s.title}</strong><em>в разработке</em></span></li>)}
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
            <p className="p3-muted">Проект хранится в этом браузере. Когда заработают следующие шаги, он откроется здесь же.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
