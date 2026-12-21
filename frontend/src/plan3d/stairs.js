// Лестницы «План → 3D»: раскладка ступеней по высоте этажа, контуры для плана, 3D и выреза в перекрытии.
// Координаты плана в метрах, ось Y вверх. Лестница стоит на своём этаже и ведёт на этаж выше
// (с последнего этажа — на кровлю). Без зависимостей от three.js — работает и в Node.

import { polygonArea } from './rooms.js';

export const STAIR_TYPES = [
  { id: 'straight', label: 'Прямая', hint: 'Один марш' },
  { id: 'l', label: 'Г-образная', hint: 'Два марша с площадкой и поворотом на 90°' },
  { id: 'u', label: 'П-образная', hint: 'Два марша с площадкой и разворотом на 180°' },
  { id: 'spiral', label: 'Винтовая', hint: 'Ступени вокруг стойки' },
];

export const STAIR_DEFAULTS = { type: 'straight', width: 1, tread: 0.28, turn: 'right', angle: 90, gap: 0.1 };

// Подступёнок 150–200 мм, удобный — около 170 мм (СП РК / СНиП «Лестницы»: удобная лестница 2h + b ≈ 600–640 мм)
export const RISER = { min: 0.15, max: 0.2, best: 0.17 };
const COLUMN_R = 0.1; // стойка винтовой лестницы
const LANDING_T = 0.2; // толщина площадки
const FLIGHT_T = 0.15; // толщина плиты марша под ступенями
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Сколько подступёнков на высоту этажа: высота подступёнка в пределах 150–200 мм. */
export function risersFor(height) {
  const h = Math.max(0.6, Number(height) || 3);
  let n = Math.max(3, Math.round(h / RISER.best));
  if (h / n > RISER.max) n = Math.ceil(h / RISER.max);
  if (h / n < RISER.min) n = Math.max(3, Math.floor(h / RISER.min));
  return Math.min(n, 90);
}

/** Удобство шага: 2 × подступёнок + проступь, норма 600–640 мм. */
export const stepRule = (riser, tread) => r3(2 * riser + tread);

function frame(stair) {
  const a = ((Number(stair.angle) || 0) * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  // s — вдоль подъёма первого марша, l — влево от него
  return (s, l) => ({ x: r3(stair.x + ux * s - uy * l), y: r3(stair.y + uy * s + ux * l) });
}

const rect = (P, s0, s1, l0, l1) => [P(s0, l0), P(s1, l0), P(s1, l1), P(s0, l1)];

function arcPoly(cx, cy, r0, r1, a0, a1, segments) {
  const pts = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = a0 + ((a1 - a0) * i) / segments;
    pts.push({ x: r3(cx + r1 * Math.cos(a)), y: r3(cy + r1 * Math.sin(a)) });
  }
  for (let i = segments; i >= 0; i -= 1) {
    const a = a0 + ((a1 - a0) * i) / segments;
    pts.push({ x: r3(cx + r0 * Math.cos(a)), y: r3(cy + r0 * Math.sin(a)) });
  }
  return pts;
}

/**
 * Раскладка лестницы на высоту этажа.
 * @returns {{ risers:number, riser:number, treads:number, tread:number, rule:number,
 *   parts: Array<{kind:'step'|'landing', poly:Array<{x,y}>, top:number, bottom:number}>,
 *   footprint: Array<Array<{x,y}>>, walk: Array<{x,y}>, flights: number[], flightLengths: number[],
 *   walkLength:number, planArea:number, concrete:number|null, railing:number, column:null|{x,y,r} }}
 */
export function stairLayout(stair, height) {
  const st = { ...STAIR_DEFAULTS, ...stair };
  const H = Math.max(0.6, Number(height) || 3);
  const n = risersFor(H);
  const riser = H / n;
  const t = st.tread;
  const w = st.width;
  const side = st.turn === 'left' ? 1 : -1;
  const P = frame(st);
  const parts = [];
  const footprint = [];
  let walk = [];
  let flights = [];
  const step = (poly, k) => {
    const top = r3((k + 1) * riser);
    parts.push({ kind: 'step', poly, top, bottom: r3(Math.max(0, top - riser - 0.18)) });
  };
  const landing = (poly, k) => {
    const top = r3((k + 1) * riser);
    parts.push({ kind: 'landing', poly, top, bottom: r3(Math.max(0, top - LANDING_T)) });
  };

  if (st.type === 'spiral') {
    const R = COLUMN_R + w;
    const rw = COLUMN_R + w * 0.6; // линия хода
    const dir = st.turn === 'left' ? 1 : -1;
    const a0 = ((Number(st.angle) || 0) * Math.PI) / 180;
    const da = t / rw;
    const T = n - 1;
    for (let k = 0; k < T; k += 1) {
      const top = r3((k + 1) * riser);
      const from = a0 + dir * k * da;
      const to = a0 + dir * (k + 1) * da;
      parts.push({ kind: 'step', poly: arcPoly(st.x, st.y, COLUMN_R, R, from, to, 4), top, bottom: r3(Math.max(0, top - 0.05)) });
    }
    const circle = [];
    for (let i = 0; i < 32; i += 1) {
      const a = (i / 32) * Math.PI * 2;
      circle.push({ x: r3(st.x + (R + 0.05) * Math.cos(a)), y: r3(st.y + (R + 0.05) * Math.sin(a)) });
    }
    footprint.push(circle);
    const segs = Math.max(2, Math.ceil(T * 2));
    walk = Array.from({ length: segs + 1 }, (_, i) => {
      const a = a0 + (dir * T * da * i) / segs;
      return { x: r3(st.x + rw * Math.cos(a)), y: r3(st.y + rw * Math.sin(a)) };
    });
    flights = [T];
    const walkLength = T * t;
    return {
      type: st.type, risers: n, riser: r3(riser), treads: T, tread: t, rule: stepRule(riser, t), parts, footprint, walk,
      flights, flightLengths: [r3(walkLength)], walkLength: r3(walkLength), turns: r3((T * da) / (2 * Math.PI)),
      planArea: r3(Math.PI * R * R), concrete: null, railing: r3(Math.hypot(T * da * R, H)), column: { x: st.x, y: st.y, r: COLUMN_R, h: r3(H) },
    };
  }

  if (st.type === 'straight') {
    const T = n - 1;
    for (let k = 0; k < T; k += 1) step(rect(P, k * t, (k + 1) * t, -w / 2, w / 2), k);
    footprint.push(rect(P, 0, T * t, -w / 2, w / 2));
    walk = [P(0, 0), P(T * t, 0)];
    flights = [T];
  } else if (st.type === 'l') {
    const a = Math.ceil((n - 2) / 2);
    const b = n - 2 - a;
    for (let k = 0; k < a; k += 1) step(rect(P, k * t, (k + 1) * t, -w / 2, w / 2), k);
    landing(rect(P, a * t, a * t + w, -w / 2, w / 2), a);
    // второй марш уходит вбок от площадки: s2 — вдоль него, l2 — поперёк (вдоль первого марша)
    const Q = (s2, l2) => P(a * t + w / 2 + l2, side * (w / 2 + s2));
    for (let j = 0; j < b; j += 1) step([Q(j * t, -w / 2), Q((j + 1) * t, -w / 2), Q((j + 1) * t, w / 2), Q(j * t, w / 2)], a + 1 + j);
    footprint.push(rect(P, 0, a * t + w, -w / 2, w / 2));
    if (b > 0) footprint.push([Q(0, -w / 2), Q(b * t, -w / 2), Q(b * t, w / 2), Q(0, w / 2)]);
    walk = [P(0, 0), P(a * t + w / 2, 0), Q(b * t, 0)];
    flights = [a, b];
  } else {
    // П-образная: второй марш идёт обратно рядом с первым, между маршами просвет
    const a = Math.ceil((n - 2) / 2);
    const b = n - 2 - a;
    const g = st.gap;
    const c2 = side * (w + g);
    for (let k = 0; k < a; k += 1) step(rect(P, k * t, (k + 1) * t, -w / 2, w / 2), k);
    const l0 = side > 0 ? -w / 2 : -(w / 2 + g + w);
    const l1 = side > 0 ? w / 2 + g + w : w / 2;
    landing(rect(P, a * t, a * t + w, l0, l1), a);
    for (let j = 0; j < b; j += 1) step(rect(P, (a - j - 1) * t, (a - j) * t, c2 - w / 2, c2 + w / 2), a + 1 + j);
    footprint.push(rect(P, 0, a * t + w, l0, l1));
    walk = [P(0, 0), P(a * t + w / 2, 0), P(a * t + w / 2, c2), P((a - b) * t, c2)];
    flights = [a, b];
  }

  const treads = flights.reduce((s, x) => s + x, 0);
  const flightLengths = flights.map((k) => r3(k * t));
  const planArea = footprint.reduce((s, p) => s + Math.abs(polygonArea(p)), 0);
  // монолит: треугольники ступеней + плита марша по уклону + площадки
  const slope = flights.reduce((s, k) => s + Math.hypot(k * t, k * riser), 0);
  const landings = parts.filter((p) => p.kind === 'landing').reduce((s, p) => s + Math.abs(polygonArea(p.poly)), 0);
  const concrete = w * (treads * t * riser / 2 + slope * FLIGHT_T) + landings * LANDING_T;
  const walkLength = walk.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - walk[i].x, p.y - walk[i].y), 0);
  return {
    type: st.type, risers: n, riser: r3(riser), treads, tread: t, rule: stepRule(riser, t), parts, footprint, walk, flights, flightLengths,
    walkLength: r3(walkLength), turns: 0, planArea: r3(planArea), concrete: r3(concrete),
    railing: r3(slope + (st.type === 'straight' ? 0 : st.type === 'l' ? w : 2 * w + st.gap)), column: null,
  };
}

/** Точка внутри многоугольника (луч по X). */
export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Попадает ли точка плана в лестницу. */
export const stairHit = (stair, height, p) => stairLayout(stair, height).footprint.some((poly) => pointInPolygon(p, poly));

/** Проём в перекрытии как многоугольник (прямоугольник по осям плана). */
export const voidPoly = (v) => [{ x: v.x0, y: v.y0 }, { x: v.x1, y: v.y0 }, { x: v.x1, y: v.y1 }, { x: v.x0, y: v.y1 }];

/** Вырезы в перекрытии над этажом: лестницы этажа (они ведут наверх) и проёмы, которые на нём начерчены. */
export function slabHoles(floor, height) {
  const holes = [];
  for (const s of floor.stairs || []) holes.push(...stairLayout(s, height).footprint);
  for (const v of floor.voids || []) holes.push(voidPoly(v));
  return holes;
}
