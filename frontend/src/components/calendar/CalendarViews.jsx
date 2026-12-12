import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addDays, mondayOf, windowDays, rangeLabel, dayLabel, timelineRows, agendaDays, normalize, canvasWeeks, canvasRange, MONTHS_NOM, MONTHS_SHORT } from './calendarViews';
import './CalendarViews.css';

/* Два общих вида календаря для всех кабинетов.
   «Таймлайн» — строки-объекты и полосы сроков на две недели.
   «Список» — события по дням, удобно на телефоне.
   Данные приходят уже в общем виде (см. calendarViews.js), поэтому один и тот же
   компонент стоит в CRM, в расписании и в календаре инженера. */

export const CALENDAR_VIEW_LABELS = { timeline: 'Таймлайн', list: 'Список', canvas: 'Полотно' };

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

const WD_HEAD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

// Цвет по состоянию (когда у событий есть statusTone)
const STATUS_LEGEND = [
  { tone: 's-new', label: 'Новые' }, { tone: 's-plan', label: 'Запланировано' }, { tone: 's-work', label: 'В работе' },
  { tone: 's-push', label: 'Дожим / пауза' }, { tone: 's-won', label: 'Успешно' }, { tone: 's-lost', label: 'Отказ' },
];
const readPalette = () => { try { return localStorage.getItem('cv_palette') === 'status' ? 'status' : 'type'; } catch { return 'type'; } };

/* «Полотно»: недели одной сплошной лентой, листается колесом. Многодневные работы тянутся
   полосой через дни, выходной день — узкая колонка. Месяц в шапке меняется при прокрутке. */
function CanvasView({ items, today, restDay, onOpen, onAddDay, legend, emptyHint, statusLegend, typeLabel = 'по типу' }) {
  const range = useMemo(() => canvasRange(items, today), [items, today]);
  const hasStatus = useMemo(() => (items || []).some((it) => it && it.statusTone), [items]);
  const [palette, setPaletteState] = useState(readPalette);
  const setPalette = (p) => { setPaletteState(p); try { localStorage.setItem('cv_palette', p); } catch { /* без памяти */ } };
  const byStatus = hasStatus && palette === 'status';
  const toneOf = (it) => (byStatus ? (it.statusTone || it.tone || 'stage') : (it.tone || 'stage'));
  const weeks = useMemo(() => canvasWeeks(items, range.from, range.weeks, today, restDay), [items, range, today, restDay]);
  const scrollRef = useRef(null);
  const [label, setLabel] = useState('');
  const restCol = (restDay + 6) % 7; // колонка выходного: пн = 0 … вс = 6
  const cols = WD_HEAD.map((_, i) => (i === restCol ? '0.42fr' : '1fr')).join(' ');

  const weekIndexOf = (iso) => weeks.findIndex((w) => w.monday === mondayOf(iso));
  const headH = () => (scrollRef.current?.querySelector('.cv-cn-head')?.offsetHeight || 0);
  const scrollToWeek = (idx, smooth) => {
    const box = scrollRef.current;
    const row = box && box.querySelector(`[data-week="${idx}"]`);
    if (row) box.scrollTo({ top: row.offsetTop - headH(), behavior: smooth ? 'smooth' : 'auto' });
  };
  const topWeek = () => {
    const box = scrollRef.current;
    if (!box) return 0;
    const top = box.scrollTop + headH() + 8;
    const rows = box.querySelectorAll('[data-week]');
    for (let i = 0; i < rows.length; i += 1) { if (rows[i].offsetTop + rows[i].offsetHeight > top) return i; }
    return 0;
  };
  // Неделя, которая сейчас наверху. Данные CRM подгружаются и обновляются по ходу работы,
  // от этого лента может начаться раньше — тогда возвращаемся к той же неделе, а не к началу ленты.
  const anchor = useRef(addDays(mondayOf(today), -7));
  const updateLabel = () => {
    const w = weeks[topWeek()];
    if (!w) return;
    anchor.current = w.monday;
    const thu = w.days[3];
    setLabel(`${MONTHS_NOM[thu.month]} ${thu.iso.slice(0, 4)}`);
  };
  useLayoutEffect(() => {
    const idx = weekIndexOf(anchor.current);
    scrollToWeek(idx >= 0 ? idx : Math.max(0, weekIndexOf(today) - 1), false);
    updateLabel();
  }, [weeks]); // eslint-disable-line react-hooks/exhaustive-deps

  // На весь экран: календарь поверх страницы, выход — кнопкой или Esc
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      // Esc в открытой поверх календаря карточке закрывает карточку, а не полный экран
      const el = document.activeElement;
      if (el && el !== document.body && !el.closest('.cv-cn')) return;
      setFull(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [full]);
  // при входе и выходе высота ленты меняется — остаёмся на той же неделе
  useLayoutEffect(() => {
    const idx = weekIndexOf(anchor.current);
    if (idx >= 0) scrollToWeek(idx, false);
  }, [full]); // eslint-disable-line react-hooks/exhaustive-deps

  const jumpMonth = (dir) => {
    const cur = topWeek();
    const thu = weeks[cur] && weeks[cur].days[3];
    if (!thu) return;
    const target = new Date(Date.UTC(Number(thu.iso.slice(0, 4)), thu.month + dir, 1));
    const ym = `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}`;
    // первая неделя, четверг которой уже в нужном месяце (по нему же подписан месяц в шапке)
    const idx = weeks.findIndex((w) => w.days[3].iso.slice(0, 7) === ym);
    if (idx >= 0) scrollToWeek(idx, true);
  };

  const count = useMemo(() => normalize(items).length, [items]);

  const view = (
    <div className={`cv cv-cn${full ? ' is-full' : ''}`} role={full ? 'dialog' : undefined} aria-modal={full ? 'true' : undefined} aria-label={full ? 'Календарь на весь экран' : undefined}>
      <div className="cv-bar">
        <Nav label={label} onPrev={() => jumpMonth(-1)} onNext={() => jumpMonth(1)} onToday={() => scrollToWeek(Math.max(0, weekIndexOf(today) - 1), true)} showToday />
        <span className="cv-cn-right">
          <span className="cv-count">{count ? `событий: ${count}` : (emptyHint || 'Событий пока нет')}</span>
          <button type="button" className="cv-cn-full" aria-pressed={full} onClick={() => setFull((v) => !v)} title={full ? 'Свернуть (Esc)' : 'Открыть календарь на весь экран'}>
            {full ? '✕ Свернуть' : '⛶ На весь экран'}
          </button>
        </span>
      </div>
      <div className="cv-cn-scroll" ref={scrollRef} onScroll={updateLabel}>
        <div className="cv-cn-inner" style={{ '--cols': cols }}>
          <div className="cv-cn-head">
            {WD_HEAD.map((d, i) => <span key={d} className={i === restCol ? 'rest' : ''}>{d}</span>)}
          </div>
          {weeks.map((w, wi) => (
            <div className="cv-cn-week" key={w.monday} data-week={wi} style={{ '--lanes': Math.max(1, w.lanes) }}>
              <div className="cv-cn-cells">
                {w.days.map((d) => (
                  <div key={d.iso} className={`cv-cn-cell${d.rest ? ' rest' : ''}${d.today ? ' today' : ''}${d.month % 2 ? ' odd' : ''}${d.first ? ' first' : ''}`}>
                    <span className="cv-cn-num">{d.first ? `${d.day} ${MONTHS_SHORT[d.month]}` : d.day}</span>
                    {onAddDay && !d.rest && (
                      <button type="button" className="cv-cn-add" aria-label={`Добавить на ${d.day} ${MONTHS_SHORT[d.month]}`} title="Добавить на этот день" onClick={() => onAddDay(d.iso)}>+</button>
                    )}
                  </div>
                ))}
              </div>
              <div className="cv-cn-bars">
                {w.bars.map((b) => (
                  <button type="button" key={b.item.id}
                    className={`cv-cn-bar t-${toneOf(b.item)}${b.item.vip ? ' is-vip' : ''}${b.cutL ? ' cut-l' : ''}${b.cutR ? ' cut-r' : ''}${b.item.done ? ' done' : ''}`}
                    style={{ gridColumn: `${b.col + 1} / span ${b.span}`, gridRow: b.lane + 1, ...(b.item.color && !byStatus ? { background: b.item.color } : null) }}
                    onClick={() => onOpen && onOpen(b.item)}
                    title={[b.item.title, b.item.group !== 'Без объекта' ? b.item.group : '', b.item.sub, b.item.end > b.item.start ? `${b.item.start.slice(8)}.${b.item.start.slice(5, 7)}–${b.item.end.slice(8)}.${b.item.end.slice(5, 7)}` : ''].filter(Boolean).join('\n')}>
                    {b.item.vip && <i className="cv-cn-vip" aria-hidden="true">🏭</i>}
                    {b.item.time && b.span === 1 && !b.item.vip && <em>{b.item.time}</em>}
                    <span>{b.item.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="cv-cn-foot">
        {hasStatus && (
          <div className="cv-seg" role="group" aria-label="Цвет полос">
            <span>Цвет:</span>
            <button type="button" aria-pressed={!byStatus} className={!byStatus ? 'on' : ''} onClick={() => setPalette('type')}>{typeLabel}</button>
            <button type="button" aria-pressed={byStatus} className={byStatus ? 'on' : ''} onClick={() => setPalette('status')}>по статусу</button>
          </div>
        )}
        <Legend legend={byStatus ? (statusLegend || [...STATUS_LEGEND, ...(legend || []).filter((l) => l.vip).map((l) => ({ ...l, tone: 's-plan' }))]) : legend} />
      </div>
    </div>
  );
  // на весь экран — поверх всей страницы, вне шапок и рамок кабинета
  return full && typeof document !== 'undefined' ? createPortal(view, document.body) : view;
}

function Legend({ legend }) {
  if (!legend || !legend.length) return null;
  return <div className="cv-legend">{legend.map((l) => <span key={l.label}><i className={`cv-dot t-${l.tone || 'stage'}${l.vip ? ' is-vip' : ''}`} style={l.color ? { background: l.color } : undefined} />{l.vip ? `🏭 ${l.label}` : l.label}</span>)}</div>;
}

export default function CalendarViews(props) {
  if (props.mode === 'canvas') {
    const { items, today, restDay = 0, onOpen, onAddDay, legend, emptyHint, statusLegend, typeLabel } = props;
    return <CanvasView items={items} today={today} restDay={restDay} onOpen={onOpen} onAddDay={onAddDay} legend={legend} emptyHint={emptyHint} statusLegend={statusLegend} typeLabel={typeLabel} />;
  }
  return <ListOrTimeline {...props} />;
}

function ListOrTimeline({ mode, items, today, restDay = 0, onOpen, groupTitle = 'Объект', legend, emptyHint }) {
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
                    className={`cv-tl-bar t-${b.item.tone || 'stage'}${b.item.vip ? ' is-vip' : ''}${b.cutL ? ' cut-l' : ''}${b.cutR ? ' cut-r' : ''}${b.item.done ? ' done' : ''}${b.short ? ' short' : ''}`}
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
