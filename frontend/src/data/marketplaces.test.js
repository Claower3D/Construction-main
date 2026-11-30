import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MARKETPLACES,
  REGIONS,
  DELIVERY_CITIES,
  MATERIAL_QUERIES,
  WORLD_CATEGORIES,
  queryFor,
  searchUrl,
  marketplacesFor,
  estimateDelivery,
  quickMarketplaces,
} from './marketplaces.js';

const byId = (id) => MARKETPLACES.find((m) => m.id === id);

test('у каждой площадки есть имя, страна, доставка и рабочий шаблон ссылки', () => {
  const regions = new Set(REGIONS.map(([r]) => r));
  const ids = new Set();
  for (const m of MARKETPLACES) {
    assert.ok(m.id && !ids.has(m.id), `номер площадки должен быть один: ${m.id}`);
    ids.add(m.id);
    assert.ok(m.name && m.flag && m.note, `не заполнена площадка ${m.id}`);
    assert.ok(regions.has(m.region), `неизвестная страна у ${m.id}: ${m.region}`);
    assert.ok(Array.isArray(m.deliveryBase) && m.deliveryBase.length === 2, `нет срока доставки у ${m.id}`);
    const u = m.url('кран шаровый');
    assert.match(u, /^https:\/\//, `ссылка должна быть https: ${m.id}`);
    assert.ok(!/\s/.test(u), `в ссылке не должно быть пробелов: ${m.id} → ${u}`);
    assert.ok(u.includes('%D0%BA%D1%80%D0%B0%D0%BD'), `запрос должен попадать в ссылку: ${m.id} → ${u}`);
  }
  assert.ok(MARKETPLACES.length >= 45, `ожидалось >= 45 площадок, получено ${MARKETPLACES.length}`);
});

test('зарубежной площадке уходит перевод частого материала, своей — как есть', () => {
  assert.equal(queryFor(byId('kaspi'), 'Дверная ручка'), 'Дверная ручка');
  assert.equal(queryFor(byId('homedepot'), 'Дверная ручка'), 'door handle');
  assert.equal(queryFor(byId('obi'), 'дверная ручка'), 'türgriff');
  assert.equal(queryFor(byId('c1688'), 'цемент'), '水泥');
  assert.equal(queryFor(byId('trendyol'), 'плитка керамическая'), 'seramik karo');
  // частичное совпадение
  assert.equal(queryFor(byId('ali'), 'дверная ручка матовая чёрная'), 'door handle');
  assert.equal(queryFor(byId('temu'), 'кран для раковины'), 'kitchen faucet');
  // незнакомый товар уходит как написан
  assert.equal(queryFor(byId('amazon'), 'анкер клиновой 12х100'), 'анкер клиновой 12х100');
});

test('ссылка собирается, пустой запрос ссылки не даёт', () => {
  assert.equal(searchUrl(byId('kaspi'), 'цемент'), 'https://kaspi.kz/shop/search/?text=%D1%86%D0%B5%D0%BC%D0%B5%D0%BD%D1%82');
  assert.equal(searchUrl(byId('amazon'), 'цемент'), 'https://www.amazon.com/s?k=cement');
  assert.equal(searchUrl(byId('kaspi'), '   '), '');
});

test('отбор по странам', () => {
  assert.ok(marketplacesFor(['kz']).every((m) => m.region === 'kz'));
  assert.equal(marketplacesFor([]).length, MARKETPLACES.length);
  assert.ok(marketplacesFor(['kz', 'cn']).length > marketplacesFor(['kz']).length);
  for (const [r] of REGIONS) assert.ok(marketplacesFor([r]).length > 0, `в стране ${r} нет ни одной площадки`);
});

test('у каждого частого материала есть перевод на все языки площадок и категория', () => {
  const langs = [...new Set(MARKETPLACES.map((m) => m.lang))].filter((l) => l !== 'ru');
  const cats = new Set(WORLD_CATEGORIES.map((c) => c.id));
  for (const m of MATERIAL_QUERIES) {
    assert.ok(cats.has(m.cat), `неизвестная категория ${m.cat} у ${m.id}`);
    for (const l of langs) assert.ok(m[l], `нет перевода ${m.id} на ${l}`);
  }
});

test('расчёт сроков доставки по городам и странам', () => {
  assert.ok(DELIVERY_CITIES.length >= 25);
  const kaspiAlmaty = estimateDelivery(byId('kaspi'), 'almaty');
  const kaspiAktau = estimateDelivery(byId('kaspi'), 'aktau');
  const aliAlmaty = estimateDelivery(byId('ali'), 'almaty');
  const temuAlmaty = estimateDelivery(byId('temu'), 'almaty');
  assert.ok(kaspiAlmaty.max < kaspiAktau.max, 'в Алматы Kaspi быстрее, чем в Актау');
  assert.ok(kaspiAlmaty.max < aliAlmaty.min, 'локальный Kaspi быстрее AliExpress');
  assert.equal(kaspiAlmaty.speed, 'fast');
  assert.equal(aliAlmaty.speed, 'slow');
  assert.match(temuAlmaty.label, /\d+–\d+/);
  assert.ok(quickMarketplaces([]).length >= 4);
});
