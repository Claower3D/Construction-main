// Отчёт «Работы завода»: плитки периода, накопленный итог (факт и план), закрыто по неделям и разделы с деньгами.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Tile, short, dayMonth } from './StudioViews';
import { factoryReport } from '../../analyst/factory';

function useWidth(min = 220) {
  const ref = useRef(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(Math.max(min, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w];
}
const path = (pts) => pts.map((p, i) => { if (i === 0) return `M${p.x},${p.y}`; const mx = (pts[i - 1].x + p.x) / 2; return `C${mx},${pts[i - 1].y} ${mx},${p.y} ${p.x},${p.y}`; }).join(' ');
const niceMax = (v) => { const m = Math.max(4, v); const step = 10 ** Math.floor(Math.log10(m)); return Math.ceil(m / step) * step <= m * 1.6 ? Math.ceil(m / step) * step : Math.ceil(m / (step / 2)) * (step / 2); };

function TotalChart({ r }) {
  const [box, W0] = useWidth();
  const [hover, setHover] = useState(null);
  const L = 40; const H = 230; const T = 12; const W = W0 - L - 8;
  const n = r.starts.length;
  const max = niceMax(Math.max(...r.planTotal, ...r.factTotal));
  const x = (i) => L + (n > 1 ? (i / (n - 1)) * W : W / 2); const y = (v) => T + (H - T) * (1 - v / max);
  const fact = r.factTotal.map((v, i) => ({ x: x(i), y: y(v) })); const plan = r.planTotal.map((v, i) => ({ x: x(i), y: y(v) }));
  const step = Math.max(1, Math.ceil(n / 6));
  return (
    <section className="st-card fr-chart" data-testid="fr-total">
      <div className="st-card-head"><div><h3>Сделано работ</h3><p>{hover != null ? `неделя с ${dayMonth(r.starts[hover])}: сделано ${r.factTotal[hover]}, по плану ${r.planTotal[hover]}` : 'накопленный итог по неделям · пунктир — сколько должно быть по плану'}</p></div></div>
      <div className="st-chart-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg width={W0} height={H + 26} role="img" aria-label={`Сделано работ к этой неделе: ${r.factTotal[n - 1]}, по плану ${r.planTotal[n - 1]}`}>
          {[1, 0.75, 0.5, 0.25, 0].map((k) => <g key={k}><line x1={L} x2={L + W} y1={y(max * k)} y2={y(max * k)} className="grid" /><text x={L - 8} y={y(max * k) + 4} textAnchor="end">{Math.round(max * k)}</text></g>)}
          <path d={`${path(fact)} L${fact[n - 1].x},${H} L${fact[0].x},${H} Z`} className="area" />
          <path d={path(plan)} className="line fr-plan" /><path d={path(fact)} className="line" />
          {r.starts.map((s, i) => (
            <g key={s}>
              {(i % step === 0 || i === n - 1) && <text x={x(i)} y={H + 18} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{dayMonth(s)}</text>}
              {hover === i && <><line x1={x(i)} x2={x(i)} y1={T} y2={H} className="cursor" /><circle cx={x(i)} cy={fact[i].y} r="4.5" className="dot" /></>}
              <rect x={x(i) - W / n / 2} y="0" width={W / n} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}

function WeekBars({ r }) {
  const [box, W0] = useWidth(180);
  const [hover, setHover] = useState(null);
  const L = 30; const H = 230; const T = 12; const W = W0 - L - 6;
  const n = r.starts.length; const max = niceMax(Math.max(...r.fact, ...r.plan));
  const slot = W / n; const bw = Math.min(26, slot * 0.56);
  const at = hover != null ? hover : n - 1;
  return (
    <section className="st-card fr-chart" data-testid="fr-weeks">
      <div className="st-card-head"><div><h3>По неделям</h3><p>неделя с {dayMonth(r.starts[at])}: закрыто {r.fact[at]}, по плану {r.plan[at]}</p></div></div>
      <div className="st-chart-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg width={W0} height={H + 26} role="img" aria-label={`Закрыто работ по неделям: ${r.starts.map((s, i) => `${dayMonth(s)} — ${r.fact[i]}`).join(', ')}`}>
          {[1, 0.5, 0].map((k) => <g key={k}><line x1={L} x2={L + W} y1={T + (H - T) * (1 - k)} y2={T + (H - T) * (1 - k)} className="grid" /><text x={L - 6} y={T + (H - T) * (1 - k) + 4} textAnchor="end">{Math.round(max * k)}</text></g>)}
          {r.starts.map((s, i) => {
            const h = ((H - T) * r.fact[i]) / max; const cx = L + slot * i + slot / 2; const py = T + (H - T) * (1 - r.plan[i] / max);
            return (
              <g key={s}>
                <path d={`M${cx - bw / 2},${H} V${H - Math.max(0, h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${H} Z`} className={`fr-bar${i === at ? ' is-on' : ''}`} style={h < 1 ? { display: 'none' } : undefined} />
                {h < 1 && <rect x={cx - bw / 2} y={H - 2} width={bw} height="2" className="fr-bar fr-bar--zero" />}
                <line x1={cx - bw / 2 - 3} x2={cx + bw / 2 + 3} y1={py} y2={py} className="fr-mark" />
                <text x={cx} y={H + 18} textAnchor="middle" className={i === at ? 'fr-on' : ''}>{Number(s.slice(8, 10))}</text>
                <rect x={L + slot * i} y="0" width={slot} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="st-legend"><span className="fr-l-bar">Закрыто</span><span className="fr-l-mark">План недели</span></div>
    </section>
  );
}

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
        <TotalChart r={r} />
        <WeekBars r={r} />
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
