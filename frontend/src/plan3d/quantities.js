// Ведомость объёмов по модели: стены, проёмы, перекрытия, помещения, лестницы, подвал и котлован.

import { floorHeight, floorLevels, wallJoins, wallLength } from './model.js';
import { buildRooms, polygonArea } from './rooms.js';
import { pointInPolygon, stairLayout, slabHoles, STAIR_TYPES } from './stairs.js';

const r2 = (v) => Math.round(v * 100) / 100;

/** Длина стены для объёма: у примыкания к середине другой стены вычитаем полтолщины той стены. */
export function effectiveLength(wall, joins) {
  let len = wallLength(wall);
  const j = joins.get(wall.id);
  if (j?.a?.kind === 'tee') len -= j.a.t / 2;
  if (j?.b?.kind === 'tee') len -= j.b.t / 2;
  return Math.max(0, len);
}

const STAIR_NAME = Object.fromEntries(STAIR_TYPES.map((t) => [t.id, t.label]));

/** Лестницы этажа: ступени, подступёнок, длина маршей, площадь в плане, бетон, ограждение. */
export function stairQuantities(floor, height) {
  return (floor.stairs || []).map((s, i) => {
    const lay = stairLayout(s, height);
    return {
      n: i + 1, id: s.id, type: s.type, typeName: STAIR_NAME[s.type] || s.type, width: s.width,
      risers: lay.risers, riser: lay.riser, treads: lay.treads, tread: lay.tread, rule: lay.rule,
      flights: lay.flights, flightLengths: lay.flightLengths, walkLength: lay.walkLength,
      planArea: r2(lay.planArea), concrete: lay.concrete === null ? null : r2(lay.concrete), railing: r2(lay.railing),
    };
  });
}

/** Площадь вырезов в перекрытии над этажом, которые попадают в его плиту. */
export function holesArea(floor, height) {
  const { outlines } = buildRooms(floor.walls);
  return slabHoles(floor, height)
    .filter((h) => outlines.some((o) => h.every((p) => pointInPolygon(p, o))))
    .reduce((sum, h) => sum + Math.abs(polygonArea(h)), 0);
}

export function floorQuantities(floor, wallHeight) {
  const joins = wallJoins(floor.walls);
  const groups = new Map();
  let wallFootprint = 0;
  for (const w of floor.walls) {
    const len = effectiveLength(w, joins);
    const g = groups.get(w.t) || { t: w.t, length: 0, gross: 0, openings: 0 };
    g.length += len;
    g.gross += len * wallHeight;
    groups.set(w.t, g);
    wallFootprint += len * w.t;
  }
  const byId = new Map(floor.walls.map((w) => [w.id, w]));
  let doors = 0;
  let windows = 0;
  for (const o of floor.openings) {
    const w = byId.get(o.wallId);
    if (!w) continue;
    const h = Math.max(0, Math.min(o.h, wallHeight - o.sill));
    groups.get(w.t).openings += o.w * h;
    if (o.type === 'window') windows += 1; else doors += 1;
  }
  const walls = [...groups.values()].sort((a, b) => b.t - a.t).map((g) => {
    const net = Math.max(0, g.gross - g.openings);
    return { t: g.t, length: r2(g.length), gross: r2(g.gross), openings: r2(g.openings), net: r2(net), volume: r2(net * g.t) };
  });

  const { rooms, footprint, closed } = buildRooms(floor.walls);
  return {
    walls,
    wallLength: r2(walls.reduce((s, g) => s + g.length, 0)),
    wallArea: r2(walls.reduce((s, g) => s + g.net, 0)),
    wallVolume: r2(walls.reduce((s, g) => s + g.volume, 0)),
    wallFootprint: r2(wallFootprint),
    doors,
    windows,
    rooms: rooms.map((r, i) => ({ n: i + 1, area: r2(r.area), netArea: r2(r.netArea), perimeter: r2(r.perimeter), center: r.center, polygon: r.polygon })),
    roomsNetArea: r2(rooms.reduce((s, r) => s + r.netArea, 0)),
    // площадь перекрытия — по наружному контуру стен
    slabArea: closed ? r2(footprint) : 0,
    closed,
  };
}

export function projectQuantities(project) {
  const levels = floorLevels(project);
  const floors = project.floors.map((f, i) => {
    const lv = levels[i];
    return {
      id: f.id, name: f.name, kind: f.kind || 'floor', base: lv.base, height: r2(lv.height), wallHeight: r2(lv.wallHeight),
      ...floorQuantities(f, lv.wallHeight),
      stairs: stairQuantities(f, lv.height),
      holesArea: r2(holesArea(f, lv.height)),
    };
  });
  // плита под каждым этажом (нижнюю можно отключить) и покрытие над последним; вырезы под лестницы и шахты вычитаются
  const slabs = [];
  floors.forEach((f, i) => {
    if (i === 0) {
      if (project.groundSlab) slabs.push({ name: f.kind === 'basement' ? `Плита пола: ${f.name}` : 'Плита пола 1 этажа', area: f.slabArea, holes: 0 });
    } else {
      const below = floors[i - 1];
      slabs.push({ name: below.kind === 'basement' && f.kind !== 'basement' ? `Перекрытие над подвалом (${below.name})` : `Перекрытие над этажом «${below.name}»`, area: r2(Math.max(0, below.slabArea - below.holesArea)), holes: below.holesArea });
      // подвал меньше дома: остальная часть пола первого этажа лежит на грунте
      if (project.groundSlab && below.kind === 'basement' && f.kind !== 'basement' && f.slabArea - below.slabArea > 0.5) {
        slabs.push({ name: `Плита пола по грунту вне подвала: ${f.name}`, area: r2(f.slabArea - below.slabArea), holes: 0 });
      }
    }
  });
  if (floors.length) {
    const top = floors[floors.length - 1];
    slabs.push({ name: 'Покрытие', area: r2(Math.max(0, top.slabArea - top.holesArea)), holes: top.holesArea });
  }
  const slabArea = slabs.reduce((s, x) => s + x.area, 0);
  const sum = (k) => r2(floors.reduce((s, f) => s + f[k], 0));
  const stairs = floors.flatMap((f) => f.stairs.map((s) => ({ ...s, floor: f.name })));
  const basements = floors.filter((f) => f.kind === 'basement');
  const depth = basements.reduce((s, f) => s + f.height, 0);
  // котлован под подвал: по наружному контуру нижнего этажа на глубину подвала и плиты пола, без откосов и рабочей зоны
  const lowest = floors[0];
  const pit = basements.length && lowest ? r2(lowest.slabArea * (depth + (project.groundSlab ? project.slab : 0))) : 0;
  const wallHeights = [...new Set(floors.map((f) => f.wallHeight))];
  return {
    wallHeight: wallHeights.length === 1 ? wallHeights[0] : r2(Math.max(...wallHeights)),
    wallHeights,
    height: r2(floors.filter((f) => f.kind !== 'basement').reduce((s, f) => s + f.height, 0)),
    depth: r2(depth),
    floors,
    slabs: slabs.map((s) => ({ ...s, volume: r2(s.area * project.slab) })),
    stairs,
    totals: {
      wallLength: sum('wallLength'), wallArea: sum('wallArea'), wallVolume: sum('wallVolume'),
      basementWallVolume: r2(basements.reduce((s, f) => s + f.wallVolume, 0)),
      doors: floors.reduce((s, f) => s + f.doors, 0), windows: floors.reduce((s, f) => s + f.windows, 0),
      roomsNetArea: sum('roomsNetArea'), rooms: floors.reduce((s, f) => s + f.rooms.length, 0),
      slabArea: r2(slabArea), slabVolume: r2(slabArea * project.slab), slabHolesArea: r2(slabs.reduce((s, x) => s + x.holes, 0)),
      stairs: stairs.length, stairTreads: stairs.reduce((s, x) => s + x.treads, 0),
      stairConcrete: r2(stairs.reduce((s, x) => s + (x.concrete || 0), 0)), stairRailing: r2(stairs.reduce((s, x) => s + x.railing, 0)),
      basements: basements.length, pitVolume: pit,
      unclosedFloors: floors.filter((f) => !f.closed).length,
    },
  };
}

/**
 * Размеры этажа в том виде, в каком их принимает «Оценка стоимости»: площадь пола, периметр,
 * длина внутренних перегородок, высота, проёмы. Подобраны так, что площадь стен в смете
 * (периметр + 2 × перегородки) × высота равна сумме периметров всех помещений × высоту —
 * то есть каждая стена внутри здания посчитана с каждой стороны, где есть помещение.
 * Возвращает null, если на этаже нет ни одного замкнутого помещения.
 */
export function estimateGeo(project, floorIndex = 0) {
  const floor = project.floors[Math.min(Math.max(0, floorIndex), project.floors.length - 1)];
  if (!floor) return null;
  const height = Math.max(0.5, floorHeight(project, floor) - project.slab);
  const { rooms, outerLength } = buildRooms(floor.walls);
  if (!rooms.length) return null;
  const area = rooms.reduce((s, r) => s + r.netArea, 0);
  const faces = rooms.reduce((s, r) => s + r.perimeter, 0); // длина всех стен, если идти по каждой комнате изнутри
  const perimeter = Math.min(faces, outerLength > 0 ? outerLength : faces);
  const byId = new Set(floor.walls.map((w) => w.id));
  const ops = floor.openings.filter((o) => byId.has(o.wallId));
  const doors = ops.filter((o) => o.type !== 'window');
  const windows = ops.filter((o) => o.type === 'window');
  const avg = (list, k) => (list.length ? r2(list.reduce((s, o) => s + o[k], 0) / list.length) : 0);
  return {
    area: r2(area), perimeter: r2(perimeter), inner: r2(Math.max(0, (faces - perimeter) / 2)), height: r2(height),
    doors: doors.length, windows: windows.length,
    doorW: avg(doors, 'w'), doorH: avg(doors, 'h'), winW: avg(windows, 'w'), winH: avg(windows, 'h'),
    source: 'plan3d',
  };
}
