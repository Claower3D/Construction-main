import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM_TYPES, STYLES, SCOPE, SHOTS, scopeFor, roughPerimeter, roomGeometry, estimateParts, sumEstimates,
  budgetVerdict, defaultName, missing, briefText, EMPTY_PROJECT,
} from './redesign.js';

test('справочники: уникальные id, у стилей пять цветов палитры', () => {
  for (const list of [ROOM_TYPES, STYLES, SCOPE, SHOTS]) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  }
  for (const s of STYLES) {
    assert.equal(s.palette.length, 5, s.id);
    for (const c of s.palette) assert.match(c, /^#[0-9a-f]{6}$/);
  }
  assert.equal(SHOTS.filter((s) => s.required).length, 1);
});

test('сантехника предлагается только в ванной и на кухне', () => {
  assert.ok(scopeFor('bathroom').some((s) => s.id === 'plumbing'));
  assert.ok(scopeFor('kitchen').some((s) => s.id === 'plumbing'));
  assert.ok(!scopeFor('living').some((s) => s.id === 'plumbing'));
  assert.ok(!scopeFor('office').some((s) => s.id === 'plumbing'));
});

test('примерный периметр: комната 4×4,5 м (18 м²) — около 17–18 м', () => {
  const p = roughPerimeter(18);
  assert.ok(p >= 17 && p <= 18.5, String(p));
  assert.equal(roughPerimeter(0), 0);
  assert.equal(roughPerimeter('abc'), 0);
});

test('размеры комнаты: свой периметр важнее примерного, высота по умолчанию 2,7', () => {
  assert.deepEqual(roomGeometry({ area: '18', perimeter: '17', height: '', roomType: 'living' }), { area: 18, perimeter: 17, height: 2.7, doors: 1, windows: 1, inner: 0 });
  const g = roomGeometry({ area: '4,5', perimeter: '', height: '2.5', roomType: 'bathroom' });
  assert.equal(g.area, 4.5);
  assert.equal(g.perimeter, roughPerimeter(4.5));
  assert.equal(g.windows, 0);
});

test('части расчёта: мебель и декор не считаются, ванная — плитка и гидроизоляция', () => {
  const living = estimateParts({ roomType: 'living', scope: ['walls', 'floor', 'furniture', 'decor', 'plumbing'] });
  assert.deepEqual(living.map((p) => p.part), ['wall_finish', 'floors']); // сантехники в гостиной нет
  assert.deepEqual(living[0].params, {});
  const bath = estimateParts({ roomType: 'bathroom', scope: ['walls', 'floor', 'plumbing'] });
  assert.deepEqual(bath.find((p) => p.scope === 'walls').params, { finish: 2 });
  assert.deepEqual(bath.find((p) => p.scope === 'floor').params, { cover: 1, waterproof: 1 });
  assert.deepEqual(bath.find((p) => p.scope === 'plumbing').params, {});
  const kitchen = estimateParts({ roomType: 'kitchen', scope: ['plumbing'] });
  assert.equal(kitchen[0].params.bath, 0);
  assert.equal(kitchen[0].params.sink, 1);
});

test('сумма по частям складывается по сценариям', () => {
  const parts = [{ scope: 'walls', part: 'wall_finish' }, { scope: 'floor', part: 'floors' }];
  const res = [
    { scenarios: [{ id: 'eco', total: 200000 }, { id: 'std', total: 480000 }, { id: 'prem', total: 490000 }] },
    { scenarios: [{ id: 'eco', total: 110000.4 }, { id: 'std', total: 230000 }, { id: 'prem', total: 310000 }] },
  ];
  const t = sumEstimates(parts, res);
  assert.equal(t.eco, 310000);
  assert.equal(t.std, 710000);
  assert.equal(t.prem, 800000);
  assert.equal(t.parts.length, 2);
  assert.deepEqual(sumEstimates([{ scope: 'walls' }], [null]), { eco: 0, std: 0, prem: 0, parts: [{ scope: 'walls', eco: 0, std: 0, prem: 0 }] });
});

test('бюджет: выбирается самый дорогой подходящий вариант, остаток — на мебель', () => {
  const totals = { eco: 310000, std: 710000, prem: 800000 };
  const a = budgetVerdict('1 000 000', totals, true);
  assert.equal(a.fit, 'prem');
  assert.equal(a.left, 200000);
  assert.match(a.text, /Премиум/);
  assert.match(a.text, /На мебель и декор остаётся 200\s000 ₸/);
  const b = budgetVerdict(750000, totals, false);
  assert.equal(b.fit, 'std');
  assert.equal(b.left, 40000);
  const c = budgetVerdict(300000, totals, true);
  assert.equal(c.fit, null);
  assert.equal(c.short, 10000);
  assert.match(c.text, /не хватает 10\s000 ₸/);
  assert.equal(budgetVerdict(0, totals, true).fit, null);
  assert.equal(budgetVerdict(500000, null, true), null);
  assert.equal(budgetVerdict(500000, { eco: 0, std: 0, prem: 0 }, true), null);
});

test('чего не хватает для сохранения', () => {
  assert.equal(missing(EMPTY_PROJECT, 0).length, 4); // фото, тип, площадь, стиль
  const ok = { ...EMPTY_PROJECT, roomType: 'living', area: '18', style: 'scandi' };
  assert.deepEqual(missing(ok, 1), []);
  assert.deepEqual(missing({ ...ok, scope: [] }, 1), ['отметьте, что меняем']);
  assert.equal(missing({ ...ok, height: '1.5' }, 1).length, 1);
  assert.equal(missing({ ...ok, area: '5000' }, 1).length, 1);
});

test('название и текст задания', () => {
  assert.equal(defaultName({ roomType: 'living', area: '18.5' }), 'Гостиная, 18,5 м²');
  assert.equal(defaultName({ roomType: '', area: '' }), 'Помещение');
  const text = briefText({ roomType: 'bedroom', area: '14', height: '2.7', city: 'Караганда', style: 'japandi', scope: ['walls', 'furniture'], budget: '1500000', furnitureInBudget: true, wishes: ' Тёплый свет ' });
  assert.match(text, /спальня, 14 м², потолок 2,7 м, Караганда/);
  assert.match(text, /Стиль: джапанди/);
  assert.match(text, /Меняем: стены, мебель\./);
  assert.match(text, /Бюджет: 1\s500\s000 ₸, включая мебель и декор/);
  assert.match(text, /Пожелания: Тёплый свет$/);
});
