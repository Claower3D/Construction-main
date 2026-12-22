import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { authHeaders, csvCell, localDateKey } from '../services/platformUtils';
import { flattenEvents, salesReport, SALES_BUCKETS } from './salesReport';
import './EngineerJournal.css';

const money = (n) => `${Math.round(n || 0).toLocaleString('ru-RU')} ₸`;
const pctText = (n) => `${String(n).replace('.', ',')} %`;
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const PERIODS = [['month', 'Этот месяц'], ['quarter', '3 месяца'], ['year', 'Год'], ['all', 'Всё время']];

function fromDate(period) {
  if (period === 'all') return '';
  const d = new Date(); d.setDate(1);
  if (period === 'quarter') d.setMonth(d.getMonth() - 2);
  if (period === 'year') d.setMonth(d.getMonth() - 11);
  return localDateKey(d);
}

export default function SalesReportPage() {
  const [state, setState] = useState({ status: 'loading', events: [] });
  const [period, setPeriod] = useState('all');
  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const res = await fetch('/api/v1/crm/events', { headers: authHeaders() });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setState({ status: 'ok', events: flattenEvents(data.grouped) });
    } catch { setState({ status: 'error', events: [] }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const r = useMemo(() => salesReport(state.events, { from: fromDate(period) }), [state.events, period]);
  const monthName = (k) => { const [y, m] = k.split('-'); return `${MONTHS[Number(m) - 1] || k} ${y}`; };
  const maxCount = Math.max(1, ...SALES_BUCKETS.map((b) => r.buckets[b].count));

  const saveCsv = () => {
    const rows = [['Показатель', 'Значение'], ['Заявок', r.total], ['Успешно', r.buckets['Успешно'].count], ['Конверсия, %', String(r.conversion).replace('.', ',')], ['Сумма продаж, ₸', r.wonSum], ['Средний чек, ₸', r.avg], ['В работе на сумму, ₸', r.pipeline], [],
      ['Состояние', 'Заявок', 'Сумма, ₸'], ...SALES_BUCKETS.map((b) => [b, r.buckets[b].count, r.buckets[b].sum]), [],
      ['Месяц', 'Заявок', 'Успешно', 'Сумма продаж, ₸'], ...r.months.map((m) => [monthName(m.key), m.total, m.won, m.sum])];
    const url = URL.createObjectURL(new Blob([`\uFEFF${rows.map((x) => x.map(csvCell).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'prodazhi.csv'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="ej sr">
      <div className="sr-head">
        <h1>Отчёты по продажам</h1>
        <button type="button" className="qg-btn qg-btn--ghost qg-btn--sm" disabled={state.status !== 'ok' || !r.total} onClick={saveCsv}>Скачать CSV</button>
      </div>
      <div className="ej-chips" role="group" aria-label="Период">
        {PERIODS.map(([id, label]) => <button key={id} type="button" aria-pressed={period === id} className={`qg-btn qg-btn--sm ${period === id ? 'qg-btn--primary' : 'qg-btn--ghost'}`} onClick={() => setPeriod(id)}>{label}</button>)}
      </div>
      {state.status === 'loading' && <p className="ej-empty">Загружаем заявки…</p>}
      {state.status === 'error' && <div className="ej-empty" role="alert"><p>Заявки не загрузились.</p><button type="button" className="qg-btn qg-btn--ghost qg-btn--sm" onClick={load}>Повторить</button></div>}
      {state.status === 'ok' && !r.total && <p className="ej-empty">За этот период заявок нет.</p>}
      {state.status === 'ok' && r.total > 0 && (
        <>
          <div className="ej-kpis">
            <div className="ej-kpi"><span>Заявок</span><strong>{r.total}</strong></div>
            <div className="ej-kpi"><span>Конверсия в сделку</span><strong>{pctText(r.conversion)}</strong></div>
            <div className="ej-kpi"><span>Сумма продаж</span><strong>{money(r.wonSum)}</strong></div>
            <div className="ej-kpi"><span>Средний чек</span><strong>{r.avg ? money(r.avg) : '—'}</strong></div>
            <div className="ej-kpi"><span>В работе на сумму</span><strong>{money(r.pipeline)}</strong></div>
          </div>
          <div className="sr-cols">
            <section className="sr-block"><h2>По состояниям</h2><div className="ej-table-wrap"><table className="ej-table">
              <thead><tr><th>Состояние</th><th className="num">Заявок</th><th className="num">Сумма</th></tr></thead>
              <tbody>{SALES_BUCKETS.map((b) => <tr key={b}><td>{b}{r.buckets[b].count > 0 && <span className="sr-bar" style={{ width: `${(r.buckets[b].count / maxCount) * 100}%` }} aria-hidden="true" />}</td><td className="num">{r.buckets[b].count}</td><td className="num">{money(r.buckets[b].sum)}</td></tr>)}</tbody>
            </table></div></section>
            <section className="sr-block"><h2>По месяцам</h2><div className="ej-table-wrap"><table className="ej-table">
              <thead><tr><th>Месяц</th><th className="num">Заявок</th><th className="num">Успешно</th><th className="num">Продажи</th></tr></thead>
              <tbody>{r.months.map((m) => <tr key={m.key}><td>{monthName(m.key)}</td><td className="num">{m.total}</td><td className="num">{m.won}</td><td className="num">{money(m.sum)}</td></tr>)}</tbody>
            </table></div></section>
            <section className="sr-block"><h2>По видам работ</h2><div className="ej-table-wrap"><table className="ej-table">
              <thead><tr><th>Вид</th><th className="num">Заявок</th><th className="num">Успешно</th><th className="num">Продажи</th></tr></thead>
              <tbody>{r.types.map((t) => <tr key={t.key}><td>{t.key}</td><td className="num">{t.total}</td><td className="num">{t.won}</td><td className="num">{money(t.sum)}</td></tr>)}</tbody>
            </table></div></section>
          </div>
          {r.noBudget > 0 && <p className="ej-note"><span>Заявок без бюджета:</span> {r.noBudget}. <span>В суммы они не входят.</span></p>}
        </>
      )}
    </div>
  );
}
