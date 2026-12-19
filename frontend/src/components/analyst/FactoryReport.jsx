// Отчёт «Работы завода»: плитки периода, накопленный итог (факт и план), закрыто по неделям и разделы с деньгами.
import React, { useMemo, useState } from 'react';
import { TrendChart, ColumnChart } from './Charts';
import { Tile, short, dayMonth } from './StudioViews';
import { factoryReport } from '../../analyst/factory';

export default function FactoryReport({ factory, today }) {
  const [weeks, setWeeks] = useState(12);
  const r = useMemo(() => factoryReport(factory, today, weeks), [factory, today, weeks]);
  const money = r.rows.some((x) => x.cost > 0);
  return (
    <div className="fr" data-testid="fr">
      <div className="st-toolbar fr-bar-top">
        <p className="st-note">{factory.name}: сколько работ закрывают и как идут разделы</p>
        <div className="st-seg" role="group" aria-label="Период">
          {[6, 12].map((n) => <button key={n} type="button" className={weeks === n ? 'is-on' : ''} aria-pressed={weeks === n} onClick={() => setWeeks(n)} data-testid={`fr-weeks-${n}`}>{n} недель</button>)}
        </div>
      </div>
      <div className="st-tiles">
        <Tile dark label={`Закрыто работ · ${weeks} недель`} value={r.total} delta={r.delta} sub={r.delta != null ? `к прошлым ${weeks} неделям` : r.gap > 0 ? `отставание от плана: ${r.gap}` : 'идём по плану'} />
        <Tile label="Лучшая неделя" value={r.best.count} sub={r.best.count ? `неделя с ${dayMonth(r.best.week)}` : 'за период ничего не закрыто'} />
        <Tile label="Эта неделя" value={r.latest.count} sub={`неделя с ${dayMonth(r.latest.week)}`} />
        <Tile label="В среднем за неделю" value={String(r.average).replace('.', ',')} sub="работ закрывают" />
      </div>
      <div className="st-split fr-split">
        <section className="st-card fr-chart" data-testid="fr-total">
          <div className="st-card-head"><div><h3>Сделано работ</h3><p>накопленный итог по неделям · пунктир — сколько должно быть по плану</p></div></div>
          <TrendChart labels={r.starts.map((d) => dayMonth(d))} now={weeks - 1} height={250} gap
            note={r.gap > 0 ? `отставание от плана: ${r.gap}` : r.gap < 0 ? `опережение плана: ${-r.gap}` : 'идём по плану'}
            series={[{ name: 'Сделано', values: r.factTotal, color: 'var(--ch-1)', area: true }, { name: 'По плану', values: r.planTotal, color: 'var(--st-ink-3)', dashed: true }]} />
        </section>
        <section className="st-card fr-chart" data-testid="fr-weeks">
          <div className="st-card-head"><div><h3>По неделям</h3><p>сколько работ закрыли за неделю · наведите на столбец</p></div></div>
          <ColumnChart labels={r.starts.map((d) => String(Number(d.slice(8, 10))))} highlight={weeks - 1} height={250}
            series={[{ name: 'Закрыто', values: r.fact, color: 'var(--ch-3)' }]} marks={{ name: 'План недели', values: r.plan }} />
        </section>
      </div>
      <section className="st-card fr-table" data-testid="fr-table">
        <div className="st-card-head"><div><h3>Разделы: готовность и деньги</h3><p>{money ? 'оплата против сделанного: раздел, где заплачено больше, чем сделано, отмечен красным' : 'стоимость работ в графике завода не указана — показана только готовность'}</p></div></div>
        <div className="fr-scroll">
          <table>
            <thead><tr><th>Раздел</th><th>Состояние</th><th>Готовность</th>{money && <><th>Оплачено</th><th className="num">Стоимость</th><th className="num">Осталось оплатить</th></>}</tr></thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.name}>
                  <td><b>{x.name}</b><em>{x.companies}</em></td>
                  <td className={x.late ? 'late' : ''}>{x.stage}{x.late ? ` · просрочено ${x.late}` : ''}</td>
                  <td><span className="fr-meter"><span className="st-progressbar"><i style={{ width: `${x.share}%` }} /></span><b>{x.share}%</b></span></td>
                  {money && <>
                    <td>{x.paidShare == null ? <span className="fr-none">—</span> : <span className="fr-meter"><span className={`st-progressbar${x.ahead ? ' late' : ''}`}><i style={{ width: `${Math.min(100, x.paidShare)}%` }} /></span><b className={x.ahead ? 'late' : ''}>{x.paidShare}%</b></span>}</td>
                    <td className="num">{x.cost ? short(x.cost) : '—'}</td>
                    <td className="num">{x.cost ? short(x.left) : '—'}</td>
                  </>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
