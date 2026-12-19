// Планер кабинета «Студия»: день по часам, неделя и месяц по дням.
// Сессию можно перетащить — все, кто идёт следом за ней, сдвигаются вместе; перенос на другую строку меняет исполнителя.
// За край полосы меняется её длина. Работы завода двигаются по дням (неделя и месяц): их новые даты уходят в график завода.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ico } from './StudioViews';
import { weekDays, toCsv } from '../../analyst/studio';
import {
  DAY_FROM, DAY_TO, SNAP, KINDS, STATES, fromMin, newId, sessionError, followersOf, wouldCycle, moveSession,
  stepDate, plannerRows, plannerStats, sessionsFromDeals, gesture, changedSessions, demoDay, hasDemo, removeDemo, freeHours, nextSession, agenda,
} from '../../analyst/planner';
import { withFactory, workMoves } from '../../analyst/factory';

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const DOW = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const DOW_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
const dowOf = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
const dayNum = (iso) => Number(iso.slice(8, 10));
const hoursStr = (h) => `${String(h).replace('.', ',')} ч`;
const SCALES = [['day', 'День'], ['week', 'Неделя'], ['month', 'Месяц']];
const KIND_ICON = {
  work: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3', site: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 8a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  review: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z',
  meet: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0-1-5.8M17.5 14.2A6 6 0 0 1 21 20',
};
const KindIco = ({ kind }) => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={KIND_ICON[kind] || KIND_ICON.work} /></svg>;

export function blankSession(date, who = '') {
  return { id: '', title: '', who, date, dateEnd: '', start: '10:00', end: '11:00', kind: 'work', state: 'booked', follows: '', dealId: '', note: '' };
}

export function SessionEditor({ doc, session, deals, onSave, onDelete, onClose, onOpenDeal, onNudge }) {
  const [f, setF] = useState(session);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setError(''); };
  const isNew = !session.id;
  const others = doc.sessions.filter((s) => s.id !== f.id && !(f.id && wouldCycle(doc, f.id, s.id))).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  const deal = f.dealId ? (deals || []).find((d) => String(d.id) === f.dealId) : null;
  const submit = (e) => {
    e.preventDefault();
    const msg = sessionError(f);
    if (msg) { setError(msg); return; }
    onSave({ ...f, id: f.id || newId('s') });
  };
  return (
    <div className="st-drawer-wrap" onClick={onClose} role="presentation">
      <form className="st-drawer st-form" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-label={isNew ? 'Новая сессия' : 'Сессия'} data-testid="pl-editor">
        <header><div><h3>{isNew ? 'Новая сессия' : 'Сессия'}</h3><p>{isNew ? 'Время работы человека или бригады' : `следом идут: ${followersOf(doc, f.id).length}`}</p></div><button type="button" className="st-round" onClick={onClose} aria-label="Закрыть"><Ico name="close" /></button></header>
        <label>Что делаем<input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Например: выезд на замеры" maxLength={120} autoFocus={isNew} data-testid="pl-f-title" /></label>
        <label>Кто
          <select value={f.who} onChange={(e) => set('who', e.target.value)} data-testid="pl-f-who"><option value="">Не назначено</option>{doc.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <div className="st-form-2">
          <label>Дата<input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} data-testid="pl-f-date" /></label>
          <label>По (если несколько дней)<input type="date" value={f.dateEnd} min={f.date} onChange={(e) => set('dateEnd', e.target.value)} /></label>
          <label>Начало<input type="time" step="900" value={f.start} onChange={(e) => set('start', e.target.value)} data-testid="pl-f-start" /></label>
          <label>Конец<input type="time" step="900" value={f.end === '24:00' ? '23:59' : f.end} onChange={(e) => set('end', e.target.value)} data-testid="pl-f-end" /></label>
          <label>Вид<select value={f.kind} onChange={(e) => set('kind', e.target.value)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
          <label>Состояние<select value={f.state} onChange={(e) => set('state', e.target.value)} data-testid="pl-f-state">{STATES.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
        </div>
        <label>Идёт следом за
          <select value={f.follows} onChange={(e) => set('follows', e.target.value)} data-testid="pl-f-follows"><option value="">ни за кем</option>{others.map((s) => <option key={s.id} value={s.id}>{s.title} · {dayNum(s.date)} {MONTHS[Number(s.date.slice(5, 7)) - 1]} {s.start}</option>)}</select>
          <em>Если ту сессию сдвинут, эта сдвинется вместе с ней.</em>
        </label>
        <label>Заявка
          <select value={f.dealId} onChange={(e) => { const d = (deals || []).find((x) => String(x.id) === e.target.value); setF((x) => ({ ...x, dealId: e.target.value, title: x.title || (d ? d.title : '') })); }}><option value="">без заявки</option>{(deals || []).map((d) => <option key={d.id} value={String(d.id)}>{d.title}</option>)}</select>
        </label>
        <label>Заметка<textarea rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} maxLength={500} /></label>
        {error && <p className="st-form-error" role="alert">{error}</p>}
        <div className="st-form-actions">
          <button type="submit" className="st-pill" data-testid="pl-f-save">{isNew ? 'Добавить в планер' : 'Сохранить'}</button>
          {!isNew && <button type="button" className="st-pill st-pill--soft" onClick={() => onNudge(f.id, 15)}>+15 мин</button>}
          {deal && <button type="button" className="st-pill st-pill--soft" onClick={() => onOpenDeal(deal)}>Открыть заявку</button>}
          {!isNew && (ask
            ? <button type="button" className="st-pill st-pill--danger" onClick={() => onDelete(f.id)} data-testid="pl-f-delete-yes">Точно удалить</button>
            : <button type="button" className="st-pill st-pill--ghost" onClick={() => setAsk(true)} data-testid="pl-f-delete">Удалить</button>)}
        </div>
      </form>
    </div>
  );
}

export default function Planner({ doc, apply, today, nowMin, deals, onOpenDeal, notify, go, brigades, focusDate, focusWeek, factory, onOpenWork, onMoveWorks, compact = false }) {
  // работы завода идут по дням — если своих сессий на сегодня нет, открываем сразу неделю
  const [scale, setScale] = useState(() => (compact ? 'week' : focusDate ? 'day' : focusWeek || (factory && !doc.sessions.some((s) => s.date <= today && (s.dateEnd || s.date) >= today)) ? 'week' : 'day'));
  const [date, setDate] = useState((!compact && (focusDate || focusWeek)) || today);
  const [group, setGroup] = useState('');
  const [edit, setEdit] = useState(null);
  const [drag, setDrag] = useState(null);
  const [links, setLinks] = useState([]);
  const [mode, setMode] = useState('timeline'); // timeline | agenda
  const wrap = useRef(null);
  const dragRef = useRef(null);
  const maxLanes = compact ? 4 : 99;

  useEffect(() => { if (!compact && focusDate) { setDate(focusDate); setScale('day'); } }, [focusDate, compact]);
  useEffect(() => { if (!compact && focusWeek) { setDate(focusWeek); setScale('week'); } }, [focusWeek, compact]);

  // к своим людям и сессиям добавляем исполнителей и работы завода
  const view = useMemo(() => withFactory(doc, factory, today), [doc, factory, today]);
  const toGesture = (d) => ({ id: d.id, mode: d.mode, minutes: scale === 'day' ? d.unit : 0, days: scale === 'day' ? 0 : d.unit });
  // пока тянем — показываем документ таким, каким он станет: видно и новую длину, и сдвиг идущих следом
  const shown = useMemo(() => (drag && drag.unit ? gesture(view, toGesture(drag)).doc : view), [view, drag, scale]); // eslint-disable-line react-hooks/exhaustive-deps
  const { days, rows } = useMemo(() => plannerRows(shown, scale, date, group), [shown, scale, date, group]);
  const factoryCount = useMemo(() => view.sessions.filter((s) => s.ro && s.date <= days[days.length - 1] && (s.dateEnd || s.date) >= days[0]).length, [view, days]);
  const stats = useMemo(() => plannerStats(doc, days), [doc, days]);
  const groups = useMemo(() => [...new Set(view.people.map((p) => p.group))], [view.people]);
  const drafts = useMemo(() => sessionsFromDeals(doc, deals, scale === 'day' ? weekDays(date) : days), [doc, deals, scale, date, days]);
  const strip = scale === 'day' ? weekDays(date) : [];
  const title = scale === 'day' ? `${DOW_FULL[dowOf(date)]}, ${dayNum(date)} ${MONTHS[Number(date.slice(5, 7)) - 1]}`
    : scale === 'week' ? `${dayNum(days[0])}${days[0].slice(5, 7) === days[6].slice(5, 7) ? '' : ` ${MONTHS[Number(days[0].slice(5, 7)) - 1]}`}–${dayNum(days[6])} ${MONTHS[Number(days[6].slice(5, 7)) - 1]}`
      : `${MONTHS_NOM[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
  const span = DAY_TO - DAY_FROM;
  const nowFrac = scale === 'day' && date === today && nowMin >= DAY_FROM && nowMin <= DAY_TO ? (nowMin - DAY_FROM) / span : null;
  const todayCol = scale !== 'day' ? days.indexOf(today) : -1;
  const dm = (iso) => `${dayNum(iso)} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

  // стрелки «идёт следом»: по настоящим координатам полос на экране
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const measure = () => {
      const base = (el.querySelector('.pl-inner') || el).getBoundingClientRect(); // стрелки рисуются внутри сетки — от неё и меряем
      const box = {};
      el.querySelectorAll('[data-ses]').forEach((n) => { const r = n.getBoundingClientRect(); box[n.dataset.ses] = { l: r.left - base.left, r: r.right - base.left, y: r.top - base.top + r.height / 2 }; });
      const out = [];
      shown.sessions.forEach((s) => {
        const a = box[s.follows]; const b = box[s.id];
        if (!a || !b) return;
        const x1 = a.r; const x2 = b.l;
        // следующая правее — уголок между ними; иначе (тот же день или раньше) обходим слева
        const side = Math.min(a.l, b.l) - 12;
        out.push({ id: s.id, d: x2 - x1 > 28 ? `M${x1},${a.y} H${x1 + (x2 - x1) / 2} V${b.y} H${x2 - 7}` : `M${a.l},${a.y} H${side} V${b.y} H${x2 - 7}` });
      });
      setLinks(out);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown, scale, date, group, rows.length]);

  // записывает итог жеста: свои сессии — в документ кабинета, работы завода — в его график
  const commit = (s, g, who) => {
    const res = gesture(view, g);
    const whoChanged = g.mode === 'move' && !s.ro && who != null && who !== s.who;
    if (!res.minutes && !res.days && !whoChanged) return;
    const changed = changedSessions(view, res.doc);
    const own = new Map(changed.filter((x) => !x.ro).map((x) => [x.id, x]));
    const works = workMoves(factory, changed);
    if (works.length && !onMoveWorks) return;
    if (own.size || whoChanged) {
      apply((prev) => ({ ...prev, sessions: prev.sessions.map((x) => { const n = own.get(x.id); const base = n ? { ...x, date: n.date, dateEnd: n.dateEnd, start: n.start, end: n.end } : x; return whoChanged && x.id === s.id ? { ...base, who } : base; }) }));
    }
    const now = res.doc.sessions.find((x) => x.id === s.id);
    const last = now.dateEnd || now.date;
    const what = g.mode === 'move' ? (res.minutes ? `→ ${now.start}` : res.days ? `→ ${dm(now.date)}` : '')
      : g.mode === 'r' ? (res.minutes ? `до ${now.end}` : `до ${dm(last)}`) : (res.minutes ? `с ${now.start}` : `с ${dm(now.date)}`);
    const person = whoChanged ? ` · ${doc.people.find((p) => p.id === who)?.name || 'не назначено'}` : '';
    const text = `${s.title} ${what}${person}${res.moved ? ` · следом сдвинуто: ${res.moved}` : ''}`;
    if (works.length) onMoveWorks(works, { text, withDoc: own.size > 0 || whoChanged }); else notify(text, true);
  };

  const onDown = (e, s) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const track = e.currentTarget.parentElement.getBoundingClientRect();
    const fixed = s.ro && (scale === 'day' || !onMoveWorks); // работы завода двигаются только по дням
    const edge = box.width > 34 && !fixed ? (e.clientX - box.left < 9 ? 'l' : box.right - e.clientX < 9 ? 'r' : 'move') : 'move';
    dragRef.current = { id: s.id, mode: edge, x: e.clientX, y: e.clientY, w: track.width, moved: false, who: s.who, fixed };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = dragRef.current;
    if (!d || d.fixed) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5 && (d.mode !== 'move' || Math.abs(e.clientY - d.y) < 9)) return;
    d.moved = true;
    const unit = scale === 'day' ? Math.round(((dx / d.w) * span) / SNAP) * SNAP : Math.round(dx / (d.w / days.length));
    const row = d.mode === 'move' ? document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-who]') : null;
    // на строку завода сессию не перенести: исполнителей завода назначают в его графике
    setDrag({ id: d.id, mode: d.mode, unit, who: row && !row.dataset.ro ? row.dataset.who : d.who });
  };
  const onUp = (e, id) => {
    const d = dragRef.current;
    dragRef.current = null;
    const s = view.sessions.find((x) => x.id === id);
    if (!d || !s) { setDrag(null); return; }
    if (!d.moved) { setDrag(null); if (s.ro) onOpenWork(s.work); else setEdit(s); return; }
    const dr = drag;
    setDrag(null);
    if (dr) commit(s, toGesture(dr), s.ro ? null : dr.who);
  };

  const save = (s) => {
    apply((prev) => ({ ...prev, sessions: prev.sessions.some((x) => x.id === s.id) ? prev.sessions.map((x) => (x.id === s.id ? s : x)) : [...prev.sessions, s] }));
    setEdit(null);
    notify(`Сессия «${s.title}» сохранена`, true);
  };
  const remove = (id) => {
    const s = doc.sessions.find((x) => x.id === id);
    apply((prev) => ({ ...prev, sessions: prev.sessions.filter((x) => x.id !== id) }));
    setEdit(null);
    notify(`Сессия «${s ? s.title : ''}» удалена`, true);
  };
  const nudge = (id, minutes) => {
    const res = moveSession(doc, id, { minutes });
    if (!res.minutes) { notify('Дальше сдвигать некуда: сессия или идущие следом упираются в конец суток'); return; }
    apply((prev) => moveSession(prev, id, { minutes }).doc);
    setEdit(res.doc.sessions.find((x) => x.id === id));
    notify(`Сдвинуто на ${res.minutes} мин${res.moved ? ` · следом: ${res.moved}` : ''}`, true);
  };
  const addDrafts = () => {
    apply((prev) => ({ ...prev, sessions: [...prev.sessions, ...sessionsFromDeals(prev, deals, scale === 'day' ? weekDays(date) : days)] }));
    notify(`Добавлено сессий из заявок: ${drafts.length}. Назначьте исполнителей — перетащите на строку человека.`, true);
  };
  const dayNames = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  const periodName = scale === 'day' ? dayNames[dowOf(date)] : scale === 'week' ? 'Неделя' : MONTHS_NOM[Number(date.slice(5, 7)) - 1];
  const free = useMemo(() => freeHours(doc, days), [doc, days]);
  const upNext = useMemo(() => (scale === 'day' && date === today ? nextSession(doc, today, nowMin) : null), [doc, scale, date, today, nowMin]);
  const list = useMemo(() => (mode === 'agenda' ? agenda(shown, days) : []), [mode, shown, days]);
  // под днём: сколько сессий и работ дня уже сделано (сплошная часть) и сколько ещё нет (штриховка)
  const stripLoad = useMemo(() => Object.fromEntries(strip.map((d) => { const all = view.sessions.filter((s) => s.date <= d && (s.dateEnd || s.date) >= d); return [d, { total: all.length, done: all.filter((s) => s.state === 'done').length }]; })), [view, strip.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const exportWeek = () => {
    const week = weekDays(date);
    const rowsCsv = agenda(view, week).map((s) => ({ ...s, kindName: s.ro ? 'работа завода' : KINDS.find((k) => k.id === s.kind)?.label, stateName: s.ro ? (s.tone === 'late' ? 'срок прошёл' : s.state === 'done' ? 'сделано' : s.state === 'pencilled' ? 'по плану' : 'идёт') : STATES.find((k) => k.id === s.state)?.label, time: s.ro ? 'весь день' : `${s.start}–${s.end}` }));
    if (!rowsCsv.length) { notify('На этой неделе нечего выгружать'); return; }
    const blob = new Blob(['\ufeff', toCsv([{ title: 'Дата', key: 'day' }, { title: 'Время', key: 'time' }, { title: 'Что', key: 'title' }, { title: 'Кто', key: 'whoName' }, { title: 'Вид', key: 'kindName' }, { title: 'Состояние', key: 'stateName' }, { title: 'Заметка', key: 'note' }], rowsCsv)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `qazgost-planer-${week[0]}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    notify(`Файл ${a.download} скачан`);
  };
  const demo = hasDemo(doc);
  const addDemo = () => {
    const day = scale === 'day' ? date : today;
    apply((prev) => demoDay(prev, day));
    setDate(day); setScale('day'); setGroup('');
    notify('Тестовый день «Установка септика» добавлен: Тест 1, Тест 2 и Тест 3. Тяните полосы — связанные сдвинутся следом.', true);
  };
  const dropDemo = () => { apply((prev) => removeDemo(prev)); notify('Тестовые исполнители и сессии убраны', true); };
  const demoButton = demo
    ? <button type="button" className="st-pill st-pill--soft" onClick={dropDemo} data-testid="pl-demo-remove">Убрать тестовые</button>
    : <button type="button" className="st-pill st-pill--soft" onClick={addDemo} data-testid="pl-demo">Тестовый день</button>;
  const addBrigades = () => {
    apply((prev) => ({ ...prev, people: [...prev.people, ...(brigades || []).filter((b) => !prev.people.some((p) => p.name === b.name)).map((b) => ({ id: newId('p'), name: b.name, role: b.foreman ? `бригадир ${b.foreman}` : '', group: 'Бригады' }))] }));
    notify('Бригады из каталога добавлены в команду', true);
  };

  const ticks = scale === 'day'
    ? Array.from({ length: (DAY_TO - DAY_FROM) / 60 + 1 }, (_, i) => ({ key: i, left: (i * 60 / span) * 100, label: fromMin(DAY_FROM + i * 60) }))
    : days.map((d, i) => ({ key: d, left: ((i + 0.5) / days.length) * 100, label: scale === 'week' ? `${DOW[i]} ${dayNum(d)}` : String(dayNum(d)), today: d === today, off: dowOf(d) > 4, date: d }));
  const cols = scale === 'day' ? (DAY_TO - DAY_FROM) / 60 : days.length;
  const shownRows = compact ? rows.filter((r) => r.who && (r.person.ro || r.items.length > 0)) : rows;

  const scaleSeg = (
    <div className="st-seg" role="tablist" aria-label="Шкала планера">
      {SCALES.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={scale === id} className={scale === id ? 'is-on' : ''} onClick={() => setScale(id)} data-testid={`pl-scale-${id}`}>{label}</button>)}
    </div>
  );

  const board = (
    <section className={`st-card pl${drag ? ' is-dragging' : ''}${compact ? ' pl--compact' : ''}`} ref={wrap} style={{ '--pl-cols': cols }} data-scale={scale} data-testid="pl-board">
      {compact && (
        <div className="st-card-head pl-compact-head">
          <div><h3>{factory ? 'На заводе' : 'Расписание'} · {title}</h3><p>Тяните полосу, чтобы перенести, за край — чтобы изменить длину; идущие следом сдвинутся сами</p></div>
          <div className="st-toolbar-right">
            {demoButton}
            {scaleSeg}
            <div className="st-seg">
              <button type="button" onClick={() => setDate(stepDate(scale, date, -1))} aria-label="Назад"><Ico name="left" /></button>
              <button type="button" className={days.includes(today) ? 'is-on' : ''} onClick={() => setDate(today)}>Сегодня</button>
              <button type="button" onClick={() => setDate(stepDate(scale, date, 1))} aria-label="Вперёд"><Ico name="right" /></button>
            </div>
            <button type="button" className="st-round fh-go" onClick={() => go('planner')} aria-label="Открыть планер" title="Открыть планер" data-testid="fh-to-planner"><Ico name="arrow" /></button>
          </div>
        </div>
      )}
      <div className="pl-scroll">
        <div className="pl-inner">
          <div className="pl-head">
            <span className="pl-who-h">Кто</span>
            <div className="pl-axis">
              {ticks.map((t) => (scale === 'day'
                ? <span key={t.key} style={{ left: `${t.left}%` }}>{t.label}</span>
                : <button key={t.key} type="button" className={`${t.today ? 'is-today' : ''}${t.off ? ' is-off' : ''}`} style={{ left: `${t.left}%` }} onClick={() => { setDate(t.date); setScale('day'); }} title="Открыть день">{t.label}</button>))}
              {nowFrac != null && <b className="pl-now-label" style={{ left: `${nowFrac * 100}%` }}>{fromMin(nowMin)}</b>}
            </div>
          </div>
          {shownRows.length === 0 && <p className="st-empty">На эти дни ничего не назначено.</p>}
          {shownRows.map((row) => {
            const lanes = Math.min(maxLanes, row.lanes);
            const hidden = row.items.filter((it) => it.lane >= maxLanes).length;
            return (
              <div className={`pl-row${drag && drag.mode === 'move' && drag.who === row.who ? ' is-target' : ''}`} key={row.who || 'loose'}>
                <div className="pl-who">
                  <i className="st-avatar" data-dot={row.person.color ? '1' : undefined} style={row.person.color ? { '--fh-dot': row.person.color } : undefined}>{row.person.name.replace(/^(ТОО|ИП|АО)\s+/i, '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '—'}</i>
                  <span><b title={row.person.name}>{row.person.name}</b>
                    {hidden > 0 ? <button type="button" className="pl-more" onClick={() => go('planner')} title="Все работы — в планере">ещё {hidden}</button>
                      : <em>{row.person.ro ? `завод · работ: ${row.items.length}` : row.who ? `${hoursStr(row.hours)} занято` : 'перетащите на человека'}</em>}
                  </span>
                </div>
                <div className="pl-track" data-who={row.who} data-ro={row.person.ro ? '1' : undefined} style={{ height: lanes * 44 + 10 }} onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget || row.person.ro) return;
                  const r = e.currentTarget.getBoundingClientRect(); const frac = (e.clientX - r.left) / r.width;
                  if (scale === 'day') { const a = Math.min(DAY_TO - 60, Math.max(DAY_FROM, Math.round((DAY_FROM + frac * span) / SNAP) * SNAP)); setEdit({ ...blankSession(date, row.who), start: fromMin(a), end: fromMin(a + 60) }); } else setEdit(blankSession(days[Math.min(days.length - 1, Math.max(0, Math.floor(frac * days.length)))], row.who));
                }}>
                  {todayCol >= 0 && <i className="pl-today" style={{ left: `${(todayCol / days.length) * 100}%`, width: `${100 / days.length}%` }} />}
                  {nowFrac != null && <i className="pl-now" style={{ left: `${nowFrac * 100}%` }} />}
                  {row.items.filter((it) => it.lane < maxLanes).map((it) => {
                    const s = it.s; const moving = drag && drag.id === s.id;
                    const canMove = !(s.ro && (scale === 'day' || !onMoveWorks));
                    const tail = followersOf(shown, s.id).length;
                    return (
                      <button key={s.id} type="button" data-ses={s.id} className={`pl-ses pl-ses--${s.state}${s.ro ? ' is-work' : ''}${canMove ? '' : ' is-ro'}${s.tone === 'late' ? ' is-late' : ''}${moving ? ' is-moving' : ''}${it.before ? ' cut-l' : ''}${it.after ? ' cut-r' : ''}`}
                        style={{ left: `${it.a}%`, width: `calc(${it.b - it.a}% - 4px)`, top: it.lane * 44 + 5 }}
                        onPointerDown={(e) => onDown(e, s)} onPointerMove={onMove} onPointerUp={(e) => onUp(e, s.id)} onPointerCancel={() => { dragRef.current = null; setDrag(null); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); if (s.ro) onOpenWork(s.work); else setEdit(s); }
                          if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && canMove) { e.preventDefault(); const dir = e.key === 'ArrowRight' ? 1 : -1; commit(s, { id: s.id, mode: e.shiftKey ? 'r' : 'move', minutes: scale === 'day' ? SNAP * dir : 0, days: scale === 'day' ? 0 : dir }, null); }
                        }}
                        title={s.ro ? `${s.title} · ${dm(s.date)}${s.dateEnd ? ` – ${dm(s.dateEnd)}` : ''}${s.tone === 'late' ? ' · срок прошёл' : ''}${s.note ? ` · ${s.note}` : ''}` : `${s.title} · ${s.start}–${s.end}${s.note ? ` · ${s.note}` : ''}`}
                        aria-label={`${s.ro ? 'Работа завода: ' : ''}${s.title}. Enter — открыть${canMove ? ', стрелки — сдвинуть, Shift и стрелки — изменить длину' : ''}`} data-testid={s.ro ? 'pl-work' : undefined}>
                        {canMove && <i className="pl-grip pl-grip--l" aria-hidden="true" />}
                        <i className="pl-ses-ico">{s.state === 'done' ? <Ico name="check" size={13} /> : <KindIco kind={s.kind} />}</i>
                        <span><b>{s.title}</b>{scale === 'day' && <em>{s.ro ? 'весь день' : `${s.start}–${s.end}`}</em>}</span>
                        {tail > 0 && it.b - it.a > (scale === 'day' ? 13 : 100 / days.length * 0.9) && <i className="pl-ses-more" title="идут следом">+{tail}</i>}
                        {canMove && <i className="pl-grip pl-grip--r" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <svg className="pl-links" aria-hidden="true">
            <defs><marker id={compact ? 'pl-arrow-c' : 'pl-arrow'} viewBox="0 0 8 8" refX="1" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" /></marker></defs>
            {links.map((l) => <path key={l.id} d={l.d} markerEnd={`url(#${compact ? 'pl-arrow-c' : 'pl-arrow'})`} />)}
          </svg>
        </div>
      </div>
      <div className="st-legend pl-legend"><span className="booked">{factory ? 'Идёт' : 'Назначено'}</span><span className="pencilled">{factory ? 'По плану' : 'Под вопросом'}</span><span className="done">Сделано</span><span className="follows">Идёт следом</span>{factory && <span className="late">Срок прошёл</span>}{!compact && <em>{factory ? 'Работы завода двигаются по дням — в шкалах «Неделя» и «Месяц». ' : ''}Двойной щелчок по пустому месту — новая сессия</em>}</div>
    </section>
  );

  if (compact) {
    return (
      <>
        {board}
        {edit && <SessionEditor doc={doc} session={edit} deals={deals} onSave={save} onDelete={remove} onClose={() => setEdit(null)} onOpenDeal={(d) => { setEdit(null); onOpenDeal(d); }} onNudge={nudge} />}
      </>
    );
  }

  return (
    <div className="st-view" data-testid="st-planner">
      <div className="st-title st-title--row">
        <div>
          <h1>Планер</h1>
          <p>{title} · тяните полосу, чтобы перенести, за край — чтобы изменить длину; те, кто идёт следом, сдвинутся вместе с ней</p>
        </div>
        <div className="st-toolbar-right">
          {factory && doc.people.length === 0 && (brigades || []).length > 0 && <button type="button" className="st-pill st-pill--soft" onClick={addBrigades} data-testid="pl-add-brigades">Бригады из каталога: {brigades.length}</button>}
          {drafts.length > 0 && <button type="button" className="st-pill st-pill--soft" onClick={addDrafts} data-testid="pl-from-deals">Добавить заявки недели: {drafts.length}</button>}
          {demoButton}
          <button type="button" className="st-pill st-pill--soft" onClick={exportWeek} data-testid="pl-export"><Ico name="down" /> Выгрузить неделю</button>
          <button type="button" className="st-pill" onClick={() => setEdit(blankSession(scale === 'day' ? date : today))} data-testid="pl-new"><b aria-hidden="true">+</b> Сессия</button>
        </div>
      </div>

      <div className="st-toolbar">
        <div className="pl-nav">
          {scaleSeg}
          <div className="pl-strip">
            <button type="button" className="st-round" onClick={() => setDate(stepDate(scale === 'day' ? 'week' : scale, date, -1))} aria-label="Назад"><Ico name="left" /></button>
            {strip.map((d, i) => (
              <button key={d} type="button" className={`pl-day${d === date ? ' is-on' : ''}${d === today ? ' is-today' : ''}`} onClick={() => setDate(d)} title={stripLoad[d].total ? `Сделано ${stripLoad[d].done} из ${stripLoad[d].total}` : 'На этот день ничего нет'}><span><em>{DOW[i]}{d === today ? ' · сегодня' : ''}</em><b>{dayNum(d)}</b></span><i className={`pl-day-load${stripLoad[d].total ? '' : ' is-empty'}`}>{stripLoad[d].total > 0 && <><i className="done" style={{ width: `${(stripLoad[d].done / stripLoad[d].total) * 100}%` }} /><i className="rest" style={{ width: `${((stripLoad[d].total - stripLoad[d].done) / stripLoad[d].total) * 100}%` }} /></>}</i></button>
            ))}
            {scale !== 'day' && <span className="pl-period">{title}</span>}
            <button type="button" className="st-round" onClick={() => setDate(stepDate(scale === 'day' ? 'week' : scale, date, 1))} aria-label="Вперёд"><Ico name="right" /></button>
            {date !== today && <button type="button" className="st-pill st-pill--soft" onClick={() => setDate(today)}>Сегодня</button>}
          </div>
        </div>
        <div className="st-toolbar-right">
          {groups.length > 1 && (
            <div className="st-chips" role="group" aria-label="Кого показывать">
              <button type="button" className={!group ? 'is-on' : ''} aria-pressed={!group} onClick={() => setGroup('')}>Все</button>
              {groups.map((g) => <button key={g} type="button" className={group === g ? 'is-on' : ''} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
            </div>
          )}
          <div className="st-seg" role="tablist" aria-label="Вид планера">
            <button type="button" role="tab" aria-selected={mode === 'timeline'} className={mode === 'timeline' ? 'is-on' : ''} onClick={() => setMode('timeline')}>Шкала</button>
            <button type="button" role="tab" aria-selected={mode === 'agenda'} className={mode === 'agenda' ? 'is-on' : ''} onClick={() => setMode('agenda')} data-testid="pl-agenda">Повестка</button>
          </div>
        </div>
      </div>

      <div className="pl-layout">
        <div className="pl-main">
          {view.people.length === 0 ? (
            <section className="st-card pl-empty">
              <h3>В команде пока никого</h3>
              <p className="st-note">Планер строится по людям и бригадам. Добавьте их — и можно расставлять сессии по часам.</p>
              <div className="st-form-actions">
                {(brigades || []).length > 0 && <button type="button" className="st-pill" onClick={addBrigades} data-testid="pl-add-brigades">Добавить бригады из каталога: {brigades.length}</button>}
                <button type="button" className="st-pill st-pill--soft" onClick={() => go('team')}>Добавить человека</button>
              </div>
            </section>
          ) : mode === 'agenda' ? (
            <section className="st-card pl-agenda" data-testid="pl-agenda-list">
              {list.length === 0 && <p className="st-empty">На эти дни ничего не назначено.</p>}
              {list.map((s, i) => (
                <React.Fragment key={`${s.day}${s.id}`}>
                  {scale !== 'day' && (i === 0 || list[i - 1].day !== s.day) && <span className="st-over">{dayNames[dowOf(s.day)]}, {dm(s.day)}</span>}
                  <button type="button" className={`pl-agenda-row is-${s.state}${s.tone === 'late' ? ' is-late' : ''}`} onClick={() => (s.ro ? onOpenWork(s.work) : setEdit(doc.sessions.find((x) => x.id === s.id) || s))}>
                    <time>{s.ro ? 'весь день' : `${s.start}–${s.end}`}</time>
                    <span><b>{s.title}</b><em>{[s.whoName, s.ro ? 'работа завода' : KINDS.find((k) => k.id === s.kind)?.label, s.note].filter(Boolean).join(' · ')}</em></span>
                    <i className="st-chip">{s.ro ? (s.tone === 'late' ? 'срок прошёл' : s.state === 'done' ? 'сделано' : s.state === 'pencilled' ? 'по плану' : 'идёт') : STATES.find((k) => k.id === s.state)?.label}</i>
                  </button>
                </React.Fragment>
              ))}
            </section>
          ) : board}
        </div>
        <aside className="pl-side">
          <section className="st-card" data-testid="pl-stats">
            <div className="st-card-head"><div><h3>{periodName} в цифрах</h3><p>{scale === 'day' ? dm(date) : title}</p></div></div>
            <div className="pl-num pl-num--big"><span>Занято часов</span><strong>{hoursStr(stats.hours)}</strong><em>{stats.capacity ? `из ${stats.capacity} ч (${stats.share}%)` : 'в команде пока никого'}</em></div>
            <div className="pl-nums">
              <div className="pl-num"><span>Сессий</span><strong>{stats.count}</strong></div>
              <div className="pl-num"><span>Выездов</span><strong>{stats.site}</strong></div>
              <div className="pl-num"><span>Проверок</span><strong>{stats.review}</strong></div>
              <div className="pl-num"><span>Под вопросом</span><strong>{stats.pencilled}</strong></div>
              {factory && <div className="pl-num pl-num--wide" data-testid="pl-factory-count"><span>Работ завода</span><strong>{factoryCount}</strong></div>}
            </div>
          </section>
          {free.length > 0 && (
            <section className="st-card" data-testid="pl-free">
              <div className="st-card-head"><div><h3>Кто ещё свободен</h3><p>свободные часы · {scale === 'day' ? dm(date) : title}</p></div></div>
              <ul className="pl-free">
                {free.map((p) => (
                  <li key={p.id}>
                    <i className="st-avatar">{p.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '—'}</i>
                    <span><b title={p.name}>{p.name}</b><em className={p.over ? 'late' : ''}>{p.over ? `перегруз ${hoursStr(p.over)}` : p.cap ? `свободно ${hoursStr(p.free)}` : 'выходной'}</em></span>
                    <span className={`st-progressbar${p.over ? ' late' : ''}`}><i style={{ width: `${p.over ? 100 : Math.round(p.share * 100)}%` }} /></span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {upNext && (
            <section className="st-card st-next pl-upnext" data-testid="pl-upnext">
              <span className="st-next-kind">Дальше по плану</span>
              <strong>{upNext.title}</strong>
              <span className="st-next-line">{upNext.start}–{upNext.end} · {doc.people.find((p) => p.id === upNext.who)?.name || 'не назначено'}</span>
              <button type="button" className="st-pill st-pill--light" onClick={() => setEdit(upNext)}>Открыть</button>
            </section>
          )}
        </aside>
      </div>

      {edit && <SessionEditor doc={doc} session={edit} deals={deals} onSave={save} onDelete={remove} onClose={() => setEdit(null)} onOpenDeal={(d) => { setEdit(null); onOpenDeal(d); }} onNudge={nudge} />}
    </div>
  );
}
