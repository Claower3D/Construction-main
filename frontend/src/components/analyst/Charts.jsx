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
 * format — как писать числа; now — номер точки «сейчас»; note — подпись справа в легенде.
 * gap — закрасить штриховкой разрыв между первой линией и пунктирной (отставание от плана).
 */
export function TrendChart({ labels, series, format = (v) => String(Math.round(v)), height = 230, now = -1, note, label, testid, compact = false, gap = false }) {
  const [box, W0] = useWidth();
  const [hover, setHover] = useState(null);
  const id = useRef(`g${Math.random().toString(36).slice(2, 8)}`).current;
  const L = compact ? 4 : 46; const R = 50; const T = 18; const H = height; const W = Math.max(40, W0 - L - R);
  const n = labels.length;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values.filter((v) => v != null))) * 1.04);
  const x = (i) => L + (n > 1 ? (i / (n - 1)) * W : W / 2); const y = (v) => T + (H - T) * (1 - v / max);
  const lines = series.map((s) => ({ ...s, pts: s.values.map((v, i) => (v == null ? null : { x: x(i), y: y(v), v, i })).filter(Boolean) }));
  const step = Math.max(1, Math.ceil(n / (W0 < 520 ? 4 : 7)));
  const at = hover;
  // разрыв между фактом и планом: общий участок двух линий
  const a = lines[0]; const b = lines.find((s) => s.dashed);
  let gapPath = '';
  if (gap && a && b) {
    const idx = a.pts.map((p) => p.i).filter((i) => b.pts.some((q) => q.i === i));
    const fa = a.pts.filter((p) => idx.includes(p.i)); const fb = b.pts.filter((p) => idx.includes(p.i));
    if (fa.length > 1) gapPath = `${smooth(fb)} L${fa[fa.length - 1].x.toFixed(1)},${fa[fa.length - 1].y.toFixed(1)} ${smooth([...fa].reverse()).replace(/^M[^ ]+/, '')} Z`;
  }
  // подписи последних значений: не наезжают друг на друга
  const ends = lines.map((s) => ({ s, p: s.pts[s.pts.length - 1] })).filter((e) => e.p).sort((p, q) => p.p.y - q.p.y);
  ends.forEach((e, i) => { e.y = i > 0 ? Math.max(e.p.y, ends[i - 1].y + 20) : e.p.y; });
  return (
    <div className={`ch${compact ? ' ch--compact' : ''}`} data-testid={testid}>
      <div className="ch-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg width={W0} height={H + (compact ? 6 : 26)} role="img" aria-label={label || series.map((s) => `${s.name}: ${s.values.filter((v) => v != null).map(format).join(', ')}`).join('. ')}>
          <defs>
            {lines.map((s, k) => (
              <React.Fragment key={s.name}>
                <linearGradient id={`${id}-a${k}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" style={{ stopColor: s.color, stopOpacity: 0.42 }} /><stop offset="0.55" style={{ stopColor: s.color, stopOpacity: 0.12 }} /><stop offset="1" style={{ stopColor: s.color, stopOpacity: 0 }} /></linearGradient>
                <linearGradient id={`${id}-s${k}`} gradientUnits="userSpaceOnUse" x1={L} x2={L + W} y1="0" y2="0"><stop offset="0" style={{ stopColor: 'var(--ch-3)' }} /><stop offset="0.55" style={{ stopColor: s.color }} /><stop offset="1" style={{ stopColor: s.color }} /></linearGradient>
              </React.Fragment>
            ))}
            <filter id={`${id}-glow`} x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="6" /></filter>
            <pattern id={`${id}-hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" className="ch-hatch" /></pattern>
          </defs>
          {[1, 0.5, 0].map((k) => (
            <g key={k}><line x1={L} x2={L + W} y1={y(max * k)} y2={y(max * k)} className={`ch-grid${k === 0 ? ' base' : ''}`} />{!compact && <text x={L - 10} y={y(max * k) + 4} textAnchor="end">{format(max * k)}</text>}</g>
          ))}
          {now >= 0 && now < n && now < n - 1 && <line x1={x(now)} x2={x(now)} y1={T} y2={H} className="ch-now" />}
          {gapPath && <g className="ch-fade"><path d={gapPath} className="ch-gap" /><path d={gapPath} fill={`url(#${id}-hatch)`} /></g>}
          {lines.map((s, k) => (s.area && s.pts.length > 1 ? <path key={s.name} className="ch-fade" d={`${smooth(s.pts)} L${s.pts[s.pts.length - 1].x},${H} L${s.pts[0].x},${H} Z`} fill={`url(#${id}-a${k})`} /> : null))}
          {lines.map((s, k) => (s.dashed ? null : <path key={`${s.name}g`} d={smooth(s.pts)} className="ch-glow" style={{ stroke: s.color }} filter={`url(#${id}-glow)`} />))}
          {lines.map((s, k) => (s.dashed
            ? <path key={s.name} d={smooth(s.pts)} className="ch-line dash ch-fade" style={{ stroke: s.color }} />
            : <path key={s.name} d={smooth(s.pts)} pathLength="1" className="ch-line ch-draw" stroke={`url(#${id}-s${k})`} />))}
          {!compact && labels.map((lb, i) => ((i % step === 0 && i < n - step / 2) || i === n - 1 ? <text key={i} x={x(i)} y={H + 19} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{lb}</text> : null))}
          {at == null && ends.map(({ s, p, y: ly }) => (
            <g key={s.name} className="ch-fade">
              <circle cx={p.x} cy={p.y} r={s.dashed ? 3.5 : 5} className="ch-dot" style={{ stroke: s.color }} />
              {!s.dashed && <circle cx={p.x} cy={p.y} r="10" className="ch-halo" style={{ fill: s.color }} />}
              <g transform={`translate(${p.x + 10},${ly - 10})`}><rect width={Math.max(26, format(p.v).length * 7 + 12)} height="20" rx="10" className={`ch-end${s.dashed ? ' dash' : ''}`} style={s.dashed ? { stroke: s.color } : { fill: s.color }} /><text x={Math.max(26, format(p.v).length * 7 + 12) / 2} y="14" textAnchor="middle" className={`ch-end-t${s.dashed ? ' dash' : ''}`}>{format(p.v)}</text></g>
            </g>
          ))}
          {at != null && <line x1={x(at)} x2={x(at)} y1={T} y2={H} className="ch-cursor" />}
          {at != null && lines.map((s) => { const p = s.pts.find((q) => q.i === at); return p ? <g key={s.name}><circle cx={p.x} cy={p.y} r="11" className="ch-halo" style={{ fill: s.color }} /><circle cx={p.x} cy={p.y} r="5" className="ch-dot" style={{ stroke: s.color }} /></g> : null; })}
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
 * marks: { name, values } — отметка над группой (например, план); highlight — номер выделенной группы.
 */
export function ColumnChart({ labels, series, marks, format = (v) => String(Math.round(v)), height = 230, highlight = -1, note, label, testid }) {
  const [box, W0] = useWidth(180);
  const [hover, setHover] = useState(null);
  const id = useRef(`c${Math.random().toString(36).slice(2, 8)}`).current;
  const L = 36; const R = 8; const T = 26; const H = height; const W = Math.max(40, W0 - L - R);
  const n = labels.length; const k = series.length;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values), ...(marks ? marks.values : [])) * 1.05);
  const slot = W / Math.max(1, n); const gapX = 3; const bw = Math.max(4, Math.min(26, (slot * 0.62 - gapX * (k - 1)) / k));
  const group = bw * k + gapX * (k - 1);
  const yv = (v) => T + (H - T) * (1 - v / max);
  const at = hover != null ? hover : highlight;
  const step = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(W / 46))));
  const pill = (bx, h) => { const r = Math.min(bw / 2, h / 2); return `M${bx},${H} V${H - h + r} a${r},${r} 0 0 1 ${r},${-r} h${bw - 2 * r} a${r},${r} 0 0 1 ${r},${r} V${H} Z`; };
  return (
    <div className="ch" data-testid={testid}>
      <div className="ch-box" ref={box} onMouseLeave={() => setHover(null)}>
        <svg width={W0} height={H + 26} role="img" aria-label={label || series.map((s) => `${s.name}: ${labels.map((lb, i) => `${lb} — ${format(s.values[i])}`).join(', ')}`).join('. ')}>
          <defs>
            {series.map((s, j) => <linearGradient key={s.name} id={`${id}-${j}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" style={{ stopColor: s.color, stopOpacity: 1 }} /><stop offset="1" style={{ stopColor: s.color, stopOpacity: 0.45 }} /></linearGradient>)}
            <linearGradient id={`${id}-on`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--ch-1)', stopOpacity: 1 }} /><stop offset="1" style={{ stopColor: 'var(--ch-1)', stopOpacity: 0.55 }} /></linearGradient>
            <filter id={`${id}-glow`} x="-60%" y="-20%" width="220%" height="140%"><feGaussianBlur stdDeviation="7" /></filter>
          </defs>
          {[1, 0.5, 0].map((q) => <g key={q}><line x1={L} x2={L + W} y1={yv(max * q)} y2={yv(max * q)} className={`ch-grid${q === 0 ? ' base' : ''}`} /><text x={L - 8} y={yv(max * q) + 4} textAnchor="end">{format(max * q)}</text></g>)}
          {labels.map((lb, i) => {
            const x0 = L + slot * i + (slot - group) / 2; const on = i === at;
            const top = Math.max(...series.map((s) => s.values[i] || 0));
            return (
              <g key={i} className={`ch-col${on ? ' is-on' : ''}${hover != null && i !== hover ? ' is-dim' : ''}`}>
                {series.map((s, j) => <rect key={`${s.name}t`} x={x0 + j * (bw + gapX)} y={T} width={bw} height={H - T} rx={bw / 2} className="ch-track" />)}
                {series.map((s, j) => {
                  const v = s.values[i] || 0; if (v <= 0) return null;
                  const h = Math.max(bw, H - yv(v)); const bx = x0 + j * (bw + gapX);
                  return (
                    <g key={s.name}>
                      {on && <path d={pill(bx, h)} className="ch-bar-glow" style={{ fill: k === 1 ? 'var(--ch-1)' : s.color }} filter={`url(#${id}-glow)`} />}
                      <path d={pill(bx, h)} className="ch-bar" fill={`url(#${id}-${on && k === 1 ? 'on' : j})`} style={{ animationDelay: `${i * 28}ms` }} />
                    </g>
                  );
                })}
                {marks && (marks.values[i] || 0) > 0 && <g><line x1={x0 - 4} x2={x0 + group + 4} y1={yv(marks.values[i])} y2={yv(marks.values[i])} className="ch-mark" /><circle cx={x0 + group + 4} cy={yv(marks.values[i])} r="2.2" className="ch-mark-dot" /></g>}
                {on && top > 0 && <text x={x0 + group / 2} y={Math.min(yv(top), marks ? yv(marks.values[i] || 0) : H) - 8} textAnchor="middle" className="ch-val">{format(top)}</text>}
                {(i % step === 0 || on) && <text x={L + slot * i + slot / 2} y={H + 19} textAnchor="middle" className={on ? 'on' : ''}>{lb}</text>}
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
