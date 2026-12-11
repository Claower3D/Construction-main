import { useCallback, useEffect, useMemo, useState } from 'react';
import { authHeaders } from '../services/platformUtils';
import { upsertCrmEvent } from '../services/orderSyncService';
import DealCardModal from './DealCardModal';
import './AnalystDashboardPage.css';

// Кабинет аналитика: все данные компании в одном месте.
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
  'an-queue': 'close', 'an-leads': 'leads', 'an-money': 'money', 'an-materials': 'materials', 'an-hours': 'hours',
  'an-reports': 'close', 'an-stats': 'leads', 'an-files': 'close',
};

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

/** Лиды по месяцам: всего и успешные рядом, общая шкала */
function MonthChart({ rows }) {
  const [hover, setHover] = useState(null);
  if (!rows.length) return <p className="an-empty">Лидов пока нет</p>;
  const max = Math.max(1, ...rows.map((r) => r.total));
  const H = 150;
  return (
    <div className="an-month">
      <div className="an-legend">
        <span><i className="an-dot an-dot--total" />Всего лидов</span>
        <span><i className="an-dot an-dot--won" />Успешно</span>
      </div>
      <div className="an-month-plot" style={{ height: H + 34 }} onMouseLeave={() => setHover(null)}>
        {rows.map((r, i) => (
          <div key={r.month} className={`an-month-col${hover === i ? ' is-hover' : ''}`} onMouseEnter={() => setHover(i)}>
            <div className="an-month-bars" style={{ height: H }}>
              <span className="an-month-bar an-month-bar--total" style={{ height: `${(r.total / max) * 100}%` }} />
              <span className="an-month-bar an-month-bar--won" style={{ height: `${(r.won / max) * 100}%` }} />
            </div>
            <span className="an-month-label">{monthLabel(r.month)}</span>
            {hover === i && (
              <div className="an-tip" role="tooltip">
                <b>{monthLabel(r.month)}</b>
                <span>Всего: {r.total}</span>
                <span>Успешно: {r.won} ({pct(r.won, r.total)}%)</span>
                <span>Отказ: {r.lost}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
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
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/v1/analytics/overview', { headers: authHeaders() });
      if (res.status === 401 || res.status === 403) throw new Error('Нет доступа: войдите под аккаунтом аналитика');
      if (!res.ok) throw new Error(`Сервер ответил ${res.status}`);
      setData(await res.json());
    } catch (e) {
      setError(e.message || 'Не удалось загрузить данные');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (initialSection) setSection(SECTION_BY_ITEM[initialSection] || initialSection); }, [initialSection]);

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
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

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
      return (
        <div className="an-grid">
          <Panel
            wide
            title="Заявки на закрытие"
            hint="Исполнитель сдал работы → менеджер и инженер вносят материалы, технику и людей → инженер передаёт вам. Откройте заявку, дозаполните пробелы и закройте: выписка соберётся сама."
          >
            <div className="an-seg" role="tablist" aria-label="Этап">
              {[['analyst', 'Ждут меня', close.stages.analyst], ['report', 'Заполняют учёт', close.stages.report], ['closed', 'Закрыты', close.stages.closed], ['all', 'Все', close.deals.length]].map(([id, label, n]) => (
                <button key={id} type="button" role="tab" aria-selected={stageFilter === id} className={stageFilter === id ? 'is-on' : ''} onClick={() => setStageFilter(id)}>
                  {label} <b>{n}</b>
                </button>
              ))}
            </div>
            <Table
              rows={deals}
              onRow={(d) => openDealById(d.id)}
              empty={stageFilter === 'analyst' ? 'Новых заявок на проверку нет' : 'Заявок нет'}
              cols={[
                { key: 'title', label: 'Заявка', render: (d) => <><b>{d.title || 'Без названия'}</b><small>{d.location}</small></> },
                { key: 'stage', label: 'Этап', render: (d) => <span className={`an-chip ${STAGE[d.stage]?.cls || ''}`}>{STAGE[d.stage]?.label || d.status}</span> },
                { key: 'gaps', label: 'Пробелы', render: (d) => (d.stage === 'closed' ? '—' : d.gaps.length ? <span className="an-gap" title={d.gaps.join('\n')}>{d.gaps.length}</span> : <span className="an-okmark">нет</span>) },
                { key: 'materialsSum', label: 'Материалы', num: 1, render: (d) => (d.materialsSum ? money(d.materialsSum) : '—') },
                { key: 'equipmentHours', label: 'Техника, ч', num: 1, render: (d) => (d.equipment ? `${num(d.equipmentHours)} · ${d.equipment} ед.` : '—') },
                { key: 'people', label: 'Люди', num: 1, render: (d) => (d.people ? `${d.people} · ${num(d.manHours)} ч` : '—') },
                { key: 'open', label: '', render: () => <span className="an-open">Открыть</span> },
              ]}
            />
          </Panel>
          <Panel title="Итого по учёту" hint="по всем заявкам, где учёт заполнен">
            <div className="an-mini">
              <Kpi label="Материалы" value={short(close.materialsSum)} />
              <Kpi label="Техника" value={`${num(close.equipmentHours)} ч`} />
              <Kpi label="Человеко-часы" value={num(close.manHours)} />
            </div>
          </Panel>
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
          <Panel title="Лиды по месяцам" hint="последние 12 месяцев">
            <MonthChart rows={leads.byMonth} />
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

  return (
    <div className={`an-page${hideHeader ? ' an-page--embedded' : ''}`}>
      {!hideHeader && (
        <header className="an-top">
          <div>
            <h1>Аналитика QazGost</h1>
            <p>{user?.name || user?.email || 'Аналитик'}{data ? ` · обновлено ${new Date(data.generatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
          </div>
          <div className="an-top-actions">
            <button type="button" onClick={load} disabled={loading}>{loading ? 'Обновляем…' : 'Обновить'}</button>
            {onBack && <button type="button" onClick={onBack}>На сайт</button>}
            {onLogout && <button type="button" onClick={onLogout}>Выйти</button>}
          </div>
        </header>
      )}

      {data && (
        <div className="an-kpis">
          <Kpi label="Ждут закрытия" value={data.closeouts.stages.analyst} hint={`ещё ${data.closeouts.stages.report} заполняют учёт`} tone={data.closeouts.stages.analyst ? 'blue' : ''} />
          <Kpi label="Лидов" value={data.leads.total} hint={`${data.leads.buckets.new} новых`} />
          <Kpi label="Конверсия" value={`${num(data.leads.conversion)}%`} hint={data.leads.avgCloseDays ? `в среднем ${num(data.leads.avgCloseDays)} дн. до сделки` : 'успешные от всех'} />
          <Kpi label="Успешные сделки" value={short(data.leads.wonSum)} hint={`${data.leads.buckets.won} шт.`} />
          <Kpi label="Материалы по факту" value={short(data.closeouts.materialsSum)} hint={`по сметам ${short(data.materials.total)}`} />
          <Kpi label="Часы на объектах" value={num(data.brigades.factHours + data.closeouts.manHours)} hint={`план VIP ${num(data.brigades.planHours)} ч`} />
        </div>
      )}

      <nav className="an-tabs" aria-label="Разделы аналитики">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" className={section === s.id ? 'is-on' : ''} aria-current={section === s.id ? 'page' : undefined} onClick={() => setSection(s.id)}>
            {s.label}
            {s.id === 'close' && data?.closeouts.stages.analyst ? <b>{data.closeouts.stages.analyst}</b> : null}
          </button>
        ))}
      </nav>

      {data?.errors?.length ? <p className="an-warnline">Не прочитались: {data.errors.join(', ')}. Остальные цифры верны.</p> : null}

      {body()}

      {openDeal && (
        <DealCardModal card={openDeal} currentUser={user} onClose={() => setOpenDeal(null)} onSave={saveDeal} onDelete={() => setToast('Удалять заявки может менеджер')} />
      )}
      {toast && <div className="an-toast" role="status">{toast}</div>}
    </div>
  );
}
