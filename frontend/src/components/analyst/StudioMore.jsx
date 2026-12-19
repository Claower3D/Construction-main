// Кабинет «Студия»: календарь, задачи, команда, окно поиска (Ctrl+K), меню «Новое» и уведомления.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Ico } from './StudioViews';
import { weekDays } from '../../analyst/studio';
import { TASK_COLS, newId, monthGrid, dayItems, moveTask, taskStats, bookedHours, sessionsOn, stepDate, paletteItems } from '../../analyst/planner';
import { factoryDayItems, factorySearch, performers, weekLoad } from '../../analyst/factory';

const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DOW = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const dayMonth = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : '');
const initials = (name) => String(name || '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '—';

/* ── Календарь ── */
export function CalendarView({ doc, deals, today, onDay, onOpenDeal, onNewEvent, apply, notify, factory, onOpenWork }) {
  const [date, setDate] = useState(today);
  const grid = useMemo(() => monthGrid(date), [date]);
  const removeEvent = (e) => { apply((prev) => ({ ...prev, events: prev.events.filter((x) => x.id !== e.id) })); notify(`Событие «${e.title}» удалено`, true); };
  return (
    <div className="st-view" data-testid="st-calendar">
      <div className="st-title st-title--row">
        <div><h1>Календарь</h1><p>Сессии планера, события, сроки заявок{factory ? ' и работы завода: когда начинаются и когда срок' : ''}. Щёлкните по дню — откроется его планер.</p></div>
        <div className="st-toolbar-right">
          <div className="pl-strip">
            <button type="button" className="st-round" onClick={() => setDate(stepDate('month', date, -1))} aria-label="Предыдущий месяц"><Ico name="left" /></button>
            <span className="pl-period">{MONTHS_NOM[Number(date.slice(5, 7)) - 1]} {date.slice(0, 4)}</span>
            <button type="button" className="st-round" onClick={() => setDate(stepDate('month', date, 1))} aria-label="Следующий месяц"><Ico name="right" /></button>
          </div>
          <button type="button" className="st-pill" onClick={() => onNewEvent(today)} data-testid="cal-new"><b aria-hidden="true">+</b> Событие</button>
        </div>
      </div>
      <section className="st-card cal">
        <div className="cal-head">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="cal-grid">
          {grid.map((c) => {
            const items = [...dayItems(doc, deals, c.date), ...factoryDayItems(factory, c.date, today)];
            return (
              <div key={c.date} className={`cal-cell${c.inMonth ? '' : ' is-out'}${c.date === today ? ' is-today' : ''}`} data-date={c.date}>
                <button type="button" className="cal-num" onClick={() => onDay(c.date)} aria-label={`Открыть планер на ${dayMonth(c.date)}`}>{Number(c.date.slice(8, 10))}</button>
                {items.slice(0, 3).map((it) => (it.type === 'work' ? (
                  <button key={`${it.type}${it.id}`} type="button" className={`cal-chip cal-chip--work is-${it.mark} is-${it.tone}`} title={`Работа завода: ${it.mark === 'start' ? 'начало' : it.mark === 'due' ? 'срок' : 'один день'}`} onClick={() => onOpenWork(it.work)} data-testid="cal-work">
                    <em>{it.mark === 'start' ? 'старт' : it.mark === 'due' ? 'срок' : 'день'}</em><span>{it.title}</span>
                  </button>
                ) : (
                  <button key={`${it.type}${it.id}`} type="button" className={`cal-chip cal-chip--${it.type}${it.state ? ` is-${it.state}` : ''}`} title={it.type === 'event' ? 'Событие: щёлкните, чтобы удалить' : it.type === 'deal' ? 'Срок заявки' : 'Сессия планера'}
                    onClick={() => (it.type === 'deal' ? onOpenDeal(it.raw) : it.type === 'event' ? removeEvent(it) : onDay(c.date))}>
                    {it.time && <em>{it.time}</em>}<span>{it.title}</span>
                  </button>
                )))}
                {items.length > 3 && <button type="button" className="cal-more" onClick={() => onDay(c.date)}>ещё {items.length - 3}</button>}
              </div>
            );
          })}
        </div>
        <div className="st-legend"><span className="booked">Сессия</span><span className="cal-l-event">Событие</span><span className="cal-l-deal">Срок заявки</span>{factory && <span className="cal-l-work">Работа завода</span>}</div>
      </section>
    </div>
  );
}

/* ── Задачи ── */
export function TasksView({ doc, apply, today, query, notify, onNewTask, onEditTask, extra = [], factory, onOpenWork }) {
  const [mode, setMode] = useState('board');
  const [who, setWho] = useState('');
  const [src, setSrc] = useState('all'); // all | own | factory
  const crew = useMemo(() => new Map(performers(factory).map((p) => [p.id, p])), [factory]);
  const [drag, setDrag] = useState('');
  const [over, setOver] = useState('');
  const q = String(query || '').trim().toLowerCase();
  const match = (t) => (!who || t.who === who) && (!q || [t.title, t.project].some((v) => String(v).toLowerCase().includes(q)));
  // работы завода стоят на доске рядом со своими задачами, но не двигаются: их состояние меняют в графике завода
  const tasks = [...(src === 'factory' ? [] : doc.tasks.filter(match)), ...(src === 'own' ? [] : extra.filter(match))];
  const st = taskStats(doc, today);
  const openWorks = extra.filter((t) => t.col !== 'done').length;
  const person = (id) => doc.people.find((p) => p.id === id) || crew.get(id);
  const drop = (col, beforeId = '') => {
    setOver('');
    const t = doc.tasks.find((x) => x.id === drag);
    setDrag('');
    if (!t || (t.col === col && !beforeId)) return;
    apply((prev) => moveTask(prev, t.id, col, beforeId));
    if (t.col !== col) notify(`${t.title} → ${TASK_COLS.find((c) => c.id === col).title}`, true);
  };
  const card = (t) => (t.ro ? (
    <article key={t.id} className={`st-task is-ro${t.urgent ? ' is-late' : ''}`} data-task={t.id} onClick={() => onOpenWork(t.work)} onKeyDown={(e) => { if (e.key === 'Enter') onOpenWork(t.work); }} tabIndex={0} role="button" aria-label={`Работа завода: ${t.title}`} data-testid="task-work">
      <span className="st-task-top"><em>{t.project}</em><i className={`st-tag${t.work.check && t.col !== 'done' ? '' : ' st-tag--plain'}`}>{t.work.check && t.col !== 'done' ? 'уточнить' : 'завод'}</i></span>
      <strong>{t.title}</strong>
      <span className="st-task-foot"><span>{person(t.who) ? <><i className="st-avatar">{initials(person(t.who).name)}</i> {person(t.who).name}</> : ''}</span><span>{t.col === 'done' ? `сдано ${dayMonth(t.work.factEnd || t.due)}` : t.urgent ? `срок прошёл ${dayMonth(t.due)}` : `до ${dayMonth(t.due)}`}</span></span>
    </article>
  ) : (
    <article key={t.id} className={`st-task${t.col !== 'done' && t.due && t.due < today ? ' is-late' : ''}`} draggable data-task={t.id}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); setDrag(t.id); }} onDragEnd={() => { setDrag(''); setOver(''); }}
      onDragOver={(e) => { if (drag && drag !== t.id) { e.preventDefault(); e.stopPropagation(); setOver(t.col); } }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(t.col, t.id); }}
      onClick={() => onEditTask(t)} onKeyDown={(e) => { if (e.key === 'Enter') onEditTask(t); }} tabIndex={0} role="button" aria-label={`Задача: ${t.title}`}>
      <span className="st-task-top"><em>{t.project || 'без объекта'}</em>{t.urgent && <i className="st-tag st-tag--hot">срочно</i>}</span>
      <strong>{t.title}</strong>
      <span className="st-task-foot"><span>{person(t.who) ? <><i className="st-avatar">{initials(person(t.who).name)}</i> {person(t.who).name}</> : 'никому'}</span><span>{t.due ? (t.col !== 'done' && t.due < today ? `срок прошёл ${dayMonth(t.due)}` : `до ${dayMonth(t.due)}`) : ''}</span></span>
    </article>
  ));
  return (
    <div className="st-view" data-testid="st-tasks">
      <div className="st-title st-title--row">
        <div><h1>Задачи</h1><p>{st.open} открыто · {st.review} на проверке · {st.late ? <b>{st.late} просрочено</b> : 'просроченных нет'}{extra.length > 0 ? ` · работ завода в работе: ${openWorks}` : ''}</p></div>
        <button type="button" className="st-pill" onClick={() => onNewTask('todo')} data-testid="task-new"><b aria-hidden="true">+</b> Задача</button>
      </div>
      <div className="st-toolbar">
        <div className="st-toolbar-right">
          <label className="st-select">Чьи
            <select value={who} onChange={(e) => setWho(e.target.value)}><option value="">все</option>{[...doc.people, ...crew.values()].map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label>
          {extra.length > 0 && (
            <div className="st-chips" role="group" aria-label="Что показывать">
              {[['all', 'Всё'], ['own', 'Свои задачи'], ['factory', 'Завод']].map(([id, label]) => <button key={id} type="button" className={src === id ? 'is-on' : ''} aria-pressed={src === id} onClick={() => setSrc(id)} data-testid={`task-src-${id}`}>{label}</button>)}
            </div>
          )}
        </div>
        <div className="st-seg" role="tablist" aria-label="Вид задач">
          <button type="button" role="tab" aria-selected={mode === 'board'} className={mode === 'board' ? 'is-on' : ''} onClick={() => setMode('board')}>Доска</button>
          <button type="button" role="tab" aria-selected={mode === 'list'} className={mode === 'list' ? 'is-on' : ''} onClick={() => setMode('list')} data-testid="task-list">Список</button>
        </div>
      </div>
      {mode === 'board' ? (
        <div className="st-board">
          {TASK_COLS.map((col) => {
            const list = tasks.filter((t) => t.col === col.id);
            return (
              <section key={col.id} className={`st-col${over === col.id ? ' is-over' : ''}`} data-testid={`task-col-${col.id}`}
                onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(col.id); } }} onDragLeave={() => setOver((o) => (o === col.id ? '' : o))} onDrop={(e) => { e.preventDefault(); drop(col.id); }}>
                <header><span><i className={`st-coldot st-coldot--${col.id === 'todo' ? 'work' : col.id === 'doing' ? 'report' : col.id === 'review' ? 'analyst' : 'closed'}`} />{col.title}</span><span><b>{list.length}</b><button type="button" className="st-col-add" onClick={() => onNewTask(col.id)} aria-label={`Новая задача в «${col.title}»`}>+</button></span></header>
                {list.length === 0 && <p className="st-empty">Перетащите сюда задачу</p>}
                {list.map(card)}
              </section>
            );
          })}
        </div>
      ) : (
        <section className="st-card">
          {tasks.length === 0 ? <p className="st-empty">Задач нет.</p> : (
            <ul className="st-rows st-rows--tasks">
              {tasks.map((t) => (
                <li key={t.id}>
                  <button type="button" className="st-rows-name" onClick={() => (t.ro ? onOpenWork(t.work) : onEditTask(t))}><b>{t.title}</b><em>{[t.project, person(t.who)?.name].filter(Boolean).join(' · ') || 'без объекта и исполнителя'}</em></button>
                  <span className="st-chip">{TASK_COLS.find((c) => c.id === t.col).title}</span>
                  <span className="st-rows-num">{t.urgent ? 'срочно' : ''}</span>
                  <span className={`st-rows-due${t.col !== 'done' && t.due && t.due < today ? ' late' : ''}`}>{t.due ? dayMonth(t.due) : 'без срока'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/* ── Команда ── */
export function TeamView({ doc, apply, today, notify, onNewPerson, brigades, factory }) {
  const week = useMemo(() => weekDays(today), [today]);
  const crew = useMemo(() => performers(factory), [factory]);
  const load = useMemo(() => new Map(weekLoad(factory, today).map((p) => [p.id, p])), [factory, today]);
  const [ask, setAsk] = useState('');
  const remove = (p) => {
    apply((prev) => ({ ...prev, people: prev.people.filter((x) => x.id !== p.id) }));
    setAsk('');
    notify(`${p.name} убран из команды. Его сессии и задачи остались без исполнителя.`, true);
  };
  const addBrigades = () => {
    apply((prev) => ({ ...prev, people: [...prev.people, ...(brigades || []).filter((b) => !prev.people.some((p) => p.name === b.name)).map((b) => ({ id: newId('p'), name: b.name, role: b.foreman ? `бригадир ${b.foreman}` : '', group: 'Бригады' }))] }));
    notify('Бригады из каталога добавлены в команду', true);
  };
  const missing = (brigades || []).filter((b) => !doc.people.some((p) => p.name === b.name));
  return (
    <div className="st-view" data-testid="st-team">
      <div className="st-title st-title--row">
        <div><h1>Команда</h1><p>{doc.people.length} в команде{crew.length ? ` · исполнителей завода: ${crew.length}` : ''} · загрузка за эту неделю</p></div>
        <div className="st-toolbar-right">
          {missing.length > 0 && <button type="button" className="st-pill st-pill--soft" onClick={addBrigades}>Бригады из каталога: {missing.length}</button>}
          <button type="button" className="st-pill" onClick={onNewPerson} data-testid="team-new"><b aria-hidden="true">+</b> Человек</button>
        </div>
      </div>
      {doc.people.length === 0 && crew.length === 0 ? <p className="st-empty st-card">В команде пока никого. Добавьте людей и бригады — по ним строится планер.</p> : (
        <div className="st-objects">
          {doc.people.map((p) => {
            const h = bookedHours(doc, p.id, week);
            const todayN = sessionsOn(doc, today).filter((s) => s.who === p.id).length;
            const tasks = doc.tasks.filter((t) => t.who === p.id && t.col !== 'done').length;
            return (
              <div key={p.id} className="st-object st-person" data-testid="team-card">
                <span className="st-object-top"><em>{p.group}</em>
                  {ask === p.id ? <span className="st-person-ask"><button type="button" onClick={() => remove(p)}>Убрать</button><button type="button" onClick={() => setAsk('')}>Оставить</button></span>
                    : <button type="button" className="st-person-del" onClick={() => setAsk(p.id)} aria-label={`Убрать из команды: ${p.name}`}><Ico name="close" size={14} /></button>}
                </span>
                <span className="st-person-head"><i className="st-avatar st-avatar--me">{initials(p.name)}</i><span><strong>{p.name}</strong><em>{p.role || 'роль не указана'}</em></span></span>
                <span className="st-object-bar"><span><em>Занято на неделе</em><b>{String(h).replace('.', ',')} ч из 40</b></span><span className={`st-progressbar${h > 40 ? ' late' : ''}`}><i style={{ width: `${Math.min(100, Math.round((h / 40) * 100))}%` }} /></span></span>
                <span className="st-object-foot"><span>сегодня сессий: {todayN}</span><span>задач: {tasks}</span></span>
              </div>
            );
          })}
          {crew.map((p) => {
            const l = load.get(p.id) || { busy: 0, capacity: 0, works: 0 };
            return (
              <div key={p.id} className="st-object st-person" data-testid="team-crew">
                <span className="st-object-top"><em>Завод · {p.kind === 'brigade' ? 'бригада' : 'компания'}</em><i className="st-tag st-tag--plain">из графика завода</i></span>
                <span className="st-person-head"><i className="st-avatar st-avatar--me" style={p.color ? { background: p.color, color: '#10131a' } : undefined}>{initials(p.name.replace(/^(ТОО|ИП|АО)\s+/i, ''))}</i><span><strong>{p.name}</strong><em>{p.role}</em></span></span>
                <span className="st-object-bar"><span><em>Занято на неделе</em><b>{l.busy} из {l.capacity} дн.</b></span><span className="st-progressbar"><i style={{ width: `${l.capacity ? Math.round((l.busy / l.capacity) * 100) : 0}%` }} /></span></span>
                {(p.members.length > 0 || p.equipment.length > 0) && <p className="st-person-list">{[...p.members, ...p.equipment].join(' · ')}</p>}
                <span className="st-object-foot"><span>работ на этой неделе: {l.works}</span><span /></span>
              </div>
            );
          })}
        </div>
      )}
      <p className="st-note">Команда здесь — список для планера и задач. Вход на сайт этим людям он не даёт: учётные записи заводит администратор.</p>
    </div>
  );
}

/* ── Небольшие формы: задача, событие, человек ── */
export function QuickForm({ kind, value, doc, deals, onSave, onDelete, onClose }) {
  const [f, setF] = useState(value);
  const [error, setError] = useState('');
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setError(''); };
  const titles = { task: f.id ? 'Задача' : 'Новая задача', event: 'Событие календаря', person: 'Человек или бригада' };
  const submit = (e) => {
    e.preventDefault();
    const name = String(kind === 'person' ? f.name : f.title || '').trim();
    if (!name) { setError(kind === 'person' ? 'Напишите имя или название бригады.' : 'Напишите название.'); return; }
    if (kind === 'event' && !f.date) { setError('Укажите дату события.'); return; }
    onSave({ ...f, id: f.id || newId(kind[0]) });
  };
  return (
    <div className="st-drawer-wrap" onClick={onClose} role="presentation">
      <form className="st-drawer st-form" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-label={titles[kind]} data-testid={`form-${kind}`}>
        <header><div><h3>{titles[kind]}</h3></div><button type="button" className="st-round" onClick={onClose} aria-label="Закрыть"><Ico name="close" /></button></header>
        {kind === 'person' ? (
          <>
            <label>Имя или название бригады<input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={80} autoFocus data-testid="f-name" /></label>
            <label>Роль<input value={f.role} onChange={(e) => set('role', e.target.value)} placeholder="Например: инженер ПТО" maxLength={80} /></label>
            <label>Группа<input value={f.group} onChange={(e) => set('group', e.target.value)} list="st-groups" placeholder="Инженеры, Бригады, Офис" maxLength={40} data-testid="f-group" /><datalist id="st-groups">{[...new Set(['Инженеры', 'Бригады', 'Офис', ...doc.people.map((p) => p.group)])].map((g) => <option key={g} value={g} />)}</datalist></label>
          </>
        ) : (
          <>
            <label>Название<input value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={160} autoFocus data-testid="f-title" /></label>
            {kind === 'task' && (
              <>
                <label>Объект или заявка<input value={f.project} onChange={(e) => set('project', e.target.value)} list="st-deals" maxLength={120} /><datalist id="st-deals">{(deals || []).slice(0, 60).map((d) => <option key={d.id} value={d.title} />)}</datalist></label>
                <div className="st-form-2">
                  <label>Кому<select value={f.who} onChange={(e) => set('who', e.target.value)}><option value="">никому</option>{doc.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                  <label>Срок<input type="date" value={f.due} onChange={(e) => set('due', e.target.value)} /></label>
                  <label>Колонка<select value={f.col} onChange={(e) => set('col', e.target.value)}>{TASK_COLS.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
                  <label className="st-form-check"><input type="checkbox" checked={!!f.urgent} onChange={(e) => set('urgent', e.target.checked)} /> Срочно</label>
                </div>
              </>
            )}
            {kind === 'event' && (
              <div className="st-form-2">
                <label>Дата<input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} data-testid="f-date" /></label>
                <label>Время<input type="time" value={f.time} onChange={(e) => set('time', e.target.value)} /></label>
              </div>
            )}
          </>
        )}
        {error && <p className="st-form-error" role="alert">{error}</p>}
        <div className="st-form-actions">
          <button type="submit" className="st-pill" data-testid="f-save">Сохранить</button>
          {f.id && onDelete && <button type="button" className="st-pill st-pill--ghost" onClick={() => onDelete(f)}>Удалить</button>}
        </div>
      </form>
    </div>
  );
}

/* ── Поиск по Ctrl+K ── */
export function CommandPalette({ pages, deals, doc, factory, onPick, onClose }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const groups = useMemo(() => {
    const base = paletteItems(q, { pages, deals, doc });
    const works = factorySearch(factory, q);
    if (!works.length) return base;
    const at = base.findIndex((g) => g.title === 'Перейти');
    return [...base.slice(0, at < 0 ? base.length : at), { title: 'Работы завода', items: works }, ...(at < 0 ? [] : base.slice(at))];
  }, [q, pages, deals, doc, factory]);
  const flat = groups.flatMap((g) => g.items);
  const listRef = useRef(null);
  useEffect(() => { setAt(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector('.is-at')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(flat.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    if (e.key === 'Enter' && flat[at]) { e.preventDefault(); onPick(flat[at]); }
  };
  let n = -1;
  return (
    <div className="st-palette-wrap" onClick={onClose} role="presentation">
      <div className="st-palette" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Поиск" data-testid="st-palette">
        <label className="st-palette-in"><Ico name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} placeholder="Заявки, работы завода, сессии, задачи, люди…" autoFocus aria-label="Что найти" /><kbd>esc</kbd></label>
        <div className="st-palette-list" ref={listRef}>
          {groups.length === 0 && <p className="st-empty">Ничего не нашлось.</p>}
          {groups.map((g) => (
            <div key={g.title}>
              <span className="st-over">{g.title}</span>
              {g.items.map((it) => { n += 1; const i = n; return (
                <button key={`${it.type}${it.id}`} type="button" className={i === at ? 'is-at' : ''} onMouseEnter={() => setAt(i)} onClick={() => onPick(it)}>
                  <i><Ico name={it.type === 'page' ? 'grid' : it.type === 'deal' ? 'folder' : it.type === 'task' ? 'check' : it.type === 'person' ? 'user' : it.type === 'work' ? 'flag' : 'clock'} /></i>
                  <span><b>{it.title}</b><em>{it.sub}</em></span><Ico name="right" />
                </button>
              ); })}
            </div>
          ))}
        </div>
        <footer><span><kbd>↑↓</kbd> выбрать</span><span><kbd>↵</kbd> открыть</span></footer>
      </div>
    </div>
  );
}

/* ── Меню «Новое» и уведомления ── */
export function TopMenus({ notices, onNew, onNotice }) {
  const [open, setOpen] = useState('');
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(''); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(''); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span className="st-menus" ref={ref}>
      <button type="button" className="st-round st-bell" onClick={() => setOpen(open === 'bell' ? '' : 'bell')} aria-label={`Уведомления: ${notices.length}`} aria-expanded={open === 'bell'} data-testid="st-bell"><Ico name="bell" />{notices.length > 0 && <b>{notices.length}</b>}</button>
      <button type="button" className="st-pill" onClick={() => setOpen(open === 'new' ? '' : 'new')} aria-expanded={open === 'new'} data-testid="st-new" aria-label="Новое" title="Новое: сессия, задача, событие, человек"><b aria-hidden="true">+</b><span className="st-new-label"> Новое</span></button>
      {open === 'bell' && (
        <div className="st-pop" role="menu" data-testid="st-bell-pop">
          <span className="st-over">Уведомления</span>
          {notices.length === 0 && <p className="st-empty">Пока тихо.</p>}
          {notices.map((nt) => <button key={nt.id} type="button" role="menuitem" onClick={() => { setOpen(''); onNotice(nt); }}><span><b>{nt.title}</b><em>{nt.sub}</em></span></button>)}
        </div>
      )}
      {open === 'new' && (
        <div className="st-pop" role="menu" data-testid="st-new-pop">
          <span className="st-over">Новое</span>
          {[['session', 'clock', 'Сессия в планере'], ['task', 'check', 'Задача'], ['event', 'flag', 'Событие календаря'], ['person', 'user', 'Человек в команду']].map(([id, icon, label]) => (
            <button key={id} type="button" role="menuitem" onClick={() => { setOpen(''); onNew(id); }} data-testid={`st-new-${id}`}><Ico name={icon} /><span><b>{label}</b></span></button>
          ))}
        </div>
      )}
    </span>
  );
}
