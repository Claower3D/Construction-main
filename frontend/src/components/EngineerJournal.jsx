import React, { useMemo, useRef, useState } from 'react';
import { csvCell, escapeHtml, genId, localDateKey } from '../services/platformUtils';
import './EngineerJournal.css';

// Рабочие журналы инженера: расходы, замеры, фото. Записи делает сам инженер,
// хранятся в этом браузере. Раньше здесь были образцы, а кнопки только показывали сообщение.

const read = (key, def) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : def; } catch { return def; } };
const userKey = (user) => String(user?.id || user?.email || 'local');
const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₸`;
const num = (v) => Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
const dateRu = (d) => String(d || '').split('-').reverse().join('.');

function useJournal(name, user, def) {
  const key = `qazgost_eng_${name}_${userKey(user)}`;
  const [value, setValue] = useState(() => read(key, def));
  const [error, setError] = useState('');
  const save = (next) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setValue(next); setError('');
      return true;
    } catch {
      setError('Не сохранилось: в браузере закончилось место. Удалите лишние снимки и повторите.');
      return false;
    }
  };
  return [value, save, error];
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const saveCsv = (name, rows) => download(name, `\uFEFF${rows.map((r) => r.map(csvCell).join(';')).join('\r\n')}`, 'text/csv;charset=utf-8');

const Note = () => <p className="ej-note">Записи хранятся в этом браузере. Чтобы передать их дальше, скачайте файл.</p>;

const EXP_CATS = ['Материалы', 'Аренда техники', 'Оплата бригад', 'Транспорт', 'Прочее'];

export function EngineerExpenses({ currentUser }) {
  const [data, save, error] = useJournal('expenses', currentUser, { plan: 0, items: [] });
  const items = Array.isArray(data.items) ? data.items : [];
  const empty = { category: EXP_CATS[0], name: '', amount: '', date: localDateKey() };
  const [form, setForm] = useState(null);
  const [plan, setPlan] = useState(data.plan ? String(data.plan) : '');
  const fact = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const rest = (Number(data.plan) || 0) - fact;
  const ok = form && form.name.trim() && num(form.amount) > 0;
  const submit = (e) => {
    e.preventDefault();
    if (!ok) return;
    if (save({ ...data, items: [{ id: genId('exp'), category: form.category, name: form.name.trim(), amount: Math.round(num(form.amount)), date: form.date || localDateKey() }, ...items] })) setForm(null);
  };
  return (
    <div className="tab-view-container ej">
      <div className="view-header-bar">
        <h2 className="view-title"><span className="icon-title">💰</span> Учёт расходов</h2>
        <div className="header-actions-right">
          <button type="button" className="btn-glass-dark" disabled={!items.length} onClick={() => saveCsv('rashody.csv', [['Дата', 'Категория', 'Наименование', 'Сумма, ₸'], ...items.map((i) => [dateRu(i.date), i.category, i.name, i.amount]), ['', '', 'Итого', fact]])}>Скачать CSV</button>
          <button type="button" className="btn-primary-action" onClick={() => setForm(empty)}>+ Добавить расход</button>
        </div>
      </div>
      <div className="ej-kpis">
        <label className="ej-kpi"><span>План, ₸</span>
          <input inputMode="numeric" value={plan} placeholder="введите бюджет" onChange={(e) => setPlan(e.target.value)} onBlur={() => save({ ...data, plan: Math.max(0, Math.round(num(plan) || 0)) })} />
        </label>
        <div className="ej-kpi"><span>Потрачено</span><strong>{money(fact)}</strong></div>
        <div className="ej-kpi"><span>{rest < 0 ? 'Перерасход' : 'Остаток'}</span><strong className={rest < 0 ? 'is-bad' : ''}>{data.plan ? money(Math.abs(rest)) : '—'}</strong></div>
      </div>
      {form && (
        <form className="ej-form" onSubmit={submit}>
          <label>Категория<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{EXP_CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="ej-wide">Наименование<input autoFocus value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Сумма, ₸<input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
          <label>Дата<input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <div className="ej-form-actions"><button type="submit" className="btn-primary-action" disabled={!ok}>Сохранить</button><button type="button" className="btn-glass-dark" onClick={() => setForm(null)}>Отмена</button></div>
        </form>
      )}
      {error && <p className="ej-error" role="alert">{error}</p>}
      {items.length === 0 ? <p className="ej-empty">Расходов пока нет. Добавьте первый — итог и остаток посчитаются сами.</p> : (
        <div className="ej-table-wrap"><table className="ej-table">
          <thead><tr><th>Дата</th><th>Категория</th><th>Наименование</th><th className="num">Сумма</th><th aria-label="Действия" /></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id}><td>{dateRu(i.date)}</td><td>{i.category}</td><td>{i.name}</td><td className="num">{money(i.amount)}</td><td><button type="button" className="ej-del" aria-label={`Удалить: ${i.name}`} onClick={() => save({ ...data, items: items.filter((x) => x.id !== i.id) })}>×</button></td></tr>)}</tbody>
        </table></div>
      )}
      <Note />
    </div>
  );
}

export function EngineerMeasures({ currentUser }) {
  const [data, save, error] = useJournal('measures', currentUser, { items: [] });
  const items = Array.isArray(data.items) ? data.items : [];
  const empty = { object: items[0]?.object || '', parameter: '', unit: 'мм', norm: '', tol: '', fact: '' };
  const [form, setForm] = useState(null);
  const ok = form && form.object.trim() && form.parameter.trim() && Number.isFinite(num(form.norm)) && String(form.norm).trim() !== '' && Number.isFinite(num(form.fact)) && String(form.fact).trim() !== '';
  const view = (m) => { const dev = Math.round((m.fact - m.norm) * 1000) / 1000; return { dev, bad: m.tol !== null && Math.abs(dev) > m.tol }; };
  const submit = (e) => {
    e.preventDefault();
    if (!ok) return;
    const tol = String(form.tol).trim() === '' || !Number.isFinite(num(form.tol)) ? null : Math.abs(num(form.tol));
    if (save({ items: [{ id: genId('ms'), date: localDateKey(), object: form.object.trim(), parameter: form.parameter.trim(), unit: form.unit.trim(), norm: num(form.norm), tol, fact: num(form.fact) }, ...items] })) setForm(null);
  };
  const state = (m) => (m.tol === null ? 'Допуск не задан' : view(m).bad ? 'Вне допуска' : 'В допуске');
  return (
    <div className="tab-view-container ej">
      <div className="view-header-bar">
        <h2 className="view-title"><span className="icon-title">📐</span> Технические замеры ({items.length})</h2>
        <div className="header-actions-right">
          <button type="button" className="btn-glass-dark" disabled={!items.length} onClick={() => saveCsv('zamery.csv', [['Дата', 'Объект', 'Параметр', 'Ед.', 'По проекту', 'Допуск ±', 'Факт', 'Отклонение', 'Итог'], ...items.map((m) => [dateRu(m.date), m.object, m.parameter, m.unit, m.norm, m.tol ?? '', m.fact, view(m).dev, state(m)])])}>Скачать CSV</button>
          <button type="button" className="btn-primary-action" onClick={() => setForm(empty)}>+ Добавить замер</button>
        </div>
      </div>
      {form && (
        <form className="ej-form" onSubmit={submit}>
          <label className="ej-wide">Объект<input autoFocus value={form.object} maxLength={120} onChange={(e) => setForm({ ...form, object: e.target.value })} /></label>
          <label className="ej-wide">Параметр<input value={form.parameter} maxLength={120} placeholder="например: толщина стяжки" onChange={(e) => setForm({ ...form, parameter: e.target.value })} /></label>
          <label>Ед. изм.<input value={form.unit} maxLength={10} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>
          <label>По проекту<input inputMode="decimal" value={form.norm} onChange={(e) => setForm({ ...form, norm: e.target.value })} /></label>
          <label>Допуск ±<input inputMode="decimal" value={form.tol} onChange={(e) => setForm({ ...form, tol: e.target.value })} /></label>
          <label>Факт<input inputMode="decimal" value={form.fact} onChange={(e) => setForm({ ...form, fact: e.target.value })} /></label>
          <div className="ej-form-actions"><button type="submit" className="btn-primary-action" disabled={!ok}>Сохранить</button><button type="button" className="btn-glass-dark" onClick={() => setForm(null)}>Отмена</button></div>
        </form>
      )}
      {error && <p className="ej-error" role="alert">{error}</p>}
      {items.length === 0 ? <p className="ej-empty">Замеров пока нет. Введите проектное и фактическое значение — отклонение посчитается само.</p> : (
        <div className="ej-table-wrap"><table className="ej-table">
          <thead><tr><th>Дата</th><th>Объект</th><th>Параметр</th><th className="num">По проекту</th><th className="num">Факт</th><th className="num">Отклонение</th><th>Итог</th><th aria-label="Действия" /></tr></thead>
          <tbody>{items.map((m) => { const v = view(m); return <tr key={m.id}><td>{dateRu(m.date)}</td><td>{m.object}</td><td>{m.parameter}</td><td className="num">{m.norm}{m.tol !== null ? ` ± ${m.tol}` : ''} {m.unit}</td><td className="num">{m.fact} {m.unit}</td><td className="num">{v.dev > 0 ? '+' : ''}{v.dev}</td><td className={v.bad ? 'is-bad' : ''}>{state(m)}</td><td><button type="button" className="ej-del" aria-label={`Удалить: ${m.parameter}`} onClick={() => save({ items: items.filter((x) => x.id !== m.id) })}>×</button></td></tr>; })}</tbody>
        </table></div>
      )}
      <Note />
    </div>
  );
}

const STAGES = ['До начала', 'Замеры', 'В процессе', 'Скрытые работы', 'После завершения'];

// снимок ужимаем до 1000 px, иначе память браузера кончится на первых кадрах
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } finally { URL.revokeObjectURL(url); }
}

export function EngineerMedia({ currentUser }) {
  const [data, save, error] = useJournal('media', currentUser, { items: [] });
  const items = useMemo(() => (Array.isArray(data.items) ? data.items : []), [data]);
  const [stage, setStage] = useState(STAGES[0]);
  const [warn, setWarn] = useState('');
  const input = useRef(null);
  const shownItems = items.filter((i) => i.stage === stage);
  const add = async (e) => {
    const files = [...e.target.files]; e.target.value = ''; setWarn('');
    const next = []; let bad = 0;
    for (const f of files) {
      try { next.push({ id: genId('ph'), stage, date: localDateKey(), name: f.name.slice(0, 80), src: await shrink(f) }); } catch { bad += 1; }
    }
    if (bad) setWarn('Часть файлов не открылась как фото. Подойдут JPG и PNG.');
    if (next.length) save({ items: [...items, ...next] });
  };
  const report = () => {
    const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Фотоотчёт</title><style>body{font:16px sans-serif;margin:32px;color:#111}h2{margin:28px 0 12px}.g{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0;break-inside:avoid}img{width:100%;border-radius:8px}figcaption{color:#555;font-size:13px;margin-top:4px}</style><h1>Фотоотчёт</h1><p>${escapeHtml(currentUser?.name || '')} · ${dateRu(localDateKey())}</p>${STAGES.map((s) => { const l = items.filter((i) => i.stage === s); return l.length ? `<h2>${s}</h2><div class="g">${l.map((i) => `<figure><img src="${i.src}" alt=""><figcaption>${dateRu(i.date)} · ${escapeHtml(i.name)}</figcaption></figure>`).join('')}</div>` : ''; }).join('')}</html>`;
    download('fotootchet.html', html, 'text/html;charset=utf-8');
  };
  return (
    <div className="tab-view-container ej">
      <div className="view-header-bar">
        <h2 className="view-title"><span className="icon-title">📸</span> Фотофиксация объекта</h2>
        <div className="header-actions-right">
          <button type="button" className="btn-glass-dark" disabled={!items.length} onClick={report}>Скачать фотоотчёт</button>
          <button type="button" className="btn-primary-action" onClick={() => input.current?.click()}>+ Загрузить снимки</button>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={add} />
        </div>
      </div>
      <div className="ej-chips" role="group" aria-label="Этап съёмки">
        {STAGES.map((s) => <button key={s} type="button" aria-pressed={stage === s} className={`filter-chip${stage === s ? ' active' : ''}`} onClick={() => setStage(s)}><span>{s}</span> <span>({items.filter((i) => i.stage === s).length})</span></button>)}
      </div>
      {(error || warn) && <p className="ej-error" role="alert">{error || warn}</p>}
      {shownItems.length === 0 ? <p className="ej-empty">На этом этапе снимков нет. Загрузите фото с телефона или компьютера.</p> : (
        <div className="ej-photos">{shownItems.map((i) => <figure key={i.id}><img src={i.src} alt={i.name} /><figcaption>{dateRu(i.date)}</figcaption><button type="button" className="ej-del" aria-label={`Удалить: ${i.name}`} onClick={() => save({ items: items.filter((x) => x.id !== i.id) })}>×</button></figure>)}</div>
      )}
      <Note />
    </div>
  );
}
