import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { authHeaders } from '../services/platformUtils';
import { upsertCrmEvent } from '../services/orderSyncService';
import DealCardModal from './DealCardModal';
import './AnalystDashboardPage.css';
import { StudioTop, Overview, Board, Objects, ReportsHead, ObjectDrawer, VIEWS } from './analyst/StudioViews';
import Planner, { SessionEditor, blankSession } from './analyst/Planner';
import { CalendarView, TasksView, TeamView, QuickForm, CommandPalette, TopMenus } from './analyst/StudioMore';
import useStudioDoc from './analyst/useStudioDoc';
import { FactoryOverview, WorkDrawer } from './analyst/FactoryHome';
import FactoryReport from './analyst/FactoryReport';
import { ColumnChart } from './analyst/Charts';
import { factoryReport } from '../analyst/factory';
import { normalizeFactory, factoryTasks, factoryNotices, sectionCards } from '../analyst/factory';
import { notices as studioNotices, taskStats } from '../analyst/planner';
import { isScheduleWork, isLost } from '../analyst/studio';
import { toCsv } from '../analyst/studio';

// Кабинет аналитика: все данные компании в одном месте.
// Оболочка «Студия» (analyst/StudioViews): обзор, доска заявок, объекты и отчёты; таблицы разделов — ниже в body().
// Данные — GET /api/v1/analytics/overview (сервер считает всё сам, см. handlers/analyst.go).

const SECTIONS = [
  { id: 'close', label: 'Закрытие заявок' },
  { id: 'leads', label: 'Лиды и конверсия' },
  { id: 'money', label: 'Деньги и траты' },
  { id: 'materials', label: 'Материалы' },
  { id: 'hours', label: 'Бригады, люди, техника' },
];

// карточки кабинета (an-…) → раздел
const SECTION_BY_ITEM = {
  'an-home': 'close', 'an-queue': 'close', 'an-leads': 'leads', 'an-money': 'money', 'an-materials': 'materials', 'an-hours': 'hours',
  'an-reports': 'close', 'an-stats': 'leads', 'an-files': 'close',
};

// карточка кабинета → экран; без карточки открывается обзор
const VIEW_BY_ITEM = { 'an-home': 'home', 'an-queue': 'board', 'an-files': 'board' };
const localNowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const THEME_KEY = 'qazgost_analyst_theme2'; // 2 — после перехода на стиль QazGost: тёмная тема по умолчанию
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const STAGE = {
  analyst: { label: 'Ждёт аналитика', cls: 'an-chip--blue' },
  report: { label: 'Заполняют учёт', cls: 'an-chip--pink' },
  closed: { label: 'Закрыта', cls: 'an-chip--green' },
};

const BUCKETS = [
  { id: 'new', label: 'Новые' },
  { id: 'work', label: 'В работе' },
  { id: 'push', label: 'Дожим' },
  { id: 'won', label: 'Успешно' },
  { id: 'lost', label: 'Отказ' },
];

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const money = (n) => `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₸`;
const short = (n) => {
  const v = Math.abs(Number(n) || 0);
  if (v >= 1e9) return `${(n / 1e9).toFixed(1).replace('.0', '')} млрд ₸`;
  if (v >= 1e6) return `${(n / 1e6).toFixed(1).replace('.0', '')} млн ₸`;
  if (v >= 1e3) return `${Math.round(n / 1e3)} тыс ₸`;
  return money(n);
};
const num = (n) => (Math.round((Number(n) || 0) * 10) / 10).toString().replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const monthLabel = (m) => { const [y, mm] = String(m).split('-'); return `${MONTHS[Number(mm) - 1] || mm} ${String(y).slice(2)}`; };

function Kpi({ label, value, hint, tone }) {
  return (
    <div className={`an-kpi${tone ? ` an-kpi--${tone}` : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <em>{hint}</em>}
    </div>
  );
}

/** Горизонтальные полосы: одна величина — один цвет */
function Bars({ rows, value, label, format = num, extra }) {
  const max = Math.max(1, ...rows.map(value));
  if (!rows.length) return <p className="an-empty">Данных пока нет</p>;
  return (
    <ul className="an-bars">
      {rows.map((r, i) => (
        <li key={i} title={`${label(r)}: ${format(value(r))}`}>
          <span className="an-bars-name">{label(r)}</span>
          <span className="an-bars-track"><span className="an-bars-fill" style={{ width: `${Math.max(2, (value(r) / max) * 100)}%` }} /></span>
          <span className="an-bars-val">{format(value(r))}</span>
          {extra && <span className="an-bars-extra">{extra(r)}</span>}
        </li>
      ))}
    </ul>
  );
}

function Table({ cols, rows, empty = 'Данных пока нет', onRow }) {
  if (!rows.length) return <p className="an-empty">{empty}</p>;
  return (
    <div className="an-table-wrap">
      <table className="an-table">
        <thead><tr>{cols.map((c) => <th key={c.key} className={c.num ? 'num' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || i} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'is-click' : ''}>
              {cols.map((c) => <td key={c.key} className={c.num ? 'num' : ''}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Panel({ title, hint, children, wide }) {
  return (
    <section className={`an-panel${wide ? ' an-panel--wide' : ''}`}>
      <header><h3>{title}</h3>{hint && <p>{hint}</p>}</header>
      {children}
    </section>
  );
}

export default function AnalystDashboardPage({ onBack, hideHeader = false, initialSection, currentUser, onLogout }) {
  const user = currentUser || (() => { try { return JSON.parse(localStorage.getItem('app_currentUser') || 'null'); } catch { return null; } })();
  const [section, setSection] = useState(SECTION_BY_ITEM[initialSection] || initialSection || 'close');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState('analyst');
  const [matMode, setMatMode] = useState('fact');
  const [openDeal, setOpenDeal] = useState(null);
  const [toast, setToastRaw] = useState(null); // { text, undo }
  const workUndo = React.useRef(null); // прежние даты работ завода — для «Отменить» после переноса на шкале
  const setToast = useCallback((text, undo = false) => { if (undo) workUndo.current = null; setToastRaw(text ? { text, undo } : null); }, []);
  const [view, setView] = useState(initialSection ? (VIEW_BY_ITEM[initialSection] || 'reports') : 'home');
  const [events, setEvents] = useState([]);
  const [factory, setFactory] = useState(null); // завод из модуля «Строительство» — только для показа
  const [openWork, setOpenWork] = useState(null);
  const [openSection, setOpenSection] = useState(''); // раздел завода, открытый сбоку с главного экрана
  const [query, setQuery] = useState('');
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch { return 'dark'; } });
  const studio = useStudioDoc(setToast);
  const [form, setForm] = useState(null); // { kind: 'session' | 'task' | 'event' | 'person', value }
  const [palette, setPalette] = useState(false);
  const [focusDate, setFocusDate] = useState('');
  const [plannerWeek, setPlannerWeek] = useState(''); // «Показать в планере» из карточки работы: неделя этой даты
  const [nowMin, setNowMin] = useState(localNowMin);
  useEffect(() => { const t = setInterval(() => setNowMin(localNowMin()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.key === 'л' || e.key === 'Л')) { e.preventDefault(); setPalette((p) => !p); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [theming, setTheming] = useState(false);
  // смена темы — плавным переходом: браузер сам растворяет старый вид в новом, а где не умеет — цвета перетекают
  const toggleTheme = () => {
    const flip = () => setTheme((t) => { const n = t === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(THEME_KEY, n); } catch { /* тема не запомнится */ } return n; });
    const calm = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) { flip(); return; }
    if (typeof document.startViewTransition === 'function') { document.startViewTransition(() => flushSync(flip)); return; }
    setTheming(true); flip(); setTimeout(() => setTheming(false), 500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/v1/analytics/overview', { headers: authHeaders() });
      if (res.status === 401 || res.status === 403) throw new Error('Нет доступа: войдите под аккаунтом аналитика');
      if (!res.ok) throw new Error(`Сервер ответил ${res.status}`);
      setData(await res.json());
      // события CRM — для недели, доски и объектов; без них цифры обзора всё равно показываются
      fetch('/api/v1/crm/events', { headers: authHeaders() }).then((r) => (r.ok ? r.json() : null)).then((b) => { if (b && Array.isArray(b.items)) setEvents(b.items); }).catch(() => {});
      // завод: без него кабинет работает как раньше — на заявках
      fetch('/api/v1/analytics/factory', { headers: authHeaders() }).then((r) => (r.ok ? r.json() : null)).then((b) => setFactory(normalizeFactory(b))).catch(() => {});
    } catch (e) {
      setError(e.message || 'Не удалось загрузить данные');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // шрифт кабинета (Manrope, открытая лицензия) подключается только здесь, чтобы не грузить его остальным страницам
  useEffect(() => {
    if (document.getElementById('qg-font-manrope')) return;
    const link = document.createElement('link');
    link.id = 'qg-font-manrope'; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap';
    document.head.appendChild(link);
  }, []);
  // открываемся на очереди, только если в ней что-то есть; иначе — на лидах
  const pickedRef = React.useRef(Boolean(initialSection) && initialSection !== 'an-home'); // раздел выбран карточкой — не перескакиваем
  useEffect(() => {
    if (!data || pickedRef.current) return;
    pickedRef.current = true;
    if (!data.closeouts.deals.length) setSection('leads');
  }, [data]);
  // есть завод — отчёты открываются на нём, пока раздел не выбрали сами
  const factoryTabRef = React.useRef(Boolean(initialSection) && initialSection !== 'an-home');
  useEffect(() => { if (factory && !factoryTabRef.current) { factoryTabRef.current = true; setSection('factory'); } }, [factory]);
  const sectionList = useMemo(() => (factory ? [{ id: 'factory', label: 'Работы завода' }, ...SECTIONS] : SECTIONS), [factory]);
  useEffect(() => {
    if (!initialSection) return;
    setSection(SECTION_BY_ITEM[initialSection] || initialSection);
    setView(VIEW_BY_ITEM[initialSection] || 'reports');
  }, [initialSection]);
  const go = (v, sec) => { if (sec) { pickedRef.current = true; setSection(sec); } setView(v); };
  const moveOnBoard = (deal, col) => {
    setOpenDeal(deal);
    setToast(col === 'closed' ? 'Проверьте учёт в карточке и нажмите «Закрыть заявку»' : 'Стадию меняют в карточке заявки — открыл её');
  };
  const crmDeals = useMemo(() => events.filter((e) => !isScheduleWork(e) && !isLost(e)), [events]);
  const today0 = data?.today || localToday();
  const bell = useMemo(() => [...studioNotices(studio.doc, events, today0, nowMin), ...factoryNotices(factory, today0)], [studio.doc, events, today0, nowMin, factory]);
  const workTasks = useMemo(() => factoryTasks(factory, today0), [factory, today0]);
  const sections = useMemo(() => sectionCards(factory, today0), [factory, today0]);
  const sendWorks = async (moves) => {
    const res = await fetch('/api/v1/analytics/factory', { method: 'PATCH', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: factory.id, works: moves }) });
    if (!res.ok) { let msg = ''; try { msg = (await res.json()).error; } catch { /* ответ без текста */ } throw new Error(msg || `сервер ответил ${res.status}`); }
    return normalizeFactory(await res.json());
  };
  const reloadFactory = () => fetch('/api/v1/analytics/factory', { headers: authHeaders() }).then((r) => (r.ok ? r.json() : null)).then((b) => setFactory(normalizeFactory(b))).catch(() => {});
  // перенос работ завода на шкале: сразу показываем, затем записываем в график завода
  const putWorks = (moves, onFail) => {
    setFactory((f) => (f ? { ...f, works: f.works.map((w) => { const m = moves.find((x) => x.id === w.id); return m ? { ...w, start: m.start, end: m.end } : w; }) } : f));
    sendWorks(moves).then((f) => { if (f) setFactory(f); }).catch((e) => { workUndo.current = null; setToast(`График завода не сохранён: ${e.message}`); reloadFactory(); if (onFail) onFail(); });
  };
  const [uploading, setUploading] = useState(false);
  // файл к заводу: документ или фото попадает в «Документы» проекта
  const attachFile = async (file) => {
    if (!file || !factory || uploading) return;
    if (file.size > 25 * 1024 * 1024) { setToast('Файл больше 25 МБ — такой сюда не приложить'); return; }
    setUploading(true);
    try {
      const body = new FormData(); body.append('file', file);
      const res = await fetch(`/api/v1/analytics/factory/files?id=${encodeURIComponent(factory.id)}`, { method: 'POST', headers: authHeaders(), body });
      if (!res.ok) { let msg = ''; try { msg = (await res.json()).error; } catch { /* ответ без текста */ } throw new Error(msg || `сервер ответил ${res.status}`); }
      const next = normalizeFactory(await res.json());
      if (next) setFactory(next);
      setToast(`Файл «${file.name}» приложен к заводу`);
    } catch (e) {
      setToast(`Файл не приложен: ${e.message}`);
    } finally {
      setUploading(false);
    }
  };
  const moveWorks = (moves, { text, withDoc } = {}) => {
    const prev = moves.map((m) => { const w = factory.works.find((x) => x.id === m.id); return { id: m.id, start: w.start, end: w.end }; });
    setToast(text || 'Работы завода перенесены', true);
    workUndo.current = { prev, withDoc: !!withDoc };
    putWorks(moves, () => { if (withDoc) studio.undo(); });
  };
  const undoLast = () => {
    const w = workUndo.current;
    workUndo.current = null;
    if (w) { putWorks(w.prev); if (w.withDoc) studio.undo(); setToast('Отменено'); return; }
    setToast(studio.undo() ? 'Отменено' : '');
  };
  const openSession = (s) => { setFocusDate(s.date <= today0 && (s.dateEnd || s.date) >= today0 ? today0 : s.date); setView('planner'); setForm({ kind: 'session', value: s }); };
  const openNew = (kind, extra = {}) => setForm({
    kind,
    value: kind === 'session' ? { ...blankSession(today0), ...extra }
      : kind === 'task' ? { id: '', title: '', project: '', who: '', due: '', col: 'todo', urgent: false, ...extra }
        : kind === 'event' ? { id: '', title: '', date: today0, time: '', ...extra }
          : { id: '', name: '', role: '', group: '', ...extra },
  });
  const saveForm = (kind, v) => {
    const key = { session: 'sessions', task: 'tasks', event: 'events', person: 'people' }[kind];
    studio.apply((prev) => ({ ...prev, [key]: prev[key].some((x) => x.id === v.id) ? prev[key].map((x) => (x.id === v.id ? v : x)) : [...prev[key], v] }));
    setForm(null);
    setToast(`${{ session: 'Сессия', task: 'Задача', event: 'Событие', person: 'Команда:' }[kind]} «${v.title || v.name}» — сохранено`, true);
    if (kind === 'session') { setFocusDate(v.date); setView('planner'); }
  };
  const deleteForm = (kind, v) => {
    const key = { session: 'sessions', task: 'tasks', event: 'events', person: 'people' }[kind];
    studio.apply((prev) => ({ ...prev, [key]: prev[key].filter((x) => x.id !== v.id) }));
    setForm(null);
    setToast(`«${v.title || v.name}» — удалено`, true);
  };
  const pickPalette = (it) => {
    setPalette(false);
    if (it.type === 'page') setView(it.id);
    else if (it.type === 'deal') setOpenDeal(it.raw);
    else if (it.type === 'work') setOpenWork(it.work);
    else if (it.type === 'session') { const s = studio.doc.sessions.find((x) => x.id === it.id); if (s) { setFocusDate(s.date); setView('planner'); setForm({ kind: 'session', value: s }); } }
    else if (it.type === 'task') { const t = studio.doc.tasks.find((x) => x.id === it.id); if (t) { setView('tasks'); setForm({ kind: 'task', value: t }); } }
    else if (it.type === 'person') setView('team');
  };
  const exportCsv = () => {
    const sets = {
      factory: [[{ title: 'Раздел', key: 'name' }, { title: 'Компании', key: 'companies' }, { title: 'Состояние', key: 'stage' }, { title: 'Работ', key: 'total' }, { title: 'Сделано', key: 'done' }, { title: 'Просрочено', key: 'late' }, { title: 'Готовность, %', key: 'share' }, { title: 'Стоимость, тг', key: 'cost' }, { title: 'Оплачено, тг', key: 'paid' }], factory ? factoryReport(factory, today0).rows : []],
      close: [[{ title: 'Заявка', key: 'title' }, { title: 'Заказчик', key: 'contractor' }, { title: 'Стадия', get: (r) => STAGE[r.stage]?.label || r.stage }, { title: 'Номер выписки', key: 'number' }], data?.closeouts.deals],
      leads: [[{ title: 'Месяц', key: 'month' }, { title: 'Лидов', key: 'total' }, { title: 'Успешно', key: 'won' }, { title: 'Отказ', key: 'lost' }], data?.leads.byMonth],
      money: [[{ title: 'Статус заказа', key: 'name' }, { title: 'Заказов', key: 'count' }, { title: 'Сумма, тг', key: 'sum' }], data?.money.ordersByStatus],
      materials: [[{ title: 'Материал', key: 'name' }, { title: 'Ед.', key: 'unit' }, { title: 'Количество', key: 'qty' }, { title: 'Сумма, тг', key: 'sum' }, { title: 'Заказов', key: 'orders' }], data?.materials.items],
      hours: [[{ title: 'Объект', key: 'name' }, { title: 'Работ', key: 'works' }, { title: 'Сделано', key: 'done' }, { title: 'Просрочено', key: 'overdue' }, { title: 'Часы план', key: 'planHours' }, { title: 'Часы факт', key: 'factHours' }], data?.brigades.objects],
    }[section];
    if (!sets || !(sets[1] || []).length) { setToast('В этом разделе пока нечего выгружать'); return; }
    const blob = new Blob(['\ufeff', toCsv(sets[0], sets[1])], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `qazgost-${section}-${data.today || localToday()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setToast(`Файл ${a.download} скачан`);
  };

  const openDealById = async (id) => {
    try {
      const res = await fetch('/api/v1/crm/events', { headers: authHeaders() });
      const body = await res.json();
      const deal = (body.items || []).find((e) => String(e.id) === String(id));
      if (!deal) throw new Error('Заявка не найдена');
      setOpenDeal(deal);
    } catch (e) {
      setToast(e.message || 'Не удалось открыть заявку');
    }
  };

  const saveDeal = async (deal) => {
    const r = await upsertCrmEvent(deal);
    setOpenDeal(null);
    setToast(r.ok ? 'Заявка сохранена' : `Не сохранено: ${r.error}`);
    load();
  };
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), toast.undo ? 7000 : 3500); return () => clearTimeout(t); }, [toast, setToast]);

  const close = data?.closeouts;
  const leads = data?.leads;
  const moneyB = data?.money;
  const mats = data?.materials;
  const hours = data?.brigades;

  const deals = useMemo(() => (close?.deals || []).filter((d) => stageFilter === 'all' || d.stage === stageFilter), [close, stageFilter]);

  const body = () => {
    if (loading && !data) return <p className="an-empty">Считаем…</p>;
    if (error) return <div className="an-error"><p>{error}</p><button type="button" onClick={load}>Повторить</button></div>;
    if (!data) return null;

    if (section === 'close') {
      const st = close.stages;
      const steps = [
        { id: 'report', n: st.report, title: 'Заполняют учёт', who: 'менеджер и инженер', text: 'Исполнитель сдал работы. В карточке заявки на вкладке «Учёт по объекту» вносят материалы, технику с госномерами и людей с часами.' },
        { id: 'analyst', n: st.analyst, title: 'Ждут вас', who: 'аналитик', text: 'Инженер нажал «Передать аналитику». Откройте заявку, проверьте учёт, дозаполните пробелы.' },
        { id: 'closed', n: st.closed, title: 'Закрыты', who: 'готово', text: 'Аналитик нажал «Закрыть заявку». Заявка зелёная у всех, выписка собрана автоматически.' },
      ];
      const hasTotals = close.materialsSum > 0 || close.equipmentHours > 0 || close.manHours > 0;
      return (
        <div className="an-grid">
          <Panel wide title="Как заявка доходит до закрытия" hint="Нажмите на шаг, чтобы увидеть его заявки.">
            <ol className="an-flow">
              {steps.map((s, i) => (
                <li key={s.id}>
                  <button type="button" className={`an-flow-step${stageFilter === s.id ? ' is-on' : ''}${s.id === 'analyst' && s.n ? ' is-hot' : ''}`} onClick={() => setStageFilter(s.id)} aria-pressed={stageFilter === s.id}>
                    <span className="an-flow-num">{i + 1}</span>
                    <span className="an-flow-body">
                      <b>{s.title} <em>{s.n}</em></b>
                      <small>{s.who}</small>
                      <span>{s.text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel wide title={({ analyst: 'Заявки, которые ждут вас', report: 'Заявки, где заполняют учёт', closed: 'Закрытые заявки', all: 'Все заявки в закрытии' })[stageFilter]}>
            {deals.length === 0 ? (
              <div className="an-blank">
                {stageFilter === 'analyst' && close.deals.length === 0 ? (
                  <>
                    <b>Пока ни одна заявка не дошла до закрытия.</b>
                    <p>Здесь появится заявка, когда исполнитель сдаст работы, а инженер заполнит учёт и нажмёт «Передать аналитику». Сейчас можно смотреть остальную аналитику — вкладки выше.</p>
                    <button type="button" onClick={() => setSection('leads')}>Открыть лиды и конверсию</button>
                  </>
                ) : (
                  <>
                    <b>{stageFilter === 'analyst' ? 'Сейчас вам нечего закрывать.' : 'Здесь пока пусто.'}</b>
                    {stageFilter === 'analyst' && st.report > 0 && <p>Ещё {st.report} заявк{st.report === 1 ? 'а' : 'и'} на шаге «Заполняют учёт» — они придут к вам, когда инженер передаст.</p>}
                    <button type="button" onClick={() => setStageFilter('all')}>Показать все заявки в закрытии ({close.deals.length})</button>
                  </>
                )}
              </div>
            ) : (
              <Table
                rows={deals}
                onRow={(d) => openDealById(d.id)}
                cols={[
                  { key: 'title', label: 'Заявка', render: (d) => <><b>{d.title || 'Без названия'}</b><small>{d.location}</small></> },
                  { key: 'stage', label: 'Шаг', render: (d) => <span className={`an-chip ${STAGE[d.stage]?.cls || ''}`}>{STAGE[d.stage]?.label || d.status}</span> },
                  { key: 'gaps', label: 'Чего не хватает', render: (d) => (d.stage === 'closed' ? '—' : d.gaps.length ? <span className="an-gaptext" title={d.gaps.join('\n')}>{d.gaps[0]}{d.gaps.length > 1 ? ` и ещё ${d.gaps.length - 1}` : ''}</span> : <span className="an-okmark">всё заполнено</span>) },
                  { key: 'materialsSum', label: 'Материалы', num: 1, render: (d) => (d.materialsSum ? money(d.materialsSum) : '—') },
                  { key: 'equipmentHours', label: 'Техника', num: 1, render: (d) => (d.equipment ? `${d.equipment} ед. · ${num(d.equipmentHours)} ч` : '—') },
                  { key: 'people', label: 'Люди', num: 1, render: (d) => (d.people ? `${d.people} чел. · ${num(d.manHours)} ч` : '—') },
                  { key: 'open', label: '', render: () => <span className="an-open">Открыть →</span> },
                ]}
              />
            )}
          </Panel>
          {hasTotals && (
            <Panel wide title="Итого по заполненному учёту" hint="сумма по всем заявкам, где учёт уже внесли">
              <div className="an-mini">
                <Kpi label="Материалы" value={short(close.materialsSum)} />
                <Kpi label="Техника" value={`${num(close.equipmentHours)} ч`} />
                <Kpi label="Человеко-часы" value={num(close.manHours)} />
              </div>
            </Panel>
          )}
        </div>
      );
    }

    if (section === 'leads') {
      const won = leads.buckets.won;
      return (
        <div className="an-grid">
          <Panel title="Воронка" hint={`Конверсия ${num(leads.conversion)}% от всех лидов, ${num(leads.winRate)}% от закрытых`}>
            <Bars rows={BUCKETS.map((b) => ({ ...b, n: leads.buckets[b.id] || 0 }))} value={(r) => r.n} label={(r) => r.label} extra={(r) => `${pct(r.n, leads.total)}%`} />
          </Panel>
          <Panel title="Конверсия по месяцам" hint="доля успешных от лидов месяца, %">
            <ColumnChart labels={leads.byMonth.map((r) => monthLabel(r.month))} format={(v) => `${Math.round(v)}%`} height={190}
              series={[{ name: 'Конверсия', values: leads.byMonth.map((r) => pct(r.won, r.total)), color: 'var(--ch-3)' }]} />
          </Panel>
          <Panel title="По видам работ">
            <Table rows={leads.byType} cols={[
              { key: 'name', label: 'Вид' },
              { key: 'total', label: 'Лидов', num: 1 },
              { key: 'won', label: 'Успешно', num: 1 },
              { key: 'conv', label: 'Конверсия', num: 1, render: (r) => `${pct(r.won, r.total)}%` },
              { key: 'sum', label: 'Сумма успешных', num: 1, render: (r) => short(r.sum) },
            ]} />
          </Panel>
          <Panel title="По менеджерам" hint="кто завёл лид">
            <Table rows={leads.byManager} cols={[
              { key: 'name', label: 'Менеджер' },
              { key: 'total', label: 'Лидов', num: 1 },
              { key: 'won', label: 'Успешно', num: 1 },
              { key: 'conv', label: 'Конверсия', num: 1, render: (r) => `${pct(r.won, r.total)}%` },
              { key: 'sum', label: 'Сумма', num: 1, render: (r) => short(r.sum) },
            ]} />
          </Panel>
          <Panel title="Заказчики" hint="у кого больше всего заявок">
            <Table rows={leads.byContractor} cols={[
              { key: 'name', label: 'Заказчик' },
              { key: 'total', label: 'Лидов', num: 1 },
              { key: 'won', label: 'Успешно', num: 1 },
              { key: 'sum', label: 'Сумма', num: 1, render: (r) => short(r.sum) },
            ]} />
          </Panel>
          <Panel title="Деньги в лидах">
            <div className="an-mini">
              <Kpi label="Успешные" value={short(leads.wonSum)} hint={`${won} лидов`} />
              <Kpi label="В работе" value={short(leads.pipelineSum)} hint="открытые лиды" />
              <Kpi label="Без суммы" value={leads.noBudget} hint="бюджет не указан" tone={leads.noBudget ? 'warn' : ''} />
            </div>
          </Panel>
        </div>
      );
    }

    if (section === 'money') {
      return (
        <div className="an-grid">
          <Panel title="Заказы по статусам" hint={`${moneyB.ordersCount} заказов на ${short(moneyB.ordersSum)}`}>
            <Bars rows={moneyB.ordersByStatus} value={(r) => r.sum} label={(r) => `${r.name} (${r.count})`} format={short} />
          </Panel>
          <Panel title="Движение денег" hint="операции кошельков и эскроу">
            <Bars rows={moneyB.transactions} value={(r) => r.sum} label={(r) => `${r.name} (${r.count})`} format={short} />
          </Panel>
          <Panel title="Аренда техники" hint={`${moneyB.equipment.count} бронирований на ${short(moneyB.equipment.sum)}`}>
            <Bars rows={moneyB.equipmentByStatus} value={(r) => r.sum} label={(r) => `${({ pending: 'Ждут', confirmed: 'Подтверждены', completed: 'Завершены', cancelled: 'Отменены' })[r.name] || r.name} (${r.count})`} format={short} />
          </Panel>
          <Panel wide title="VIP-объекты: бюджет и оплаты" hint="по стоимости работ в графике «Застройщика»">
            <Table rows={moneyB.vip} cols={[
              { key: 'name', label: 'Объект', render: (r) => <b>{r.name}</b> },
              { key: 'budget', label: 'Бюджет', num: 1, render: (r) => short(r.budget) },
              { key: 'planned', label: 'Работы по плану', num: 1, render: (r) => short(r.planned) },
              { key: 'doneCost', label: 'Выполнено', num: 1, render: (r) => short(r.doneCost) },
              { key: 'paid', label: 'Оплачено', num: 1, render: (r) => short(r.paid) },
              { key: 'bar', label: 'Оплачено от бюджета', render: (r) => (
                <span className="an-progress" title={`${pct(r.paid, r.budget)}%`}><i className="an-track"><span style={{ width: `${Math.min(100, pct(r.paid, r.budget))}%` }} /></i><em>{pct(r.paid, r.budget)}%</em></span>
              ) },
              { key: 'unpriced', label: 'Без цены', num: 1, render: (r) => (r.unpriced ? <span className="an-gap">{r.unpriced}</span> : '—') },
            ]} />
          </Panel>
        </div>
      );
    }

    if (section === 'materials') {
      const fact = matMode === 'fact';
      const rows = fact ? close.materials : mats.items;
      return (
        <div className="an-grid">
          <Panel
            wide
            title={fact ? 'Материалы по факту' : 'Материалы по сметам'}
            hint={fact ? 'из учёта, который заполняют при сдаче объекта' : `${mats.positions} позиций, ${mats.lines} строк смет на ${short(mats.total)}`}
          >
            <div className="an-seg" role="tablist" aria-label="Источник">
              <button type="button" role="tab" aria-selected={fact} className={fact ? 'is-on' : ''} onClick={() => setMatMode('fact')}>По факту <b>{close.materials.length}</b></button>
              <button type="button" role="tab" aria-selected={!fact} className={!fact ? 'is-on' : ''} onClick={() => setMatMode('plan')}>По сметам <b>{mats.items.length}</b></button>
            </div>
            <Table rows={rows} empty={fact ? 'Учёт по сданным заявкам ещё не заполняли' : 'В заказах нет смет'} cols={[
              { key: 'name', label: 'Материал' },
              { key: 'unit', label: 'Ед.' },
              { key: 'qty', label: 'Количество', num: 1, render: (r) => num(r.qty) },
              { key: 'avgPrice', label: 'Средняя цена', num: 1, render: (r) => (r.avgPrice ? money(r.avgPrice) : '—') },
              { key: 'sum', label: 'Сумма', num: 1, render: (r) => money(r.sum) },
              { key: 'orders', label: fact ? 'Заявок' : 'Заказов', num: 1 },
            ]} />
          </Panel>
          {!fact && (
            <Panel wide title="Материалы по объектам" hint="сумма смет каждого заказа">
              <Bars rows={mats.byObject} value={(r) => r.sum} label={(r) => r.title || `Заказ ${r.id}`} format={short} extra={(r) => `${r.items} поз.`} />
            </Panel>
          )}
        </div>
      );
    }

    // hours
    return (
      <div className="an-grid">
        <Panel wide title="Часы на VIP-объектах" hint={hours.note}>
          {hours.objects.length === 0 && <p className="an-empty">VIP-объектов пока нет</p>}
          {hours.objects.map((o) => (
            <div key={o.id} className="an-object">
              <div className="an-object-head">
                <b>{o.name}</b>
                <span>{o.works} работ · выполнено {o.done}{o.overdue ? <> · <em className="an-late">просрочено {o.overdue}</em></> : null}{o.noBrigade ? ` · без бригады ${o.noBrigade}` : ''}</span>
                <span className="an-object-hours">план {num(o.planHours)} ч · факт {num(o.factHours)} ч</span>
              </div>
              <Table rows={o.brigades} empty="Бригад нет" cols={[
                { key: 'name', label: 'Бригада' },
                { key: 'people', label: 'Людей', num: 1 },
                { key: 'works', label: 'Работ', num: 1, render: (b) => `${b.done}/${b.works}` },
                { key: 'planHours', label: 'План, ч', num: 1, render: (b) => num(b.planHours) },
                { key: 'factHours', label: 'Факт, ч', num: 1, render: (b) => num(b.factHours) },
                { key: 'load', label: 'Факт от плана', render: (b) => (
                  <span className="an-progress" title={`${pct(b.factHours, b.planHours)}%`}><i className="an-track"><span style={{ width: `${Math.min(100, pct(b.factHours, b.planHours))}%` }} /></i><em>{pct(b.factHours, b.planHours)}%</em></span>
                ) },
                { key: 'overdue', label: 'Просрочено', num: 1, render: (b) => (b.overdue ? <em className="an-late">{b.overdue}</em> : '—') },
              ]} />
            </div>
          ))}
        </Panel>
        <Panel title="Кто работал" hint="из учёта по сданным заявкам">
          <Table rows={close.people} empty="Учёт ещё не заполняли" cols={[
            { key: 'name', label: 'ФИО' },
            { key: 'role', label: 'Роль' },
            { key: 'hours', label: 'Часы', num: 1, render: (r) => num(r.hours) },
            { key: 'deals', label: 'Заявок', num: 1 },
          ]} />
        </Panel>
        <Panel title="Техника" hint="по госномерам, из учёта">
          <Table rows={close.equipment} empty="Учёт ещё не заполняли" cols={[
            { key: 'plate', label: 'Госномер', render: (r) => r.plate || <span className="an-gap">нет номера</span> },
            { key: 'name', label: 'Техника' },
            { key: 'hours', label: 'Часы', num: 1, render: (r) => num(r.hours) },
            { key: 'deals', label: 'Заявок', num: 1 },
          ]} />
        </Panel>
        <Panel wide title="Бригады в справочнике CRM">
          <Table rows={hours.crm} empty="Справочник бригад пуст" cols={[
            { key: 'name', label: 'Бригада' },
            { key: 'foreman', label: 'Бригадир' },
            { key: 'size', label: 'Людей', num: 1 },
            { key: 'skills', label: 'Работы' },
            { key: 'city', label: 'Город' },
            { key: 'rating', label: 'Рейтинг', num: 1 },
          ]} />
        </Panel>
      </div>
    );
  };

  const today = data?.today || localToday();
  return (
    <div className={`an-page st${hideHeader ? ' an-page--embedded' : ''}${theming ? ' is-theming' : ''}`} data-theme={theme}>
      <StudioTop view={view} setView={(v) => { setFocusDate(''); setPlannerWeek(''); setView(v); }} waiting={data?.closeouts.stages.analyst || 0} openTasks={taskStats(studio.doc, today).open} query={query} setQuery={setQuery} theme={theme} toggleTheme={toggleTheme}
        onRefresh={() => { load(); studio.reload(); }} loading={loading} user={user} onBack={onBack} onLogout={onLogout} embedded={hideHeader} onPalette={() => setPalette(true)}
        menus={<TopMenus notices={bell} onNew={openNew} onNotice={(n) => setView(n.view)} />} />
      {studio.status === 'local' && <p className="an-warnline">Сервер планера недоступен: расписание, задачи и команда пока хранятся только в этом браузере.</p>}

      {data?.errors?.length ? <p className="an-warnline">Не прочитались: {data.errors.join(', ')}. Остальные цифры верны.</p> : null}

      {(!data || view === 'reports') ? null : view === 'home' ? (factory ? (
        <FactoryOverview factory={factory} data={data} events={events} doc={studio.doc} apply={studio.apply} today={today} nowMin={nowMin} deals={crmDeals} notify={setToast} onOpenDeal={setOpenDeal} onOpenWork={setOpenWork} onOpenSection={(c) => setOpenSection(c.id)} onMoveWorks={moveWorks} onAttach={attachFile} uploading={uploading} onNewSession={() => openNew('session')} go={go} />
      ) : (
        <Overview data={data} events={events} today={today} onOpen={setOpenDeal} go={go} />
      )
      ) : view === 'board' ? (
        <Board events={events} query={query} onOpen={setOpenDeal} onMove={moveOnBoard} />
      ) : view === 'planner' ? (
        <Planner doc={studio.doc} apply={studio.apply} today={today} nowMin={nowMin} deals={crmDeals} onOpenDeal={setOpenDeal} notify={setToast} go={go} brigades={data.brigades.crm} focusDate={focusDate} focusWeek={plannerWeek} factory={factory} onOpenWork={setOpenWork} onMoveWorks={moveWorks} />
      ) : view === 'calendar' ? (
        <CalendarView doc={studio.doc} deals={events} today={today} apply={studio.apply} notify={setToast} onOpenDeal={setOpenDeal} onDay={(d) => { setFocusDate(d); setView('planner'); }} onNewEvent={(d) => openNew('event', { date: d })} factory={factory} onOpenWork={setOpenWork} />
      ) : view === 'tasks' ? (
        <TasksView doc={studio.doc} apply={studio.apply} today={today} query={query} notify={setToast} onNewTask={(col) => openNew('task', { col })} onEditTask={(t) => setForm({ kind: 'task', value: t })} extra={workTasks} factory={factory} onOpenWork={setOpenWork} />
      ) : view === 'team' ? (
        <TeamView doc={studio.doc} apply={studio.apply} today={today} notify={setToast} brigades={data.brigades.crm} onNewPerson={() => openNew('person')} factory={factory} />
      ) : (
        <Objects events={events} vipObjects={data.brigades.objects} today={today} query={query} onOpen={setOpenDeal} sections={sections} onOpenWork={setOpenWork} />
      )}

      {data && view === 'reports' && (
        <ReportsHead data={data} sections={sectionList} section={section} setSection={(id) => { pickedRef.current = true; factoryTabRef.current = true; setSection(id); }} onExport={exportCsv} />
      )}
      {data && view === 'reports' && section === 'factory' && factory ? <FactoryReport factory={factory} today={today} /> : (!data || view === 'reports') && body()}

      {openDeal && (
        <DealCardModal card={openDeal} currentUser={user} onClose={() => setOpenDeal(null)} onSave={saveDeal} onDelete={() => setToast('Удалять заявки может менеджер')} />
      )}
      {form && form.kind === 'session' && (
        <SessionEditor doc={studio.doc} session={form.value} deals={crmDeals} onSave={(v) => saveForm('session', v)} onDelete={(id) => deleteForm('session', studio.doc.sessions.find((x) => x.id === id) || form.value)} onClose={() => setForm(null)}
          onOpenDeal={(d) => { setForm(null); setOpenDeal(d); }} onNudge={() => setToast('Сдвиг на 15 минут — в планере: откройте сессию там')} />
      )}
      {form && form.kind !== 'session' && (
        <QuickForm kind={form.kind} value={form.value} doc={studio.doc} deals={crmDeals} onSave={(v) => saveForm(form.kind, v)} onDelete={(v) => deleteForm(form.kind, v)} onClose={() => setForm(null)} />
      )}
      {palette && <CommandPalette pages={VIEWS} deals={crmDeals} doc={studio.doc} factory={factory} onPick={pickPalette} onClose={() => setPalette(false)} />}
      {openSection && !openWork && sections.some((c) => c.id === openSection) && (
        <ObjectDrawer card={sections.find((c) => c.id === openSection)} today={today} onClose={() => setOpenSection('')} onOpen={() => {}} onOpenWork={setOpenWork} />
      )}
      {openWork && factory && (
        <WorkDrawer factory={factory} work={factory.works.find((w) => w.id === openWork.id) || openWork} today={today} doc={studio.doc} apply={studio.apply} notify={setToast} onClose={() => setOpenWork(null)} onPlanner={(d) => { setOpenWork(null); setFocusDate(''); setPlannerWeek(d); setView('planner'); }} />
      )}
      {toast && (
        <div className="an-toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={undoLast} data-testid="st-undo">Отменить</button>}
        </div>
      )}
    </div>
  );
}
