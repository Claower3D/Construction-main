// Главный экран кабинета аналитика, когда в модуле «Строительство» есть завод:
// плитки недели, работы по исполнителям, «Дальше», готовность, разделы, загрузка и файлы.
// Завод здесь только показывается — график ведут администратор и менеджер в своём модуле.
import React, { useMemo, useState } from 'react';
import { Ico, Tile, Dots, short, dayMonth, DOW, DOW_FULL, MONTHS_FULL, dowOf } from './StudioViews';
import { fileUrl } from '../../services/vipApi';
import { addDays, weekDays, daysBetween, moneyOf, boardCards } from '../../analyst/studio';
import { plannerRows } from '../../analyst/planner';
import {
  withFactory, shortName, factoryTiles, nextWork, factoryProgress, factorySections, weekLoad, recentFiles, fileSize, fileView, projectClock, performers, performerId, workSpan,
} from '../../analyst/factory';

const initials = (name) => String(name || '').replace(/^(ТОО|ИП|АО)\s+/i, '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '—';
const days = (n) => `${n} дн.`;
const range = (a, b) => (a === b || !b ? dayMonth(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8, 10))}–${dayMonth(b)}` : `${dayMonth(a)} – ${dayMonth(b)}`);
const ago = (iso, today) => { if (!iso) return ''; const n = daysBetween(iso, today); return n <= 0 ? 'сегодня' : n === 1 ? 'вчера' : n < 7 ? `${n} дн. назад` : dayMonth(iso); };
const TONE_LABEL = { done: 'Сделана', now: 'Идёт', late: 'Срок прошёл', plan: 'По плану', hold: 'Приостановлена' };
const TONE_BAR = { done: 'done', now: 'now', late: 'late', plan: 'plan', hold: 'plan' };
const FILE_ICON = { doc: 'file', photo: 'image', video: 'video' };
const HOME_LANES = 3;

function Avatar({ name, color }) {
  return <i className="st-avatar fh-av" style={color ? { '--fh-dot': color } : undefined} data-dot={color ? '1' : undefined}>{initials(name)}</i>;
}

/* ── Неделя по исполнителям ── */
function WeekTimeline({ doc, factory, today, onOpenWork, onOpenSession, go }) {
  const [shift, setShift] = useState(0);
  const [mine, setMine] = useState(false);
  const anchor = addDays(today, shift * 7);
  const view = useMemo(() => withFactory(doc, factory, today), [doc, factory, today]);
  const { days: week, rows } = useMemo(() => plannerRows(view, 'week', anchor), [view, anchor]);
  // «Наши» — свои бригады и своя компания (первая в списке проекта); остальные компании — подрядчики
  const partners = useMemo(() => new Set(performers(factory).filter((p) => p.kind === 'company' && p.id !== `fc:${factory.companies[0]?.id || 'own'}`).map((p) => p.id)), [factory]);
  const shown = rows.filter((r) => r.who && (!mine || !partners.has(r.who)) && (r.person.ro || r.items.length > 0));
  const todayCol = week.indexOf(today);
  const title = `${Number(week[0].slice(8, 10))}${week[0].slice(5, 7) === week[6].slice(5, 7) ? '' : ` ${dayMonth(week[0]).split(' ')[1]}`}–${dayMonth(week[6])}`;
  return (
    <section className="st-card st-week" data-testid="fh-week">
      <div className="st-card-head">
        <div><h3>Неделя на заводе</h3><p>{title}{shift === 0 ? ` · сегодня ${DOW_FULL[dowOf(today)]}` : ''} · нажмите на работу, чтобы открыть</p></div>
        <div className="st-toolbar-right">
          <div className="st-seg" role="group" aria-label="Кого показывать">
            <button type="button" className={!mine ? 'is-on' : ''} aria-pressed={!mine} onClick={() => setMine(false)}>Все</button>
            <button type="button" className={mine ? 'is-on' : ''} aria-pressed={mine} onClick={() => setMine(true)} data-testid="fh-mine">Наши</button>
          </div>
          <div className="st-seg">
            <button type="button" onClick={() => setShift((s) => s - 1)} aria-label="Предыдущая неделя"><Ico name="left" /></button>
            <button type="button" className={shift === 0 ? 'is-on' : ''} onClick={() => setShift(0)}>Эта неделя</button>
            <button type="button" onClick={() => setShift((s) => s + 1)} aria-label="Следующая неделя"><Ico name="right" /></button>
          </div>
          <button type="button" className="st-round fh-go" onClick={() => go('planner')} aria-label="Открыть планер" title="Открыть планер" data-testid="fh-to-planner"><Ico name="arrow" /></button>
        </div>
      </div>
      <div className="st-week-scroll">
        <div className="st-week-grid st-week-days">
          <span className="st-week-who">Кто</span>
          {week.map((d, i) => <span key={d} className={i === todayCol ? 'is-today' : ''}><em>{DOW[i]}</em> {Number(d.slice(8, 10))}</span>)}
        </div>
        {shown.length === 0 && <p className="st-empty">На этой неделе работ нет.</p>}
        {shown.map((row) => {
          const lanes = Math.min(HOME_LANES, row.lanes);
          const hidden = row.items.filter((it) => it.lane >= HOME_LANES).length;
          return (
            <div className="st-week-grid st-week-row" key={row.who} style={{ gridTemplateRows: `repeat(${lanes}, 34px)` }} data-who={row.who}>
              <span className="st-week-who" style={{ gridRow: `1 / span ${lanes}` }} title={row.person.name}>
                <Avatar name={row.person.name} color={row.person.color} />
                <span className="fh-who"><b>{row.person.name}</b>{hidden > 0 && <button type="button" onClick={() => go('planner')} title="Все работы — в планере">ещё {hidden}</button>}</span>
              </span>
              {week.map((d, i) => <i key={d} className={`st-week-cell${i === todayCol ? ' is-today' : ''}`} style={{ gridColumn: i + 2, gridRow: `1 / span ${lanes}` }} />)}
              {row.items.filter((it) => it.lane < HOME_LANES).map((it) => {
                const s = it.s;
                const from = Math.round((it.a / 100) * week.length); const to = Math.max(from, Math.round((it.b / 100) * week.length) - 1);
                const tone = s.ro ? TONE_BAR[s.tone] : s.state === 'done' ? 'done' : s.state === 'pencilled' ? 'plan' : 'now';
                return (
                  <button key={s.id} type="button" className={`st-bar st-bar--${tone}${it.before ? ' cut-l' : ''}${it.after ? ' cut-r' : ''}`} style={{ gridColumn: `${from + 2} / ${to + 3}`, gridRow: it.lane + 1 }}
                    onClick={() => (s.ro ? onOpenWork(s.work) : onOpenSession(s))} title={s.ro ? `${s.title} · ${range(s.work.start, s.work.end)} · ${TONE_LABEL[s.tone]}` : `${s.title} · ${s.start}–${s.end}`} data-testid="fh-bar">
                    {tone === 'done' && <Ico name="check" size={13} />}<span>{s.title}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="st-legend"><span className="now">Идёт</span><span className="plan">По плану</span><span className="done">Сделано</span><span className="late">Срок прошёл</span></div>
    </section>
  );
}

/* ── «Дальше» ── */
function NextWorkCard({ factory, today, waiting, onOpenWork, go }) {
  const next = useMemo(() => nextWork(factory, today, 5), [factory, today]);
  const m = next.main;
  const kind = !m ? '' : !next.isRunning ? `Начнётся ${dayMonth(m.work.start)}` : m.left < 0 ? `Идёт · срок прошёл ${days(-m.left)} назад` : m.left === 0 ? 'Идёт · сдать сегодня' : `Идёт сейчас · осталось ${days(m.left)}`;
  return (
    <section className="st-card st-next" data-testid="fh-next">
      <div className="st-card-head"><div><h3>Дальше</h3><p>{shortName(factory)} · идёт работ: {next.running}{next.late ? `, срок прошёл у ${next.late}` : ''}</p></div><i className="fh-live" aria-hidden="true" /></div>
      {m ? (
        <div className="st-next-main">
          <span className="st-next-kind">{kind}</span>
          <strong>{m.work.title}</strong>
          <span className="st-next-line">{[range(m.work.start, m.work.end), m.work.place].filter(Boolean).join(' · ')}</span>
          <div className="st-next-actions">
            {m.performer && <span className="fh-next-who"><Avatar name={m.performer.name} color={m.performer.color} />{m.performer.name}</span>}
            <button type="button" className="st-pill st-pill--soft fh-ghost" onClick={() => go('planner')}>В планер</button>
            <button type="button" className="st-pill st-pill--light" onClick={() => onOpenWork(m.work)} data-testid="fh-next-open">Открыть</button>
          </div>
        </div>
      ) : <p className="st-empty">Открытых работ на заводе нет.</p>}
      {next.rest.length > 0 && (
        <div className="st-next-rest">
          <span className="st-over">После этого</span>
          {next.rest.map(({ work, performer }) => (
            <button type="button" key={work.id} onClick={() => onOpenWork(work)}>
              <time>{dayMonth(work.start)}</time>
              <span><b>{work.title}</b><em>{[performer?.name, work.place].filter(Boolean).join(' · ')}</em></span>
              <Ico name="right" />
            </button>
          ))}
        </div>
      )}
      <button type="button" className="st-link" onClick={() => go('board')} data-testid="fh-to-board">{waiting > 0 ? `Заявки ждут вашего закрытия: ${waiting}` : 'Доска заявок'}</button>
    </section>
  );
}

/* ── Готовность: общая, по компаниям и план с фактом по неделям ── */
function line(values, max, w, h) {
  const pts = values.map((v, i) => (v == null ? null : { x: values.length > 1 ? (i / (values.length - 1)) * w : w / 2, y: 4 + (h - 8) * (1 - v / max) })).filter(Boolean);
  if (pts.length < 2) return '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) { const mx = ((pts[i - 1].x + pts[i].x) / 2).toFixed(1); d += ` C${mx},${pts[i - 1].y.toFixed(1)} ${mx},${pts[i].y.toFixed(1)} ${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)}`; }
  return d;
}
function ProgressCard({ factory, today }) {
  const p = useMemo(() => factoryProgress(factory, today), [factory, today]);
  const [whole, frac] = p.share.toFixed(1).split('.');
  const W = 320; const H = 84; const max = Math.max(1, p.total);
  const n = p.chart.labels.length;
  const nowX = p.chart.now >= 0 && n > 1 ? (p.chart.now / (n - 1)) * W : null;
  const planNow = p.chart.now >= 0 ? p.chart.plan[p.chart.now] : null; const factNow = p.chart.now >= 0 ? p.chart.fact[p.chart.now] : null;
  const gap = planNow != null && factNow != null ? planNow - factNow : 0;
  return (
    <section className="st-card fh-progress" data-testid="fh-progress">
      <div className="st-card-head"><div><h3>Готовность завода</h3><p>сделано {p.done} из {p.total} работ</p></div></div>
      <div className="fh-big" aria-label={`Готовность ${p.share.toString().replace('.', ',')}%`}>{whole}<span>,{frac}</span><em>%</em></div>
      <ul className="fh-shares">
        {p.byCompany.map((c) => (
          <li key={c.id}>
            <span><i style={{ background: c.color || 'var(--st-ink-3)' }} /><b>{c.name}</b></span><span className="fh-num">{String(c.share).replace('.', ',')}%</span>
            <span className="st-progressbar" title={`${c.done} из ${c.total} работ`}><i style={{ width: `${c.share}%` }} /></span>
          </li>
        ))}
      </ul>
      {n > 1 && (
        <figure className="fh-chart">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`По плану к этой неделе закрыто ${planNow ?? '—'} работ, по факту ${factNow ?? '—'}`}>
            {nowX != null && <line x1={nowX} x2={nowX} y1="0" y2={H} className="now" />}
            <path d={line(p.chart.plan, max, W, H)} className="plan" /><path d={line(p.chart.fact, max, W, H)} className="fact" />
          </svg>
          <figcaption><span className="plan">План</span><span className="fact">Факт</span><em>{gap > 0 ? `отставание: ${gap} работ` : gap < 0 ? `опережение: ${-gap} работ` : 'идём по плану'}</em></figcaption>
        </figure>
      )}
    </section>
  );
}

/* ── Разделы работ ── */
function SectionsCard({ factory, today, go }) {
  const all = useMemo(() => factorySections(factory, today), [factory, today]);
  const open = all.filter((s) => !s.closed);
  return (
    <section className="st-card" data-testid="fh-sections">
      <div className="st-card-head"><div><h3>Разделы работ</h3><p>{all.length} всего · в работе {open.length}</p></div><button type="button" className="st-pill st-pill--soft" onClick={() => go('objects')}>Все разделы</button></div>
      {all.length === 0 ? <p className="st-empty">Работ в графике завода пока нет.</p> : (
        <ul className="st-rows fh-sections">
          {all.slice(0, 6).map((s) => (
            <li key={s.name}>
              <button type="button" className="st-rows-name" onClick={() => go('objects')} title={s.name}><b>{s.name}</b><em>{[s.companies.join(', '), s.closed ? 'сдан' : s.running ? `идёт работ: ${s.running}` : 'ещё не начат'].filter(Boolean).join(' · ')}</em></button>
              <Dots done={Math.round((s.share / 100) * 6) - 1} total={6} />
              <span className="st-rows-num">{s.share}%</span>
              <span className={`st-rows-due${s.late ? ' late' : ''}`}>{s.closed ? 'сдан' : s.late ? `просрочено: ${s.late}` : `до ${dayMonth(s.due)}`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ── Последний файл ── */
function LatestFileCard({ factory, today }) {
  const [broken, setBroken] = useState(false);
  const file = factory.files[0] ? fileView(factory.files[0]) : null;
  if (!file) {
    return (
      <section className="st-card fh-file" data-testid="fh-file">
        <div className="st-card-head"><div><h3>Последний файл</h3><p>фото, видео и документы завода</p></div></div>
        <div className="fh-preview fh-preview--empty"><Ico name="upload" size={28} /></div>
        <p className="st-note">Файлов по заводу пока нет. Фото работ и документы добавляют в модуле «Строительство зданий и сооружений» — здесь они появятся сами.</p>
      </section>
    );
  }
  const href = file.url ? fileUrl(file.url) : '';
  return (
    <section className="st-card fh-file" data-testid="fh-file">
      <div className="st-card-head"><div><h3>Последний файл</h3><p>{file.context || 'завод'}</p></div>{file.ext && <span className="st-chip fh-ext">{file.ext.toUpperCase()}</span>}</div>
      <a className="fh-preview" href={href || undefined} target="_blank" rel="noreferrer" aria-label={`Открыть файл ${file.name}`}>
        {file.isImage && href && !broken ? <img src={href} alt={file.label} onError={() => setBroken(true)} /> : <span className="fh-sheet" aria-hidden="true"><Ico name={FILE_ICON[file.type]} size={34} /><i /><i /><i /></span>}
      </a>
      <div className="fh-file-name"><b title={file.name}>{file.name}</b><em>{[fileSize(file.size), dayMonth(file.when)].filter(Boolean).join(' · ')}</em></div>
      <div className="fh-file-by"><Avatar name={file.addedBy || 'Без имени'} /><span><b>{file.addedBy || 'Кто добавил — не записано'}</b><em>добавлено {ago(file.when, today)}</em></span></div>
    </section>
  );
}

/* ── Кто свободен на этой неделе ── */
function LoadCard({ factory, today, go }) {
  const load = useMemo(() => [...weekLoad(factory, today)].sort((a, b) => a.busy - b.busy || a.name.localeCompare(b.name, 'ru')), [factory, today]);
  const week = weekDays(today);
  return (
    <section className="st-card" data-testid="fh-load">
      <div className="st-card-head"><div><h3>Кто свободен на этой неделе</h3><p>занятые рабочие дни бригад и подрядчиков · {Number(week[0].slice(8, 10))}–{dayMonth(week[6])}</p></div><button type="button" className="st-pill st-pill--soft" onClick={() => go('team')}>Команда</button></div>
      {load.length === 0 ? <p className="st-empty">Исполнителей в графике завода пока нет.</p> : (
        <ul className="fh-load">
          {load.map((p) => (
            <li key={p.id}>
              <span className="fh-load-who"><Avatar name={p.name} color={p.color} /><b title={p.name}>{p.name}</b></span>
              <span className={`st-progressbar fh-load-bar${p.busy >= p.capacity ? ' is-full' : ''}`}><i style={{ width: `${p.capacity ? Math.round((p.busy / p.capacity) * 100) : 0}%` }} /></span>
              <span className="fh-num"><b>{p.busy}</b> / {days(p.capacity)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ── Последние файлы ── */
function FilesCard({ factory, today }) {
  const list = recentFiles(factory, 5);
  return (
    <section className="st-card" data-testid="fh-files">
      <div className="st-card-head"><div><h3>Последние файлы</h3><p>{factory.filesAll ? `по всему заводу · всего ${factory.filesAll}` : 'по всему заводу'}</p></div></div>
      {list.length === 0 ? <p className="st-empty">Файлов пока нет.</p> : (
        <ul className="fh-files">
          {list.map((x, i) => {
            const href = x.url ? fileUrl(x.url) : '';
            return (
              <li key={`${x.url}${i}`}>
                <a href={href || undefined} target="_blank" rel="noreferrer">
                  <i className="fh-files-ico"><Ico name={FILE_ICON[x.type]} size={18} /></i>
                  <span><b title={x.name}>{x.name}</b><em>{[x.context, ago(x.when, today)].filter(Boolean).join(' · ')}</em></span>
                  <span className="fh-num">{fileSize(x.size)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ── Главный экран ── */
export function FactoryOverview({ factory, data, events, doc, today, onOpenWork, onOpenSession, onNewSession, go }) {
  const t = useMemo(() => factoryTiles(factory, today), [factory, today]);
  const clock = projectClock(factory, today);
  const st = data.closeouts.stages;
  const board = useMemo(() => boardCards(events), [events]);
  const open = [...board.work, ...board.report, ...board.analyst];
  const openSum = open.reduce((s, e) => s + moneyOf(e), 0);
  const date = `${DOW_FULL[dowOf(today)]}, ${Number(today.slice(8, 10))} ${MONTHS_FULL[Number(today.slice(5, 7)) - 1]}`;
  return (
    <div className="st-view" data-testid="st-home">
      <div className="st-title st-title--row">
        <div>
          <h1>Обзор</h1>
          <p>{date.charAt(0).toUpperCase() + date.slice(1)} · {factory.name}: идёт работ {t.works.running}
            {t.works.check > 0 && <> · <button type="button" className="fh-inline" onClick={() => go('tasks')} data-testid="fh-check"><b>ждут уточнения: {t.works.check}</b></button></>}
            {st.analyst > 0 && <> · <button type="button" className="fh-inline" onClick={() => go('board')}><b>заявки ждут закрытия: {st.analyst}</b></button></>}
          </p>
        </div>
        <div className="st-toolbar-right">
          {clock && <span className="fh-clock" title={`Старт ${dayMonth(factory.startDate)}${factory.endDate ? `, сдача ${dayMonth(factory.endDate)}` : ''}`}><Ico name="flag" /><span><b>День {clock.day}</b><em>{clock.left == null ? 'срок сдачи не задан' : clock.left >= 0 ? `до сдачи ${days(clock.left)}` : `срок сдачи прошёл ${days(-clock.left)} назад`}</em></span></span>}
          <button type="button" className="st-pill" onClick={onNewSession} data-testid="fh-new-session"><b aria-hidden="true">+</b> Сессия</button>
        </div>
      </div>

      <div className="st-tiles">
        <Tile dark icon="clock" label="Занято на этой неделе" value={<>{t.week.busy}<small> / {days(t.week.capacity)}</small></>} sub={`${t.week.share}% рабочих дней исполнителей`} spark={t.week.spark} onClick={() => go('planner')} />
        <Tile icon="tasks" label="Открытые работы" value={t.works.open} chips={[`уточнить: ${t.works.check}`, `срок прошёл: ${t.works.late}`]} onClick={() => go('tasks')} />
        <Tile icon="upload" label="Файлы за неделю" value={t.files.week} sub={t.files.week ? `${fileSize(t.files.bytes) || 'размер не записан'} загружено` : `всего по заводу: ${t.files.all}`} />
        {t.money.known
          ? <Tile icon="wallet" label="Оплачено по работам" value={short(t.money.paid)} sub={`осталось ${short(t.money.left)} из ${short(t.money.total)}`} />
          : <Tile icon="wallet" label="Заявки в работе" value={open.length} sub={openSum > 0 ? `на ${short(openSum)}` : 'суммы не указаны'} onClick={() => go('board')} />}
      </div>

      <div className="st-split">
        <WeekTimeline doc={doc} factory={factory} today={today} onOpenWork={onOpenWork} onOpenSession={onOpenSession} go={go} />
        <NextWorkCard factory={factory} today={today} waiting={st.analyst} onOpenWork={onOpenWork} go={go} />
      </div>

      <div className="fh-three">
        <ProgressCard factory={factory} today={today} />
        <SectionsCard factory={factory} today={today} go={go} />
        <LatestFileCard factory={factory} today={today} />
      </div>

      <div className="fh-two">
        <LoadCard factory={factory} today={today} go={go} />
        <FilesCard factory={factory} today={today} />
      </div>
    </div>
  );
}

/* ── Карточка работы завода (только просмотр) ── */
export function WorkDrawer({ factory, work, today, onClose, onPlanner }) {
  const span = workSpan(work, today);
  const who = performers(factory).find((p) => p.id === performerId(work));
  const company = factory.companies.find((c) => c.id === work.company);
  const media = factory.files.filter((x) => x.workId === work.id).map(fileView);
  const left = daysBetween(today, work.end);
  const row = (label, value) => (value ? <div className="fh-row"><span>{label}</span><b>{value}</b></div> : null);
  return (
    <div className="st-drawer-wrap" onClick={onClose} role="presentation">
      <aside className="st-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={work.title} data-testid="fh-work">
        <header><div><h3>{work.title}</h3><p>{[shortName(factory), work.place].filter(Boolean).join(' · ')}</p></div><button type="button" className="st-round" onClick={onClose} aria-label="Закрыть"><Ico name="close" /></button></header>
        <div className="st-drawer-tiles">
          <div><span>Состояние</span><b className={span.tone === 'late' ? 'fh-late' : ''}>{TONE_LABEL[span.tone]}</b></div>
          <div><span>По плану</span><b>{range(work.start, work.end)}</b></div>
          <div><span>{work.status === 'done' ? 'Закончили' : left < 0 ? 'Просрочка' : 'Осталось'}</span><b className={work.status !== 'done' && left < 0 ? 'fh-late' : ''}>{work.status === 'done' ? dayMonth(work.factEnd || work.end) : days(Math.abs(left))}</b></div>
        </div>
        {work.check && <p className="fh-check" role="note"><b>Что уточнить.</b> {work.check}</p>}
        <div className="fh-rows">
          {row('По факту', work.factStart ? `начали ${dayMonth(work.factStart)}${work.factEnd ? `, закончили ${dayMonth(work.factEnd)}` : ''}` : work.status === 'progress' ? 'идёт, дата начала не записана' : work.status === 'done' ? 'даты не записаны' : 'ещё не начинали')}
          {row('Исполнитель', who ? `${who.name}${who.kind === 'brigade' && company ? ` · ${company.name}` : ''}` : company?.name)}
          {who && who.members.length > 0 && row('Состав', who.members.join(', '))}
          {who && who.equipment.length > 0 && row('Техника', who.equipment.join(', '))}
          {row('Объём', work.volume)}
          {(work.cost > 0 || work.paid > 0) && row('Деньги', `стоимость ${short(work.cost)} · оплачено ${short(work.paid)}`)}
          {row('Заметка', work.note)}
        </div>
        {media.length > 0 && (
          <>
            <span className="st-over">Фото и видео: {media.length}</span>
            <div className="fh-media">
              {media.slice(0, 6).map((x, i) => (
                <a key={`${x.url}${i}`} href={x.url ? fileUrl(x.url) : undefined} target="_blank" rel="noreferrer" title={x.name}>
                  {x.isImage && x.url ? <img src={fileUrl(x.url)} alt={x.name} loading="lazy" /> : <Ico name={FILE_ICON[x.type]} size={22} />}
                </a>
              ))}
            </div>
          </>
        )}
        <p className="st-note">График завода ведут администратор и менеджер в модуле «Строительство зданий и сооружений». Здесь работа только для просмотра.</p>
        <button type="button" className="st-pill st-pill--wide" onClick={() => onPlanner(span.from <= today && span.to >= today ? today : work.start)} data-testid="fh-work-planner">Показать в планере</button>
      </aside>
    </div>
  );
}
