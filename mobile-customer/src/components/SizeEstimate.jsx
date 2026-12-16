// Расчёт сметы по размерам — тот же расчёт, что в «Оценке стоимости» на сайте
// (GET /api/v1/estimate/techmaps, POST /api/v1/estimate/calc). Работает без ИИ и без фото.
//
// Файл одинаковый в mobile-customer и mobile-engineer: правите один — скопируйте во второй.
// Использует только общий набор классов qz-* и свои стили с приставкой sze-.
import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, RefreshCw } from 'lucide-react';

const CACHE_KEY = 'qazgost_techmaps_cache';
const DRAFT_KEY = 'qazgost_size_estimate';
const SIZE_DEFAULTS = { doorW: 0.9, doorH: 2.1, winW: 1.5, winH: 1.5 };

const num = (v) => {
  const n = Number(String(v ?? '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : 0;
};
const money = (v) => `${Math.round(Number(v) || 0).toLocaleString('ru-RU')} ₸`;
const qtyStr = (v) => (Number(v) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const mStr = (v) => String(Math.round((Number(v) || 0) * 100) / 100).replace('.', ',');

const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* хранилище недоступно */ } };

async function request(url, options, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  let res;
  try {
    res = await fetch(url, { ...options, signal: ctl.signal });
  } catch (e) {
    throw new Error(e && e.name === 'AbortError'
      ? 'Сервер не ответил вовремя. Проверьте интернет и повторите.'
      : 'Нет связи с сервером расчёта. Проверьте интернет.');
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try { data = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) throw new Error((data && (data.error || data.message)) || `Сервер расчёта ответил ошибкой ${res.status}`);
  return data;
}

/** Собирает тело запроса расчёта. Вынесено отдельно, чтобы его можно было проверить без экрана. */
export function buildCalcBody({ sel, form, city, mode, params }) {
  const [kind, id] = String(sel || '').split(':');
  const geometry = {
    area: num(form.area), perimeter: num(form.perimeter), height: num(form.height) || 2.7,
    doors: Math.max(0, Math.round(num(form.doors))), windows: Math.max(0, Math.round(num(form.windows))),
    inner: Math.max(0, num(form.inner)),
  };
  ['doorW', 'doorH', 'winW', 'winH'].forEach((k) => { if (num(form[k]) > 0) geometry[k] = num(form[k]); });
  return { ...(kind === 'c' ? { complex: id } : { category: id }), geometry, params: params || {}, city, mode };
}

/** Примерный периметр по площади: комната 4×3 → 1,04 от квадрата; берём небольшой запас. */
export const roughPerimeter = (area) => Math.round(4.2 * Math.sqrt(Math.max(0, num(area))) * 10) / 10;

const STYLE = `
.sze-grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.sze-grid4 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.sze-link { background: none; border: 0; padding: 6px 0; color: var(--accent); font: inherit; font-size: var(--fs-xs, 12px); font-weight: 600; text-align: left; }
.sze-details { border: 1px solid var(--line); border-radius: var(--r-md); padding: 0 12px; }
.sze-details > summary { list-style: none; cursor: pointer; padding: 12px 0; font-size: var(--fs-sm); font-weight: 600; color: var(--text-2); display: flex; justify-content: space-between; gap: 8px; }
.sze-details > summary::-webkit-details-marker { display: none; }
.sze-details > summary::after { content: '▾'; color: var(--text-3); }
.sze-details[open] > summary::after { content: '▴'; }
.sze-details > div { padding-bottom: 12px; display: grid; gap: 10px; }
.sze-total { display: grid; gap: 4px; padding: 16px; border-radius: var(--r-lg); border: 1px solid var(--accent-line); background: var(--accent-soft); }
.sze-total strong { font-size: 30px; font-weight: 800; letter-spacing: -0.02em; color: var(--accent); font-variant-numeric: tabular-nums; }
.sze-stage { display: flex; justify-content: space-between; gap: 10px; padding: 10px 0 4px; font-size: var(--fs-xs, 12px); font-weight: 700; color: var(--text-2); border-bottom: 1px solid var(--line); }
.sze-items { list-style: none; margin: 0; padding: 0; display: grid; }
.sze-items li { display: flex; align-items: flex-start; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.sze-items li > span:first-child { flex: 1; min-width: 0; display: grid; gap: 2px; }
.sze-items strong { font-size: var(--fs-sm); font-weight: 600; }
.sze-items em { font-style: normal; font-size: var(--fs-xs, 12px); color: var(--text-3); }
.sze-sum { font-size: var(--fs-sm); font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sze-notes { margin: 0; padding-left: 18px; display: grid; gap: 6px; font-size: var(--fs-xs, 12px); color: var(--text-2); }
.sze-warn { color: #f5b74a; }
.sze-error { margin: 0; padding: 10px 12px; border-radius: var(--r-md); border: 1px solid rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.1); color: #fca5a5; font-size: var(--fs-sm); }
.sze-test { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line); color: var(--text-3); white-space: nowrap; }
`;

export default function SizeEstimate({ serverUrl, headers, defaultCity = 'Караганда', renderActions }) {
  const draft = useMemo(() => readJSON(DRAFT_KEY) || {}, []);
  const [catalog, setCatalog] = useState(() => readJSON(CACHE_KEY));
  const [catalogError, setCatalogError] = useState('');
  const [sel, setSel] = useState(draft.sel || '');
  const [form, setForm] = useState({ area: '', perimeter: '', height: '2.7', doors: '1', windows: '1', inner: '', doorW: '', doorH: '', winW: '', winH: '', ...(draft.form || {}) });
  const [city, setCity] = useState(draft.city || defaultCity);
  const [mode, setMode] = useState(draft.mode === 'fast' ? 'fast' : 'full');
  const [params, setParams] = useState({});
  const [roughUsed, setRoughUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [scenarioId, setScenarioId] = useState('std');
  const [showWhy, setShowWhy] = useState(false);

  const base = String(serverUrl || '').replace(/\/+$/, '');

  const loadCatalog = () => {
    setCatalogError('');
    request(`${base}/api/v1/estimate/techmaps`, { headers: { Accept: 'application/json', ...(headers || {}) } }, 20000)
      .then((d) => { if (d && Array.isArray(d.techmaps)) { setCatalog(d); writeJSON(CACHE_KEY, d); } })
      .catch((e) => setCatalogError(e.message));
  };
  useEffect(loadCatalog, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  const techmaps = catalog?.techmaps || [];
  const complexes = catalog?.complexes || [];
  const cities = useMemo(() => Object.keys(catalog?.regions || {}).sort((a, b) => a.localeCompare(b, 'ru')), [catalog]);
  const groups = useMemo(() => {
    const m = new Map();
    techmaps.forEach((t) => { if (!m.has(t.group)) m.set(t.group, []); m.get(t.group).push(t); });
    return [...m.entries()];
  }, [techmaps]);

  // вид работ по умолчанию — когда справочник пришёл, а выбор пуст или устарел
  useEffect(() => {
    if (!catalog) return;
    const ok = complexes.some((c) => `c:${c.id}` === sel) || techmaps.some((t) => `t:${t.id}` === sel);
    if (!ok) setSel(complexes[0] ? `c:${complexes[0].id}` : techmaps[0] ? `t:${techmaps[0].id}` : '');
  }, [catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (cities.length && !cities.includes(city)) setCity(cities.includes(defaultCity) ? defaultCity : cities[0]);
  }, [cities]); // eslint-disable-line react-hooks/exhaustive-deps

  const [kind, selId] = String(sel).split(':');
  const techmap = kind === 't' ? techmaps.find((t) => t.id === selId) : null;
  const complex = kind === 'c' ? complexes.find((c) => c.id === selId) : null;
  const title = techmap?.title || complex?.title || '';

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setParam = (k, v) => setParams((p) => ({ ...p, [k]: v }));
  useEffect(() => { setParams({}); }, [sel]);

  const run = async () => {
    setError('');
    if (!sel) return setError(catalogError || 'Справочник работ ещё загружается — подождите пару секунд.');
    if (num(form.area) <= 0) return setError('Укажите площадь пола в квадратных метрах.');
    if (num(form.perimeter) <= 0) return setError('Укажите периметр — сумму длин всех стен по контуру. Если не знаете, нажмите «Посчитать примерно по площади».');
    const sent = {};
    (techmap?.params || []).forEach((p) => { if (params[p.key] !== undefined && params[p.key] !== '') sent[p.key] = num(params[p.key]); });
    const body = buildCalcBody({ sel, form, city, mode, params: sent });
    setBusy(true);
    try {
      const data = await request(`${base}/api/v1/estimate/calc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(headers || {}) },
        body: JSON.stringify(body),
      }, 45000);
      if (!data || !Array.isArray(data.scenarios) || !data.scenarios.length) throw new Error('Сервер вернул пустой расчёт. Проверьте размеры и повторите.');
      setResult(data);
      setScenarioId(data.scenarios.some((s) => s.id === 'std') ? 'std' : data.scenarios[0].id);
      writeJSON(DRAFT_KEY, { sel, form, city, mode });
    } catch (e) {
      setError(e.message || 'Не удалось посчитать смету.');
    } finally {
      setBusy(false);
    }
  };

  const scenario = result ? (result.scenarios.find((s) => s.id === scenarioId) || result.scenarios[0]) : null;
  const stages = useMemo(() => {
    if (!scenario) return [];
    const m = new Map();
    (scenario.items || []).forEach((it) => {
      const k = it.stage || 'Прочее';
      if (!m.has(k)) m.set(k, { stage: k, total: 0, items: [] });
      const g = m.get(k); g.items.push(it); g.total += Number(it.total) || 0;
    });
    return [...m.values()];
  }, [scenario]);

  const estimate = useMemo(() => {
    if (!result || !scenario) return null;
    const g = result.geometry || {};
    const days = result.schedule && result.schedule[scenario.id] ? Math.ceil(Number(result.schedule[scenario.id].days) || 0) : 0;
    return {
      bySize: true,
      source: 'Расчёт по размерам QazGost',
      title: result.title || title,
      categoryName: `${result.title || title}, «${scenario.name}»`,
      scenario: scenario.name,
      city: result.city || city,
      total: Math.round(scenario.total || 0),
      works: Math.round(scenario.works || 0),
      materials: Math.round(scenario.materials || 0),
      equipment: Math.round(scenario.equipment || 0),
      contingency: Math.round(scenario.reserve || 0),
      days,
      items: (scenario.items || []).map((it) => ({ name: it.name, qty: it.qty, unit: it.unit, unitPrice: it.price, total: it.total, stage: it.stage, kind: it.kind })),
      insights: result.assumptions || [],
      geometry: g,
      sizeText: `${mStr(g.area)} м², периметр ${mStr(g.perimeter)} м${g.inner ? `, перегородки ${mStr(g.inner)} м` : ''}, высота ${mStr(g.height)} м`,
    };
  }, [result, scenario, title, city]);

  const warns = (result?.audit?.checks || []).filter((c) => c.level && c.level !== 'ok');

  if (!catalog) {
    return (
      <div className="qz-stack">
        <style>{STYLE}</style>
        {catalogError
          ? <><p className="sze-error" role="alert">{catalogError}</p><button type="button" className="qz-btn is-block" onClick={loadCatalog}><RefreshCw size={16} aria-hidden="true" /> Повторить</button></>
          : <p className="qz-small qz-muted">Загружаем справочник работ…</p>}
      </div>
    );
  }

  if (result && scenario && estimate) {
    return (
      <div className="qz-stack">
        <style>{STYLE}</style>
        <div className="qz-segmented" role="tablist" aria-label="Сценарий">
          {result.scenarios.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === scenario.id} onClick={() => setScenarioId(s.id)}>{s.name}</button>
          ))}
        </div>
        <div className="sze-total">
          <span className="qz-small qz-muted">{estimate.title} · {estimate.city}</span>
          <strong>{money(scenario.total)}</strong>
          <span className="qz-small qz-muted">
            {scenario.perM2 > 0 && <>{money(scenario.perM2)} за м² пола</>}
            {estimate.days > 0 && <> · около {estimate.days} дн.</>}
          </span>
          <span className="qz-xs qz-faint">{estimate.sizeText}</span>
        </div>
        {scenario.note && <p className="qz-xs qz-faint" style={{ margin: 0 }}>{scenario.note}</p>}
        <dl className="qz-kv qz-card">
          <dt>Работы</dt><dd>{money(scenario.works)}</dd>
          <dt>Материалы</dt><dd>{money(scenario.materials)}</dd>
          {scenario.equipment > 0 && <><dt>Техника</dt><dd>{money(scenario.equipment)}</dd></>}
          {scenario.reserve > 0 && <><dt>Запас на непредвиденное</dt><dd>{money(scenario.reserve)}</dd></>}
        </dl>

        <div>
          {stages.map((g) => (
            <div key={g.stage}>
              <div className="sze-stage"><span>{g.stage}</span><span>{money(g.total)}</span></div>
              <ul className="sze-items">
                {g.items.map((it, i) => (
                  <li key={`${it.category || ""}-${it.key || ""}-${i}`}>
                    <span>
                      <strong>{it.name}</strong>
                      <em>{qtyStr(it.qty)} {it.unit} × {money(it.price)}{it.verified === false ? ' · цена ориентировочная' : ''}</em>
                      {showWhy && it.why && <em>{it.why}</em>}
                    </span>
                    <span className="sze-sum">{money(it.total)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <button type="button" className="sze-link" onClick={() => setShowWhy((v) => !v)}>{showWhy ? 'Скрыть расчёт объёмов' : 'Показать, как посчитан каждый объём'}</button>
        </div>

        {warns.length > 0 && (
          <div className="qz-card">
            <h3 className="qz-h3" style={{ marginBottom: 8 }}>На что обратить внимание</h3>
            <ul className="sze-notes sze-warn">{warns.map((c, i) => <li key={i}>{c.text}</li>)}</ul>
          </div>
        )}
        {(result.assumptions || []).length > 0 && (
          <details className="sze-details">
            <summary>Что принято в расчёте</summary>
            <div><ul className="sze-notes">{result.assumptions.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
          </details>
        )}
        <p className="qz-xs qz-faint" style={{ margin: 0 }}>
          Цены {result.priceDate ? `на ${result.priceDate}` : 'рыночные'}, коэффициент города ×{mStr(result.regionCoef || 1)}. Смета предварительная: точную цену бригада назовёт после осмотра.
        </p>
        {renderActions && renderActions(estimate)}
        <button type="button" className="qz-btn is-block" onClick={() => setResult(null)}>Изменить данные</button>
      </div>
    );
  }

  const sizeIn = (k) => (
    <input className="qz-input" type="number" inputMode="decimal" min="0.4" max="6" step="0.05" value={form[k]} placeholder={String(SIZE_DEFAULTS[k]).replace('.', ',')} onChange={(e) => set(k, e.target.value)} data-testid={`sze-${k}`} />
  );

  return (
    <div className="qz-stack">
      <style>{STYLE}</style>
      <label className="qz-field">
        <span className="qz-label">Вид работ</span>
        <select className="qz-select" value={sel} onChange={(e) => setSel(e.target.value)} data-testid="sze-sel">
          {complexes.length > 0 && <optgroup label="Под ключ">{complexes.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.title}</option>)}</optgroup>}
          {groups.map(([g, list]) => <optgroup key={g} label={g}>{list.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.title}</option>)}</optgroup>)}
        </select>
        {techmap?.baseLabel && <span className="qz-xs qz-faint">Что мерить: {techmap.baseLabel.toLowerCase()}</span>}
      </label>

      <div className="qz-grid-2">
        <label className="qz-field">
          <span className="qz-label">Площадь пола, м²</span>
          <input className="qz-input" type="number" inputMode="decimal" min="0" value={form.area} onChange={(e) => set('area', e.target.value)} placeholder="Например, 42" data-testid="sze-area" />
        </label>
        <label className="qz-field">
          <span className="qz-label">Периметр, м</span>
          <input className="qz-input" type="number" inputMode="decimal" min="0" value={form.perimeter} onChange={(e) => { set('perimeter', e.target.value); setRoughUsed(false); }} placeholder="Сумма длин стен" data-testid="sze-perimeter" />
        </label>
      </div>
      <button type="button" className="sze-link" disabled={num(form.area) <= 0} onClick={() => { set('perimeter', String(roughPerimeter(form.area))); setRoughUsed(true); }} data-testid="sze-rough">
        Не знаю периметр — посчитать примерно по площади
      </button>
      {roughUsed && <span className="qz-xs qz-faint">Примерно, как для комнаты, близкой к квадрату. Точнее — сложите длины всех стен по контуру.</span>}

      <div className="sze-grid3">
        <label className="qz-field">
          <span className="qz-label">Высота, м</span>
          <input className="qz-input" type="number" inputMode="decimal" min="2" max="30" step="0.05" value={form.height} onChange={(e) => set('height', e.target.value)} data-testid="sze-height" />
        </label>
        <label className="qz-field">
          <span className="qz-label">Двери, шт</span>
          <input className="qz-input" type="number" inputMode="numeric" min="0" step="1" value={form.doors} onChange={(e) => set('doors', e.target.value)} data-testid="sze-doors" />
        </label>
        <label className="qz-field">
          <span className="qz-label">Окна, шт</span>
          <input className="qz-input" type="number" inputMode="numeric" min="0" step="1" value={form.windows} onChange={(e) => set('windows', e.target.value)} data-testid="sze-windows" />
        </label>
      </div>

      <label className="qz-field">
        <span className="qz-label">Внутренние перегородки, м</span>
        <input className="qz-input" type="number" inputMode="decimal" min="0" max="2000" step="0.5" value={form.inner} onChange={(e) => set('inner', e.target.value)} placeholder="0 — если считаете одну комнату" data-testid="sze-inner" />
        <span className="qz-xs qz-faint">Для квартиры или дома целиком: сложите длины всех стен между комнатами. Их отделывают с двух сторон.</span>
      </label>

      <details className="sze-details" open={!!(num(form.doorW) || num(form.doorH) || num(form.winW) || num(form.winH))}>
        <summary data-testid="sze-openings">Размеры проёмов: дверь {mStr(num(form.doorW) || 0.9)}×{mStr(num(form.doorH) || 2.1)} м, окно {mStr(num(form.winW) || 1.5)}×{mStr(num(form.winH) || 1.5)} м</summary>
        <div>
          <div className="sze-grid4">
            <label className="qz-field"><span className="qz-label">Дверь: ширина, м</span>{sizeIn('doorW')}</label>
            <label className="qz-field"><span className="qz-label">Дверь: высота, м</span>{sizeIn('doorH')}</label>
            <label className="qz-field"><span className="qz-label">Окно: ширина, м</span>{sizeIn('winW')}</label>
            <label className="qz-field"><span className="qz-label">Окно: высота, м</span>{sizeIn('winH')}</label>
          </div>
          <span className="qz-xs qz-faint">Пусто — стандартный размер. Проёмы вычитаются из площади стен. Если они разные, укажите средний размер.</span>
        </div>
      </details>

      {techmap && (techmap.params || []).length > 0 && (
        <details className="sze-details">
          <summary>Состав работ: {techmap.params.length} настроек</summary>
          <div>
            {techmap.params.map((p) => (
              <label className="qz-field" key={p.key}>
                <span className="qz-label">{p.label}</span>
                {Array.isArray(p.options) && p.options.length > 0 ? (
                  <select className="qz-select" value={params[p.key] ?? p.default} onChange={(e) => setParam(p.key, e.target.value)}>
                    {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : (
                  <input className="qz-input" type="number" inputMode="decimal" min={p.min} max={p.max} value={params[p.key] ?? ''} placeholder={`по умолчанию ${mStr(p.default)}`} onChange={(e) => setParam(p.key, e.target.value)} />
                )}
              </label>
            ))}
          </div>
        </details>
      )}
      {complex && <span className="qz-xs qz-faint">Состав работ — стандартный для «{complex.title}»: {complex.parts.map((id) => (techmaps.find((t) => t.id === id)?.title || id).toLowerCase()).join(', ')}.</span>}

      <div className="qz-grid-2">
        <label className="qz-field">
          <span className="qz-label">Город</span>
          <select className="qz-select" value={city} onChange={(e) => setCity(e.target.value)} data-testid="sze-city">{cities.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <div className="qz-field">
          <span className="qz-label">Расчёт</span>
          <div className="qz-segmented" role="tablist" aria-label="Подробность расчёта">
            <button type="button" role="tab" aria-selected={mode === 'fast'} onClick={() => setMode('fast')}>Быстрый</button>
            <button type="button" role="tab" aria-selected={mode === 'full'} onClick={() => setMode('full')}>Полный</button>
          </div>
        </div>
      </div>
      <span className="qz-xs qz-faint">{mode === 'full' ? 'Полный: с проверкой размеров, сроком работ и замечаниями.' : 'Быстрый: только объёмы и цены.'}</span>

      {error && <p className="sze-error" role="alert">{error}</p>}
      <button type="button" className="qz-btn is-primary is-block" onClick={run} disabled={busy} data-testid="sze-run">
        <Calculator size={18} aria-hidden="true" /> {busy ? 'Считаем смету…' : 'Рассчитать смету'}
      </button>
    </div>
  );
}
