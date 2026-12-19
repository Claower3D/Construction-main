// Графики кабинета аналитика: линии с заливкой и столбцы. Общая сетка, подсказка под курсором, подписи последних значений.
import React, { useEffect, useRef, useState } from 'react';

export function useWidth(min = 220) {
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

/** Верх шкалы: «круглое» число чуть выше максимума. */
export function niceMax(v) {
  const m = Math.max(1, Number(v) || 0);
  const pow = 10 ** Math.floor(Math.log10(m));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= m / 4) || pow * 10;
  return Math.max(4, Math.ceil(m / step) * step);
}

// плавная линия без «горбов»: касательные по соседним точкам, без выхода за значения
function smooth(pts) {
  if (pts.length < 2) return '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]; const b = pts[i]; const dx = (b.x - a.x) * 0.42;
    d += ` C${(a.x + dx).toFixed(1)},${a.y.toFixed(1)} ${(b.x - dx).toFixed(1)},${b.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
  }
  return d;
}

function Tip({ x, w, title, rows }) {
  const left = Math.min(Math.max(8, x + 14), Math.max(8, w - 190));
  return (
    <div className="ch-tip" style={{ left }} role="status">
      <b>{title}</b>
      {rows.map((r) => <span key={r.name}><i style={{ background: r.color }} className={r.dashed ? 'dash' : ''} />{r.name}<em>{r.value}</em></span>)}
    </div>
  );
}

function Legend({ series, note }) {
  if (series.length < 2 && !note) return null;
  return (
    <div className="ch-legend">
      {series.length > 1 && series.map((s) => <span key={s.name}><i style={{ background: s.dashed ? 'none' : s.color, borderColor: s.color }} className={s.dashed ? 'dash' : ''} />{s.name}</span>)}
      {note && <em>{note}</em>}
    </div>
  );
}

/**
 * Линии по подписям labels. series: [{ name, values (null — точки нет), color, dashed, area }].
 * format — как писать числа; now — номер точки «сейчас» (вертикальная отметка); note — подпись справа в легенде.
 */
export function TrendChart({ labels, series, format = (v) => String(Math.round(v)), height = 230, now = -1, note, label, testid, compact = false }) {
  const [box, W0] = useWidth();
  const [hover, setHover] = useState(null);
  const id = useRef(`g${Math.random().toString(36).slice(2, 8)}`).current;
  const L = compact ? 6 : 46; const R = compact ? 6 : 14; const T = 14; const H = height; const W = Math.max(40, W0 - L - R);
  const n = labels.length;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values.filter((v) => v != null))));
  const x = (i) => L + (n > 1 ? (i / (n - 1)) * W : W / 2); const y = (v) => T + (H - T) * (1 - v / max);
  const lines = series.map((s) => ({ ...s, pts: s.values.map((v, i) => (v == null ? null : { x: x(i), y: y(v), v, i })).filter(Boolean) }));
  const step = Math.max(1, Math.ceil(n / (W0 < 520 ? 4 : 7)));
  const at = hover != null ? hover : null;
  return (
    <div className={`ch${compact ? ' ch--compact' : ''}`} data-testid={testid}>
      <div className="ch-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg width={W0} height={H + (compact ? 4 : 26)} role="img" aria-label={label || series.map((s) => `${s.name}: ${s.values.filter((v) => v != null).map(format).join(', ')}`).join('. ')}>
          <defs>
            {lines.filter((s) => s.area).map((s, k) => (
              <linearGradient key={s.name} id={`${id}-${k}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" style={{ stopColor: s.color, stopOpacity: 0.34 }} /><stop offset="1" style={{ stopColor: s.color, stopOpacity: 0 }} /></linearGradient>
            ))}
          </defs>
          {[1, 0.75, 0.5, 0.25, 0].map((k) => (
            <g key={k}><line x1={L} x2={L + W} y1={y(max * k)} y2={y(max * k)} className={`ch-grid${k === 0 ? ' base' : ''}`} />{!compact && <text x={L - 10} y={y(max * k) + 4} textAnchor="end">{format(max * k)}</text>}</g>
          ))}
          {now >= 0 && now < n && <g><line x1={x(now)} x2={x(now)} y1={T - 4} y2={H} className="ch-now" />{!compact && <text x={x(now)} y={T - 6} textAnchor={now > n - 3 ? 'end' : 'middle'} className="ch-now-t">сейчас</text>}</g>}
          {lines.filter((s) => s.area && s.pts.length > 1).map((s, k) => <path key={s.name} d={`${smooth(s.pts)} L${s.pts[s.pts.length - 1].x},${H} L${s.pts[0].x},${H} Z`} fill={`url(#${id}-${k})`} />)}
          {lines.map((s) => <path key={s.name} d={smooth(s.pts)} className={`ch-line${s.dashed ? ' dash' : ''}`} style={{ stroke: s.color }} />)}
          {lines.map((s) => { const p = s.pts[s.pts.length - 1]; return p && at == null ? <circle key={s.name} cx={p.x} cy={p.y} r={s.dashed ? 3 : 4.5} className="ch-dot" style={{ stroke: s.color }} /> : null; })}
          {!compact && labels.map((lb, i) => ((i % step === 0 && i < n - step / 2) || i === n - 1 ? <text key={i} x={x(i)} y={H + 19} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{lb}</text> : null))}
          {at != null && <line x1={x(at)} x2={x(at)} y1={T} y2={H} className="ch-cursor" />}
          {at != null && lines.map((s) => { const p = s.pts.find((q) => q.i === at); return p ? <circle key={s.name} cx={p.x} cy={p.y} r="5" className="ch-dot" style={{ stroke: s.color }} /> : null; })}
          {labels.map((lb, i) => <rect key={i} x={x(i) - (n > 1 ? W / (n - 1) / 2 : W / 2)} y="0" width={n > 1 ? W / (n - 1) : W} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />)}
        </svg>
        {at != null && <Tip x={x(at)} w={W0} title={labels[at]} rows={series.filter((s) => s.values[at] != null).map((s) => ({ name: s.name, color: s.color, dashed: s.dashed, value: format(s.values[at]) }))} />}
      </div>
      <Legend series={series} note={note} />
    </div>
  );
}

/**
 * Столбцы по подписям labels. series: [{ name, values, color }] — рядом в одной группе;
 * marks: { name, values } — отметка-чёрточка над группой (например, план); highlight — номер выделенной группы.
 */
export function ColumnChart({ labels, series, marks, format = (v) => String(Math.round(v)), height = 230, highlight = -1, note, label, testid }) {
  const [box, W0] = useWidth(180);
  const [hover, setHover] = useState(null);
  const L = 40; const R = 8; const T = 14; const H = height; const W = Math.max(40, W0 - L - R);
  const n = labels.length; const k = series.length;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values), ...(marks ? marks.values : [])));
  const slot = W / Math.max(1, n); const gap = 2; const bw = Math.max(3, Math.min(22, (slot * 0.68 - gap * (k - 1)) / k));
  const group = bw * k + gap * (k - 1);
  const yv = (v) => T + (H - T) * (1 - v / max);
  const at = hover != null ? hover : highlight;
  const step = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(W / 46))));
  return (
    <div className="ch" data-testid={testid}>
      <div className="ch-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg width={W0} height={H + 26} role="img" aria-label={label || series.map((s) => `${s.name}: ${labels.map((lb, i) => `${lb} — ${format(s.values[i])}`).join(', ')}`).join('. ')}>
          {[1, 0.5, 0].map((q) => <g key={q}><line x1={L} x2={L + W} y1={yv(max * q)} y2={yv(max * q)} className={`ch-grid${q === 0 ? ' base' : ''}`} /><text x={L - 10} y={yv(max * q) + 4} textAnchor="end">{format(max * q)}</text></g>)}
          {labels.map((lb, i) => {
            const x0 = L + slot * i + (slot - group) / 2;
            return (
              <g key={i} className={`ch-col${i === at ? ' is-on' : ''}${hover != null && i !== hover ? ' is-dim' : ''}`}>
                {i === at && <rect x={L + slot * i + 1} y={T - 6} width={slot - 2} height={H - T + 6} rx="8" className="ch-band" />}
                {series.map((s, j) => {
                  const v = s.values[i] || 0; const h = Math.max(v > 0 ? 3 : 0, H - yv(v)); const r = Math.min(4, bw / 2, h);
                  const bx = x0 + j * (bw + gap);
                  return v > 0
                    ? <path key={s.name} d={`M${bx},${H} V${H - h + r} q0,${-r} ${r},${-r} h${bw - 2 * r} q${r},0 ${r},${r} V${H} Z`} style={{ fill: s.color }} />
                    : <rect key={s.name} x={bx} y={H - 2} width={bw} height="2" rx="1" className="ch-zero" />;
                })}
                {marks && <line x1={x0 - 3} x2={x0 + group + 3} y1={yv(marks.values[i] || 0)} y2={yv(marks.values[i] || 0)} className="ch-mark" />}
                {(i % step === 0 || i === at) && <text x={L + slot * i + slot / 2} y={H + 19} textAnchor="middle" className={i === at ? 'on' : ''}>{lb}</text>}
                <rect x={L + slot * i} y="0" width={slot} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
        {hover != null && <Tip x={L + slot * hover + slot / 2} w={W0} title={labels[hover]} rows={[...series.map((s) => ({ name: s.name, color: s.color, value: format(s.values[hover] || 0) })), ...(marks ? [{ name: marks.name, color: 'var(--st-ink-2)', dashed: true, value: format(marks.values[hover] || 0) }] : [])]} />}
      </div>
      <Legend series={[...series, ...(marks ? [{ name: marks.name, color: 'var(--st-ink-2)', dashed: true }] : [])]} note={note} />
    </div>
  );
}
