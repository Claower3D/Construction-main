// Экраны кабинета аналитика «Студия»: шапка, обзор, доска заявок, объекты, шапка отчётов.
// Данные приходят из AnalystDashboardPage (обзор аналитики + события CRM), раскладка — в analyst/studio.js.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import './Studio.css';
import {
  STAGES, COLUMNS, weekDays, weekRows, boardCards, nextUp, objectCards, sortCards, areaPath, moneyOf, isoOf, addDays, growth,
} from '../../analyst/studio';

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const MONTHS_FULL = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const DOW = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const DOW_FULL = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

const money = (n) => `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₸`;
export const short = (n) => {
  const v = Math.abs(Number(n) || 0);
  if (v >= 1e9) return `${(n / 1e9).toFixed(1).replace('.0', '').replace('.', ',')} млрд ₸`;
  if (v >= 1e6) return `${(n / 1e6).toFixed(1).replace('.0', '').replace('.', ',')} млн ₸`;
  if (v >= 1e3) return `${Math.round(n / 1e3)} тыс ₸`;
  return money(n);
};
export const num = (n) => (Math.round((Number(n) || 0) * 10) / 10).toString().replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const dayMonth = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : '');
const monthLabel = (m) => { const [y, mm] = String(m).split('-'); return `${MONTHS[Number(mm) - 1] || mm} ${String(y).slice(2)}`; };
export const dowOf = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

const PATHS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  board: 'M5 4h4v16H5zM10.5 4h4v10h-4zM16 4h3v13h-3z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  chart: 'M5 20V11M10 20V5M15 20v-7M20 20V8',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  refresh: 'M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  down: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  tasks: 'M4 5h4v4H4zM4 14h4v4H4zM11 7h9M11 16h9',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 4 6',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  file: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6',
  image: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  video: 'M4 6h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM16 10l5-3v10l-5-3',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  upload: 'M12 16V5M7 10l5-5 5 5M5 20h14',
  wallet: 'M4 7h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM3 11h17M16 14.5h1.5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
};
export function Ico({ name, size = 16 }) {
  return <svg className="st-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export const VIEWS = [
  { id: 'home', label: 'Обзор', icon: 'grid' },
  { id: 'planner', label: 'Планер', icon: 'clock' },
  { id: 'calendar', label: 'Календарь', icon: 'calendar' },
  { id: 'tasks', label: 'Задачи', icon: 'tasks' },
  { id: 'board', label: 'Заявки', icon: 'board' },
  { id: 'objects', label: 'Объекты', icon: 'folder' },
  { id: 'team', label: 'Команда', icon: 'users' },
  { id: 'reports', label: 'Отчёты', icon: 'chart' },
];

export function StudioTop({ view, setView, waiting, openTasks, query, setQuery, theme, toggleTheme, onRefresh, loading, user, onBack, onLogout, embedded, menus, onPalette }) {
  const initials = String(user?.name || user?.email || 'А').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false); };
    const esc = (e) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);
  return (
    <header className="st-top">
      {!embedded && (
        <div className="st-brand">
          <span className="st-brand-mark" aria-hidden="true">Q</span>
          <span><strong>QazGost</strong><em>Аналитика</em></span>
        </div>
      )}
      <nav className="st-nav" aria-label="Разделы кабинета аналитика">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className={view === v.id ? 'is-on' : ''} aria-current={view === v.id ? 'page' : undefined} onClick={() => setView(v.id)} data-testid={`st-nav-${v.id}`}>
            <Ico name={v.icon} /> {v.label}
            {v.id === 'board' && waiting > 0 ? <b title="Ждут вашего закрытия">{waiting}</b> : null}
            {v.id === 'tasks' && openTasks > 0 ? <b title="Открытые задачи">{openTasks}</b> : null}
          </button>
        ))}
      </nav>
      <div className="st-tools">
        <label className="st-search">
          <Ico name="search" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Фильтр" aria-label="Фильтр заявок, объектов и задач по названию" />
          {onPalette && <button type="button" className="st-kbd" onClick={onPalette} title="Поиск по всему кабинету" data-testid="st-open-palette">Ctrl K</button>}
        </label>
        {menus}
        <button type="button" className="st-round" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'} data-testid="st-theme"><Ico name={theme === 'dark' ? 'sun' : 'moon'} /></button>
        {embedded && <button type="button" className="st-round" onClick={onRefresh} disabled={loading} aria-label="Обновить данные" title="Обновить данные"><Ico name="refresh" /></button>}
        {!embedded && (
          <span className="st-menus" ref={menuRef}>
            <button type="button" className="st-avatar st-avatar--me st-me" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={`Меню: ${user?.name || user?.email || 'аналитик'}`} title={user?.name || user?.email || 'Аналитик'} data-testid="st-me">{initials}</button>
            {menu && (
              <div className="st-pop" role="menu" data-testid="st-me-pop">
                <span className="st-over">{user?.name || user?.email || 'Аналитик'}</span>
                <button type="button" role="menuitem" onClick={() => { setMenu(false); onRefresh(); }} disabled={loading} data-testid="st-refresh"><Ico name="refresh" /><span><b>Обновить данные</b></span></button>
                {onBack && <button type="button" role="menuitem" onClick={() => { setMenu(false); onBack(); }}><Ico name="arrow" /><span><b>На сайт</b></span></button>}
                {onLogout && <button type="button" role="menuitem" onClick={() => { setMenu(false); onLogout(); }}><Ico name="close" /><span><b>Выйти</b></span></button>}
              </div>
            )}
          </span>
        )}
      </div>
    </header>
  );
}

function Spark({ values }) {
  const p = areaPath(values, 96, 30, 3);
  if (p.pts.length < 2) return null;
  return <svg className="st-spark" viewBox="0 0 96 30" width="96" height="30" aria-hidden="true"><path d={p.area} className="a" /><path d={p.line} className="l" /></svg>;
}

export function Tile({ label, value, sub, chips, dark, spark, delta, icon, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`st-tile${dark ? ' st-tile--dark' : ''}${onClick ? ' st-tile--click' : ''}`} {...(onClick ? { type: 'button', onClick } : {})}>
      <span className="st-tile-label">{icon && <Ico name={icon} size={15} />}{label}</span>
      <strong className="st-tile-value">{value}</strong>
      <div className="st-tile-foot">
        {delta != null && <span className={`st-delta${delta < 0 ? ' down' : ''}`}>{delta >= 0 ? '↑' : '↓'} {Math.abs(delta)}%</span>}
        {sub && <span>{sub}</span>}
        {(chips || []).map((c) => <span key={c} className="st-chip">{c}</span>)}
        {spark && <Spark values={spark} />}
      </div>
    </Tag>
  );
}

const KIND_LABEL = { analyst: 'Ждёт вас', report: 'Заполняют учёт', soon: 'Ближайший срок' };

function WeekCard({ events, today, onOpen }) {
  const [shift, setShift] = useState(0);
  const days = useMemo(() => weekDays(addDays(today, shift * 7)), [today, shift]);
  const rows = useMemo(() => weekRows(events, days, today), [events, days, today]);
  const todayCol = days.indexOf(today);
  const sameMonth = days[0].slice(5, 7) === days[6].slice(5, 7);
  const title = `${Number(days[0].slice(8, 10))}${sameMonth ? '' : ` ${MONTHS[Number(days[0].slice(5, 7)) - 1]}`}–${dayMonth(days[6])}`;
  return (
    <section className="st-card st-week" data-testid="st-week">
      <div className="st-card-head">
        <div><h3>Неделя на объектах</h3><p>{title}{shift === 0 ? ` · сегодня ${DOW_FULL[dowOf(today)]}` : ''}</p></div>
        <div className="st-seg">
          <button type="button" onClick={() => setShift((s) => s - 1)} aria-label="Предыдущая неделя"><Ico name="left" /></button>
          <button type="button" className={shift === 0 ? 'is-on' : ''} onClick={() => setShift(0)}>Эта неделя</button>
          <button type="button" onClick={() => setShift((s) => s + 1)} aria-label="Следующая неделя"><Ico name="right" /></button>
        </div>
      </div>
      <div className="st-week-scroll">
        <div className="st-week-grid st-week-days">
          <span className="st-week-who">Объект</span>
          {days.map((d, i) => <span key={d} className={i === todayCol ? 'is-today' : ''}><em>{DOW[i]}</em> {Number(d.slice(8, 10))}</span>)}
        </div>
        {rows.length === 0 && <p className="st-empty">На этой неделе работ и заявок с датами нет.</p>}
        {rows.map((row) => (
          <div className="st-week-grid st-week-row" key={row.name} style={{ gridTemplateRows: `repeat(${row.lanes}, 34px)` }}>
            <span className="st-week-who" style={{ gridRow: `1 / span ${row.lanes}` }} title={row.name}><i className="st-avatar">{row.name.replace(/^(ТОО|ИП|АО)\s+/i, '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()}</i><b>{row.name}</b></span>
            {days.map((d, i) => <i key={d} className={`st-week-cell${i === todayCol ? ' is-today' : ''}`} style={{ gridColumn: i + 2, gridRow: `1 / span ${row.lanes}` }} />)}
            {row.items.map((it) => (
              <button key={it.id} type="button" className={`st-bar st-bar--${it.state}${it.before ? ' cut-l' : ''}${it.after ? ' cut-r' : ''}`} style={{ gridColumn: `${it.from + 2} / ${it.to + 3}`, gridRow: it.lane + 1 }} onClick={() => onOpen(it.raw)} title={`${it.title} · ${dayMonth(isoOf(it.raw.date))}${isoOf(it.raw.dateEnd) ? `–${dayMonth(isoOf(it.raw.dateEnd))}` : ''}`}>
                {it.state === 'done' && <Ico name="check" size={13} />}<span>{it.title}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="st-legend"><span className="now">Идёт</span><span className="plan">По плану</span><span className="done">Сделано</span><span className="late">Срок прошёл</span></div>
    </section>
  );
}

function NextCard({ events, today, onOpen, go }) {
  const next = useMemo(() => nextUp(events, today), [events, today]);
  const line = (e) => [e.contractor || e.clientName, e.location].filter(Boolean).join(' · ');
  const when = (e) => (isoOf(e.dateEnd) || isoOf(e.date) ? dayMonth(isoOf(e.dateEnd) || isoOf(e.date)) : '—');
  return (
    <section className="st-card st-next" data-testid="st-next">
      <div className="st-card-head"><div><h3>Дальше</h3><p>{next.waiting ? `Ждут вашего закрытия: ${next.waiting}` : 'Очередь на закрытие пуста'}</p></div></div>
      {next.main ? (
        <div className="st-next-main">
          <span className="st-next-kind">{KIND_LABEL[next.main.kind]}</span>
          <strong>{next.main.event.title}</strong>
          <span className="st-next-line">{[when(next.main.event), line(next.main.event)].filter((x) => x && x !== '—').join(' · ') || 'без даты и заказчика'}</span>
          <div className="st-next-actions">
            {moneyOf(next.main.event) > 0 && <span className="st-next-sum">{short(moneyOf(next.main.event))}</span>}
            <button type="button" className="st-pill st-pill--light" onClick={() => onOpen(next.main.event)}>Открыть</button>
          </div>
        </div>
      ) : <p className="st-empty">Заявок с датами пока нет.</p>}
      {next.rest.length > 0 && (
        <div className="st-next-rest">
          <span className="st-over">Потом</span>
          {next.rest.map(({ event, kind }) => (
            <button type="button" key={event.id} onClick={() => onOpen(event)}>
              <time>{when(event)}</time>
              <span><b>{event.title}</b><em>{KIND_LABEL[kind]}{line(event) ? ` · ${line(event)}` : ''}</em></span>
              <Ico name="right" />
            </button>
          ))}
        </div>
      )}
      <button type="button" className="st-link" onClick={() => go('board')}>Вся доска заявок</button>
    </section>
  );
}

export function Dots({ done, total }) {
  if (total > 12) return <span className="st-progressbar"><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></span>;
  return <span className="st-dots" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i <= done ? 'on' : ''} />)}</span>;
}

export function Overview({ data, events, today, onOpen, go }) {
  const board = useMemo(() => boardCards(events), [events]);
  const open = [...board.work, ...board.report, ...board.analyst];
  const openSum = open.reduce((s, e) => s + moneyOf(e), 0);
  const st = data.closeouts.stages;
  const cards = useMemo(() => sortCards(objectCards(events, data.brigades.objects, today).filter((c) => !c.closed), 'due').slice(0, 4), [events, data, today]);
  const matFact = data.closeouts.materialsSum > 0;
  const date = `${DOW_FULL[dowOf(today)]}, ${Number(today.slice(8, 10))} ${MONTHS_FULL[Number(today.slice(5, 7)) - 1]}`;
  return (
    <div className="st-view" data-testid="st-home">
      <div className="st-title">
        <h1>Обзор</h1>
        <p>{date.charAt(0).toUpperCase() + date.slice(1)} · {st.analyst ? <b>{st.analyst} ждут вашего закрытия</b> : 'на закрытие ничего не ждёт'}{st.report ? ` · ${st.report} заполняют учёт` : ''}</p>
      </div>
      <div className="st-tiles">
        <Tile dark label="Заявки в работе" value={open.length} sub={openSum > 0 ? `на ${short(openSum)}` : 'суммы не указаны'} spark={(data.leads.byMonth || []).map((m) => m.total)} />
        <Tile label="Ждут закрытия" value={st.analyst} chips={[`${st.report} заполняют учёт`, `${st.closed} закрыто`]} />
        <Tile label={matFact ? 'Материалы по факту' : 'Материалы по сметам'} value={short(matFact ? data.closeouts.materialsSum : data.materials.total)} sub={`${data.materials.positions} позиций${matFact ? ` · по сметам ${short(data.materials.total)}` : ''}`} />
        <Tile label="Лиды" value={num(data.leads.total)} sub={`конверсия ${num(data.leads.conversion)}% · успешных ${data.leads.buckets.won}`} />
      </div>
      <div className="st-split">
        <WeekCard events={events} today={today} onOpen={onOpen} />
        <NextCard events={events} today={today} onOpen={onOpen} go={go} />
      </div>
      <div className="st-split st-split--even">
        <section className="st-card">
          <div className="st-card-head"><div><h3>Объекты в работе</h3><p>ближайшие по сроку</p></div><button type="button" className="st-pill st-pill--soft" onClick={() => go('objects')}>Все объекты</button></div>
          {cards.length === 0 ? <p className="st-empty">Открытых объектов нет.</p> : (
            <ul className="st-rows">
              {cards.map((c) => (
                <li key={c.id}>
                  <span className="st-rows-name"><b>{c.title}</b><em>{[c.client, c.stageLabel].filter(Boolean).join(' · ')}</em></span>
                  <Dots done={c.stage} total={c.steps} />
                  <span className="st-rows-num">{c.progress}%</span>
                  <span className={`st-rows-due${c.lateDays || c.overdue ? ' late' : ''}`}>{c.lateDays ? `срок прошёл ${c.lateDays} дн.` : c.overdue ? `просрочено работ: ${c.overdue}` : c.due ? `до ${dayMonth(c.due)}` : 'без срока'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="st-card">
          <div className="st-card-head"><div><h3>Бригады</h3><p>из каталога подрядчиков</p></div><button type="button" className="st-pill st-pill--soft" onClick={() => go('reports', 'hours')}>Часы и техника</button></div>
          {(data.brigades.crm || []).length === 0 ? <p className="st-empty">Бригад в каталоге пока нет.</p> : (
            <ul className="st-rows">
              {data.brigades.crm.slice(0, 4).map((b) => (
                <li key={b.id}>
                  <span className="st-rows-name"><b>{b.name}</b><em>{[b.foreman, b.city].filter(Boolean).join(' · ')}</em></span>
                  <span className="st-rows-num">{b.size ? `${b.size} чел.` : ''}</span>
                  <span className="st-rows-due">{b.rating ? `рейтинг ${num(b.rating)}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export function Board({ events, query, onOpen, onMove }) {
  const board = useMemo(() => boardCards(events, query), [events, query]);
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState('');
  const total = board.work.length + board.report.length + board.analyst.length;
  const drop = (col) => {
    setOver('');
    if (drag && drag.col !== col) onMove(drag.event, col);
    setDrag(null);
  };
  return (
    <div className="st-view" data-testid="st-board">
      <div className="st-title">
        <h1>Заявки</h1>
        <p>{total} открыто · {board.analyst.length ? <b>{board.analyst.length} ждут вас</b> : 'вас никто не ждёт'} · закрыто {board.closedTotal}{query ? ` · поиск «${query}»` : ''}</p>
      </div>
      <div className="st-board">
        {COLUMNS.map((col) => (
          <section key={col.id} className={`st-col${over === col.id ? ' is-over' : ''}`} data-testid={`st-col-${col.id}`}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(col.id); } }} onDragLeave={() => setOver((o) => (o === col.id ? '' : o))} onDrop={(e) => { e.preventDefault(); drop(col.id); }}>
            <header><span><i className={`st-coldot st-coldot--${col.id}`} />{col.title}</span><b>{col.id === 'closed' ? board.closedTotal : board[col.id].length}</b></header>
            <p className="st-col-hint">{col.hint}</p>
            {board[col.id].length === 0 && <p className="st-empty">Пусто</p>}
            {board[col.id].map((e) => (
              <article key={e.id} className="st-task" draggable onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(e.id)); setDrag({ event: e, col: col.id }); }} onDragEnd={() => { setDrag(null); setOver(''); }}
                onClick={() => onOpen(e)} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onOpen(e); } }} tabIndex={0} role="button" aria-label={`Открыть заявку: ${e.title}`}>
                <span className="st-task-top"><em>{e.contractor || e.clientName || 'Без заказчика'}</em>{col.id === 'analyst' && <i className="st-tag">ждёт вас</i>}</span>
                <strong>{e.title || 'Без названия'}</strong>
                <span className="st-task-foot"><span>{isoOf(e.date) ? dayMonth(isoOf(e.date)) : 'без даты'}{moneyOf(e) > 0 ? ` · ${short(moneyOf(e))}` : ''}</span><span>№ {String(e.id).slice(-6)}</span></span>
              </article>
            ))}
            {col.id === 'closed' && board.closedTotal > board.closed.length && <p className="st-col-hint">Показаны последние {board.closed.length} из {board.closedTotal}.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

function Ring({ value }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <span className="st-ring">
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r={r} className="t" /><circle cx="22" cy="22" r={r} className="v" strokeDasharray={`${(c * Math.min(100, value)) / 100} ${c}`} transform="rotate(-90 22 22)" /></svg>
      <b>{value}</b>
    </span>
  );
}

const WORK_STATE = { done: 'сделана', progress: 'идёт', plan: 'по плану', hold: 'приостановлена' };

export function ObjectDrawer({ card, onClose, onOpen, onOpenWork, today }) {
  const stage = card.kind === 'deal' ? STAGES[card.stage] : null;
  return (
    <div className="st-drawer-wrap" onClick={onClose} role="presentation">
      <aside className="st-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={card.title} data-testid="st-drawer">
        <header><div><h3>{card.title}</h3><p>{[card.kind === 'deal' ? `№ ${String(card.id).slice(-6)}` : card.kind === 'section' ? 'Раздел завода' : 'График работ', card.client, card.location].filter(Boolean).join(' · ')}</p></div><button type="button" className="st-round" onClick={onClose} aria-label="Закрыть"><Ico name="close" /></button></header>
        <div className="st-drawer-tiles">
          <div><span>Готовность</span><b>{card.progress}%</b></div>
          <div><span>Сумма</span><b>{card.sum > 0 ? short(card.sum) : '—'}</b></div>
          <div><span>Срок</span><b>{card.due ? dayMonth(card.due) : '—'}</b></div>
        </div>
        {card.kind === 'deal' ? (
          <>
            <span className="st-over">Стадия</span>
            <ol className="st-stepper">
              {STAGES.map((s, i) => <li key={s.id} className={i < card.stage ? 'done' : i === card.stage ? 'now' : ''}><i />{s.label}</li>)}
            </ol>
            <p className="st-note">{card.closed ? 'Заявка закрыта: выписка, акт и справка о технике готовы в карточке.' : `Сейчас работает: ${stage.who}. ${card.stage === 7 ? 'Откройте карточку, проверьте учёт и закройте заявку.' : card.stage === 6 ? 'Когда учёт будет заполнен, инженер передаст заявку вам.' : 'До закрытия заявка дойдёт после сдачи работ.'}`}</p>
            {card.timeUsed != null && (
              <>
                <span className="st-over">Срок</span>
                <span className={`st-progressbar${card.lateDays ? ' late' : ''}`}><i style={{ width: `${card.timeUsed}%` }} /></span>
                <p className="st-note">{card.lateDays ? `Срок прошёл ${card.lateDays} дн. назад.` : `Прошло ${card.timeUsed}% срока, готовность по стадиям ${card.progress}%.`}</p>
              </>
            )}
            <button type="button" className="st-pill st-pill--wide" onClick={() => onOpen(card.raw)}>Открыть карточку заявки</button>
          </>
        ) : card.kind === 'section' ? (
          <>
            <span className="st-over">Работы раздела: {card.stageLabel}</span>
            <span className="st-progressbar"><i style={{ width: `${card.progress}%` }} /></span>
            <ul className="st-rows st-rows--works">
              {[...card.works].sort((a, b) => a.start.localeCompare(b.start)).map((w) => {
                const late = w.status !== 'done' && w.end < today;
                return (
                  <li key={w.id}>
                    <button type="button" className="st-rows-name" onClick={() => onOpenWork(w)}><b>{w.title}</b><em>{dayMonth(w.start)}{w.end !== w.start ? ` – ${dayMonth(w.end)}` : ''}</em></button>
                    <span className={`st-rows-due${late ? ' late' : ''}`}>{late ? 'срок прошёл' : WORK_STATE[w.status]}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <span className="st-over">Работы</span>
            <span className="st-progressbar"><i style={{ width: `${card.progress}%` }} /></span>
            <p className="st-note">Сделано {card.stageLabel}.{card.overdue ? ` Просрочено работ: ${card.overdue}.` : ' Просроченных работ нет.'} Подробный график — в разделе «График работ» объекта.</p>
          </>
        )}
      </aside>
    </div>
  );
}

const NO_SECTIONS = [];

export function Objects({ events, vipObjects, today, query, onOpen, sections = NO_SECTIONS, onOpenWork }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('due');
  const [picked, setPicked] = useState(null);
  const all = useMemo(() => [...objectCards(events, vipObjects, today), ...sections], [events, vipObjects, today, sections]);
  const q = String(query || '').trim().toLowerCase();
  const found = all.filter((c) => !q || [c.title, c.client, c.location, c.id].some((v) => String(v || '').toLowerCase().includes(q)));
  const list = sortCards(found.filter((c) => (filter === 'all' ? true : filter === 'open' ? !c.closed : filter === 'closed' ? c.closed : c.kind === filter)), sort);
  const counts = { all: found.length, open: found.filter((c) => !c.closed).length, closed: found.filter((c) => c.closed).length, vip: found.filter((c) => c.kind === 'vip').length, section: found.filter((c) => c.kind === 'section').length };
  const sum = found.reduce((s, c) => s + c.sum, 0);
  return (
    <div className="st-view" data-testid="st-objects">
      <div className="st-title"><h1>Объекты</h1><p>{counts.open} в работе · {sum > 0 ? `${short(sum)} по заявкам` : 'суммы не указаны'}</p></div>
      <div className="st-toolbar">
        <div className="st-chips" role="group" aria-label="Фильтр объектов">
          {[['all', 'Все'], ['open', 'В работе'], ['closed', 'Закрытые'], ['vip', 'С графиком работ'], ...(sections.length ? [['section', 'Разделы завода']] : [])].map(([id, label]) => (
            <button key={id} type="button" className={filter === id ? 'is-on' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <b>{counts[id]}</b></button>
          ))}
        </div>
        <label className="st-select">Сначала
          <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="due">ближайший срок</option><option value="sum">большая сумма</option><option value="progress">высокая готовность</option></select>
        </label>
      </div>
      {list.length === 0 ? <p className="st-empty st-card">Ничего не найдено.</p> : (
        <div className="st-objects">
          {list.map((c, i) => (
            <button type="button" key={c.id} className={`st-object${i === 0 && !c.closed ? ' st-object--dark' : ''}`} onClick={() => setPicked(c)} data-testid="st-object">
              <span className="st-object-top"><em>{c.kind === 'deal' ? `№ ${String(c.id).slice(-6)}` : c.kind === 'section' ? 'Завод' : 'Объект'}</em><i className="st-tag st-tag--plain">{c.kind === 'deal' ? 'Заявка' : c.kind === 'section' ? 'Раздел' : 'График работ'}</i></span>
              <strong>{c.title}</strong>
              <span className="st-object-sub">{[c.client, c.location].filter(Boolean).join(' · ') || 'заказчик не указан'}</span>
              <span className="st-object-stage"><Ring value={c.progress} /><span><em>{c.kind === 'deal' ? `Стадия ${c.stage + 1} из ${c.steps}` : 'Работы'}</em><b>{c.stageLabel}</b><Dots done={c.stage} total={c.steps} /></span></span>
              {c.timeUsed != null && <span className="st-object-bar"><span><em>Срок израсходован</em><b>{c.timeUsed}%</b></span><span className={`st-progressbar${c.lateDays ? ' late' : ''}`}><i style={{ width: `${c.timeUsed}%` }} /></span></span>}
              <span className="st-object-foot"><span className={c.kind !== 'deal' && c.overdue ? 'late' : ''}>{c.kind !== 'deal' && c.overdue ? `просрочено работ: ${c.overdue}` : c.sum > 0 ? short(c.sum) : ''}</span><span className={c.lateDays ? 'late' : ''}>{c.lateDays ? `срок прошёл ${c.lateDays} дн.` : c.due ? `до ${dayMonth(c.due)}` : c.closed ? (c.kind === 'section' ? 'сдан' : 'закрыта') : 'без срока'}</span></span>
            </button>
          ))}
        </div>
      )}
      {picked && <ObjectDrawer card={picked} today={today} onClose={() => setPicked(null)} onOpen={(raw) => { setPicked(null); onOpen(raw); }} onOpenWork={(w) => { setPicked(null); onOpenWork(w); }} />}
    </div>
  );
}

function AreaChart({ title, hint, labels, values, format }) {
  const [hover, setHover] = useState(null);
  const [W, setW] = useState(640);
  const box = useRef(null);
  // ширина графика — по месту на экране, чтобы подписи не растягивались и не мельчали
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(Math.max(220, Math.round(el.clientWidth) - 58)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 190;
  const p = areaPath(values, W, H, 14);
  if (p.pts.length < 2) return null;
  const ticks = [1, 0.5, 0].map((k) => ({ y: 14 + (H - 14) * (1 - k), v: p.max * k }));
  const step = Math.max(1, Math.ceil(labels.length / 6));
  return (
    <section className="st-card st-chart" data-testid="st-area">
      <div className="st-card-head"><div><h3>{title}</h3><p>{hover != null ? `${labels[hover]}: ${format(values[hover])}` : hint}</p></div></div>
      <div className="st-chart-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`-46 0 ${W + 58} ${H + 26}`} width={W + 58} height={H + 26} role="img" aria-label={`${title}: ${labels.map((l, i) => `${l} — ${format(values[i])}`).join(', ')}`}>
          {ticks.map((t) => <g key={t.y}><line x1="0" x2={W} y1={t.y} y2={t.y} className="grid" /><text x="-8" y={t.y + 4} textAnchor="end">{format(t.v)}</text></g>)}
          <path d={p.area} className="area" /><path d={p.line} className="line" />
          {p.pts.map((pt, i) => (
            <g key={i}>
              {i % step === 0 || i === p.pts.length - 1 ? <text x={pt.x} y={H + 18} textAnchor={i === 0 ? 'start' : i === p.pts.length - 1 ? 'end' : 'middle'}>{labels[i]}</text> : null}
              {hover === i && <><line x1={pt.x} x2={pt.x} y1="14" y2={H} className="cursor" /><circle cx={pt.x} cy={pt.y} r="4.5" className="dot" /></>}
              <rect x={pt.x - W / p.pts.length / 2} y="0" width={W / p.pts.length} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}

/** Шапка отчётов: вкладки, четыре плитки и главный график вкладки. Таблицы раздела рисует сама страница. */
export function ReportsHead({ data, sections, section, setSection, onExport }) {
  const l = data.leads; const m = data.money; const c = data.closeouts; const b = data.brigades; const mat = data.materials;
  const months = l.byMonth || [];
  const lastTwo = months.slice(-2);
  const tiles = {
    close: [['Ждут вас', c.stages.analyst, 'нажали «Передать аналитику»'], ['Заполняют учёт', c.stages.report, 'менеджер и инженер'], ['Закрыто', c.stages.closed, 'документы готовы'], ['Материалы по факту', short(c.materialsSum), `техника ${num(c.equipmentHours)} ч · люди ${num(c.manHours)} ч`]],
    leads: [['Лидов всего', num(l.total), months.length ? `за ${months.length} мес.` : '', lastTwo.length === 2 && lastTwo[0].total >= 5 ? growth(lastTwo[1].total, lastTwo[0].total) : null], ['Конверсия', `${num(l.conversion)}%`, `${l.buckets.won} успешных из ${l.total}`], ['В воронке', short(l.pipelineSum), `без бюджета ${l.noBudget}`], ['До сделки', l.avgCloseDays ? `${num(l.avgCloseDays)} дн.` : '—', 'в среднем']],
    money: [['Заказы', short(m.ordersSum), `${m.ordersCount} заказов`], ['Закрыто на', short(m.closedSum), 'по закрытым заказам'], ['Аренда техники', short(m.equipment?.sum), `${m.equipment?.count || 0} заявок`], ['Объекты с графиком', short(m.vipBudget), `оплачено ${short(m.vipPaid)}`]],
    materials: [['Материалы по сметам', short(mat.total), `${mat.positions} позиций`], ['Строк в сметах', num(mat.lines), `объектов ${(mat.byObject || []).length}`], ['По факту', short(c.materialsSum), 'из закрытых заявок'], ['Самая дорогая позиция', short((mat.items || [])[0]?.sum), (mat.items || [])[0]?.name || '—']],
    hours: [['Часы по факту', `${num(b.factHours + c.manHours)} ч`, b.planHours ? `план ${num(b.planHours)} ч` : 'план не задан'], ['Работ сделано', `${b.done} из ${b.works}`, 'по графикам объектов'], ['Просрочено работ', num(b.overdue), 'по графикам объектов'], ['Техника', `${num(c.equipmentHours)} ч`, 'по закрытым заявкам']],
  }[section] || [];
  return (
    <div data-testid="st-reports">
      <div className="st-title st-title--row">
        <div><h1>Отчёты</h1><p>Работы завода, заявки, лиды, деньги, материалы и часы</p></div>
        <button type="button" className="st-pill" onClick={onExport} data-testid="st-export"><Ico name="down" /> Скачать CSV</button>
      </div>
      <div className="st-seg st-seg--tabs" role="tablist" aria-label="Раздел отчёта">
        {sections.map((s) => <button key={s.id} type="button" role="tab" aria-selected={section === s.id} className={section === s.id ? 'is-on' : ''} onClick={() => setSection(s.id)} data-testid={`st-tab-${s.id}`}>{s.label}</button>)}
      </div>
      {tiles.length > 0 && (
        <div className="st-tiles">
          {tiles.map(([label, value, sub, delta], i) => <Tile key={label} dark={i === 0} label={label} value={value} sub={sub} delta={delta} />)}
        </div>
      )}
      {section === 'leads' && months.length > 1 && <AreaChart title="Лиды по месяцам" hint="наведите на график, чтобы прочитать месяц" labels={months.map((x) => monthLabel(x.month))} values={months.map((x) => x.total)} format={(v) => num(Math.round(v))} />}
    </div>
  );
}
