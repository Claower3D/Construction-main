// Главный экран кабинета аналитика, когда в модуле «Строительство» есть завод:
// плитки недели, работы по исполнителям, «Дальше», готовность, разделы, загрузка и файлы.
// Завод здесь только показывается — график ведут администратор и менеджер в своём модуле.
import React, { useMemo, useRef, useState } from 'react';
import { Ico, Tile, Dots, short, dayMonth, DOW_FULL, MONTHS_FULL, dowOf } from './StudioViews';
import Planner from './Planner';
import { TrendChart } from './Charts';
import { fileUrl } from '../../services/vipApi';
import { weekDays, daysBetween, moneyOf, boardCards } from '../../analyst/studio';
import { wouldCycle } from '../../analyst/planner';
import {
  withFactory, shortName, factoryTiles, nextWork, factoryProgress, sectionCards, weekLoad, recentFiles, fileSize, fileView, projectClock, performers, performerId, workSpan,
} from '../../analyst/factory';

const initials = (name) => String(name || '').replace(/^(ТОО|ИП|АО)\s+/i, '').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '—';
const days = (n) => `${n} дн.`;
const range = (a, b) => (a === b || !b ? dayMonth(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8, 10))}–${dayMonth(b)}` : `${dayMonth(a)} – ${dayMonth(b)}`);
const ago = (iso, today) => { if (!iso) return ''; const n = daysBetween(iso, today); return n <= 0 ? 'сегодня' : n === 1 ? 'вчера' : n < 7 ? `${n} дн. назад` : dayMonth(iso); };
const TONE_LABEL = { done: 'Сделана', now: 'Идёт', late: 'Срок прошёл', plan: 'По плану', hold: 'Приостановлена' };
const FILE_ICON = { doc: 'file', photo: 'image', video: 'video' };

function Avatar({ name, color }) {
  return <i className="st-avatar fh-av" style={color ? { '--fh-dot': color } : undefined} data-dot={color ? '1' : undefined}>{initials(name)}</i>;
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
function ProgressCard({ factory, today }) {
  const p = useMemo(() => factoryProgress(factory, today), [factory, today]);
  const [whole, frac] = p.share.toFixed(1).split('.');
  const n = p.chart.labels.length;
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
        <div className="fh-trend">
          <TrendChart labels={p.chart.labels.map((d) => `неделя с ${dayMonth(d)}`)} now={p.chart.now} height={150} compact gap
            label={`По плану к этой неделе закрыто ${planNow ?? '—'} работ, по факту ${factNow ?? '—'}`}
            note={gap > 0 ? `отставание: ${gap}` : gap < 0 ? `опережение: ${-gap}` : 'идём по плану'}
            series={[{ name: 'Факт', values: p.chart.fact, color: 'var(--ch-1)', area: true }, { name: 'План', values: p.chart.plan, color: 'var(--st-ink-3)', dashed: true }]} />
        </div>
      )}
    </section>
  );
}

/* ── Разделы работ ── */
function SectionsCard({ factory, today, go, onOpenSection }) {
  const all = useMemo(() => sectionCards(factory, today).map((c) => ({ ...c.raw, card: c })), [factory, today]);
  const open = all.filter((s) => !s.closed);
  return (
    <section className="st-card" data-testid="fh-sections">
      <div className="st-card-head"><div><h3>Разделы работ</h3><p>{all.length} всего · в работе {open.length}</p></div><button type="button" className="st-pill st-pill--soft" onClick={() => go('objects')}>Все разделы</button></div>
      {all.length === 0 ? <p className="st-empty">Работ в графике завода пока нет.</p> : (
        <ul className="st-rows fh-sections">
          {all.slice(0, 6).map((s) => (
            <li key={s.name}>
              <button type="button" className="st-rows-name" onClick={() => onOpenSection(s.card)} title={`${s.name} — открыть работы раздела`} data-testid="fh-section"><b>{s.name}</b><em>{[s.companies.join(', '), s.closed ? 'сдан' : s.running ? `идёт работ: ${s.running}` : 'ещё не начат'].filter(Boolean).join(' · ')}</em></button>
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
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp';
function AttachButton({ onAttach, uploading, round }) {
  const input = useRef(null);
  return (
    <>
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onAttach(f); }} data-testid="fh-file-input" />
      {round
        ? <button type="button" className="st-round fh-go" onClick={() => input.current.click()} disabled={uploading} aria-label="Прикрепить файл" title="Прикрепить файл: PDF, Word, Excel или фото до 25 МБ" data-testid="fh-attach"><Ico name={uploading ? 'refresh' : 'upload'} /></button>
        : <button type="button" className="st-pill st-pill--soft" onClick={() => input.current.click()} disabled={uploading} data-testid="fh-attach-first"><Ico name="upload" /> {uploading ? 'Загружаю…' : 'Прикрепить файл'}</button>}
    </>
  );
}

function LatestFileCard({ factory, today, onAttach, uploading }) {
  const [broken, setBroken] = useState(false);
  const file = factory.files[0] ? fileView(factory.files[0]) : null;
  if (!file) {
    return (
      <section className="st-card fh-file" data-testid="fh-file">
        <div className="st-card-head"><div><h3>Последний файл</h3><p>фото, видео и документы завода</p></div></div>
        <div className="fh-preview fh-preview--empty"><Ico name="upload" size={28} /></div>
        <p className="st-note">Файлов по заводу пока нет. Приложите документ или фото — PDF, Word, Excel, JPG, PNG до 25 МБ.</p>
        <AttachButton onAttach={onAttach} uploading={uploading} />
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
function FilesCard({ factory, today, onAttach, uploading }) {
  const list = recentFiles(factory, 5);
  return (
    <section className="st-card" data-testid="fh-files">
      <div className="st-card-head"><div><h3>Последние файлы</h3><p>{factory.filesAll ? `по всему заводу · всего ${factory.filesAll}` : 'по всему заводу'}</p></div><AttachButton round onAttach={onAttach} uploading={uploading} /></div>
      {list.length === 0 ? <p className="st-empty">Файлов пока нет. Кнопка со стрелкой справа — прикрепить первый.</p> : (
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
export function FactoryOverview({ factory, data, events, doc, apply, today, nowMin, deals, notify, onOpenDeal, onOpenWork, onOpenSection, onMoveWorks, onAttach, uploading, onNewSession, go }) {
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
        <Planner compact doc={doc} apply={apply} today={today} nowMin={nowMin} deals={deals} onOpenDeal={onOpenDeal} notify={notify} go={go} brigades={data.brigades.crm} factory={factory} onOpenWork={onOpenWork} onMoveWorks={onMoveWorks} />
        <NextWorkCard factory={factory} today={today} waiting={st.analyst} onOpenWork={onOpenWork} go={go} />
      </div>

      <div className="fh-three">
        <ProgressCard factory={factory} today={today} />
        <SectionsCard factory={factory} today={today} go={go} onOpenSection={onOpenSection} />
        <LatestFileCard factory={factory} today={today} onAttach={onAttach} uploading={uploading} />
      </div>

      <div className="fh-two">
        <LoadCard factory={factory} today={today} go={go} />
        <FilesCard factory={factory} today={today} onAttach={onAttach} uploading={uploading} />
      </div>
    </div>
  );
}

/* ── Карточка работы завода (только просмотр) ── */
export function WorkDrawer({ factory, work, today, doc, apply, notify, onClose, onPlanner }) {
  const key = `fw:${work.id}`;
  const view = withFactory(doc, factory, today);
  const follows = (doc.workLinks || {})[key] || '';
  // за кем можно идти следом: другие работы завода и свои сессии, кроме тех, что замкнули бы цепочку
  const options = view.sessions.filter((s) => s.id !== key && !wouldCycle(view, key, s.id)).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'ru'));
  const tail = view.sessions.filter((s) => s.follows === key).length;
  const link = (to) => {
    apply((prev) => { const next = { ...(prev.workLinks || {}) }; if (to) next[key] = to; else delete next[key]; return { ...prev, workLinks: next }; });
    notify(to ? `«${work.title}» идёт следом за «${view.sessions.find((s) => s.id === to)?.title || ''}»` : `«${work.title}» больше ни за кем не идёт`, true);
  };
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
        <label className="fh-link">Идёт следом за
          <select value={follows} onChange={(e) => link(e.target.value)} data-testid="fh-work-follows"><option value="">ни за кем</option>{options.map((s) => <option key={s.id} value={s.id}>{s.title} · {dayMonth(s.date)}</option>)}</select>
          <em>Если ту работу сдвинут, эта сдвинется вместе с ней.{tail > 0 ? ` За этой работой идут следом: ${tail}.` : ''}</em>
        </label>
        <p className="st-note">Плановые даты меняются перетаскиванием полосы в планере (шкалы «Неделя» и «Месяц») и сразу попадают в график завода. Остальное в работе правят в модуле «Строительство зданий и сооружений».</p>
        <button type="button" className="st-pill st-pill--wide" onClick={() => onPlanner(span.from <= today && span.to >= today ? today : work.start)} data-testid="fh-work-planner">Показать в планере</button>
      </aside>
    </div>
  );
}
