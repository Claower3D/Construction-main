import React, { useMemo, useState } from 'react';
import { addDays, mondayOf, windowDays, rangeLabel, dayLabel, timelineRows, agendaDays, normalize } from './calendarViews';
import './CalendarViews.css';

/* Два общих вида календаря для всех кабинетов.
   «Таймлайн» — строки-объекты и полосы сроков на две недели.
   «Список» — события по дням, удобно на телефоне.
   Данные приходят уже в общем виде (см. calendarViews.js), поэтому один и тот же
   компонент стоит в CRM, в расписании и в календаре инженера. */

export const CALENDAR_VIEW_LABELS = { timeline: 'Таймлайн', list: 'Список' };

const TL_DAYS = 15;
const LIST_DAYS = 14;

function Nav({ label, onPrev, onNext, onToday, showToday }) {
  return (
    <div className="cv-nav">
      <button type="button" aria-label="Раньше" onClick={onPrev}>‹</button>
      <b aria-live="polite">{label}</b>
      <button type="button" aria-label="Позже" onClick={onNext}>›</button>
      {showToday && <button type="button" className="now" onClick={onToday}>Сегодня</button>}
    </div>
  );
}

function Legend({ legend }) {
  if (!legend || !legend.length) return null;
  return <div className="cv-legend">{legend.map((l) => <span key={l.tone}><i className={`cv-dot t-${l.tone}`} />{l.label}</span>)}</div>;
}

export default function CalendarViews({ mode, items, today, restDay = 0, onOpen, groupTitle = 'Объект', legend, emptyHint }) {
  const tlStart = mondayOf(addDays(today, -7));
  const all = useMemo(() => normalize(items), [items]);
  // Открываемся там, где есть события: если рядом с сегодняшним днём пусто, показываем
  // ближайшее будущее событие, а если и его нет — последнее прошедшее. «Сегодня» вернёт назад.
  const nearest = (from, count) => {
    const to = addDays(from, count - 1);
    if (!all.length || all.some((it) => it.end >= from && it.start <= to)) return '';
    const next = all.filter((it) => it.start > to).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
    const prev = all.filter((it) => it.end < from).sort((a, b) => (a.end > b.end ? -1 : 1))[0];
    return (next || prev).start;
  };
  const [tlFrom, setTlFrom] = useState(() => { const n = nearest(tlStart, TL_DAYS); return n ? mondayOf(n) : tlStart; });
  const [listFrom, setListFrom] = useState(() => nearest(today, LIST_DAYS) || today);

  if (mode === 'list') {
    const days = agendaDays(all, listFrom, LIST_DAYS);
    return (
      <div className="cv cv-list">
        <div className="cv-bar">
          <Nav label={rangeLabel(listFrom, addDays(listFrom, LIST_DAYS - 1))} onPrev={() => setListFrom(addDays(listFrom, -LIST_DAYS))} onNext={() => setListFrom(addDays(listFrom, LIST_DAYS))} onToday={() => setListFrom(today)} showToday={listFrom !== today} />
          <span className="cv-count">событий: {days.reduce((n, d) => n + d.list.length, 0)}</span>
        </div>
        {days.length === 0 ? (
          <div className="cv-empty">{emptyHint || 'На эти две недели событий нет. Листайте стрелками.'}</div>
        ) : days.map((d) => (
          <section key={d.iso} className={`cv-day${d.iso === today ? ' today' : ''}`}>
            <h4>{d.iso === today ? `Сегодня · ${dayLabel(d.iso)}` : dayLabel(d.iso).replace(/^./, (c) => c.toUpperCase())}<span>{d.list.length}</span></h4>
            <ul>
              {d.list.map(({ item, carried }) => (
                <li key={item.id}>
                  <button type="button" className={item.done ? 'done' : ''} onClick={() => onOpen && onOpen(item)}>
                    <span className="cv-time">{item.time || (carried ? 'идёт' : '—')}</span>
                    <i className={`cv-rail t-${item.tone || 'stage'}`} style={item.color ? { background: item.color } : undefined} aria-hidden="true" />
                    <span className="cv-body">
                      <b>{item.title}</b>
                      <small>{[item.group !== 'Без объекта' ? item.group : '', item.sub, item.end > item.start ? `до ${Number(item.end.slice(8))}.${item.end.slice(5, 7)}` : ''].filter(Boolean).join(' · ')}</small>
                    </span>
                    {item.badge && <em>{item.badge}</em>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Legend legend={legend} />
      </div>
    );
  }

  const days = windowDays(tlFrom, TL_DAYS, today, restDay);
  const rows = timelineRows(all, tlFrom, TL_DAYS);
  return (
    <div className="cv cv-tl">
      <div className="cv-bar">
        <Nav label={rangeLabel(tlFrom, addDays(tlFrom, TL_DAYS - 1))} onPrev={() => setTlFrom(addDays(tlFrom, -7))} onNext={() => setTlFrom(addDays(tlFrom, 7))} onToday={() => setTlFrom(tlStart)} showToday={tlFrom !== tlStart} />
        <span className="cv-count">{rows.length ? `объектов: ${rows.length}` : ''}</span>
      </div>
      <div className="cv-tl-scroll">
        <div className="cv-tl-grid" style={{ '--n': TL_DAYS }}>
          <div className="cv-tl-row head">
            <span className="cv-tl-name">{groupTitle}</span>
            <div className="cv-tl-days">
              {days.map((d) => <span key={d.iso} className={`${d.today ? 'today' : ''}${d.rest ? ' rest' : ''}`}><b>{d.day}</b><small>{d.wd}</small></span>)}
            </div>
          </div>
          {rows.length === 0 ? (
            <div className="cv-empty">{emptyHint || 'На эти две недели событий нет. Листайте стрелками.'}</div>
          ) : rows.map((r) => (
            <div className="cv-tl-row" key={r.name}>
              <span className="cv-tl-name" title={r.name}><b>{r.name}</b><small>событий: {r.bars.length}</small></span>
              <div className="cv-tl-lanes" style={{ '--lanes': r.lanes }}>
                <div className="cv-tl-cols" aria-hidden="true">{days.map((d) => <i key={d.iso} className={`${d.today ? 'today' : ''}${d.rest ? ' rest' : ''}`} />)}</div>
                {r.bars.map((b) => (
                  <button type="button" key={b.item.id}
                    className={`cv-tl-bar t-${b.item.tone || 'stage'}${b.cutL ? ' cut-l' : ''}${b.cutR ? ' cut-r' : ''}${b.item.done ? ' done' : ''}${b.short ? ' short' : ''}`}
                    style={{ gridColumn: `${b.col + 1} / span ${b.span}`, gridRow: b.lane + 1, ...(b.item.color ? { background: b.item.color } : null) }}
                    onClick={() => onOpen && onOpen(b.item)}
                    title={`${b.item.title}${b.item.sub ? ` · ${b.item.sub}` : ''}`}>
                    <span>{b.item.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <Legend legend={legend} />
    </div>
  );
}
