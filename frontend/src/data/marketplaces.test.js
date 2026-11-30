import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKETPLACES, REGIONS, MATERIAL_QUERIES, queryFor, searchUrl, marketplacesFor } from './marketplaces.js';

const byId = (id) => MARKETPLACES.find((m) => m.id === id);

test('у каждой площадки есть имя, страна и рабочий шаблон ссылки', () => {
  const regions = new Set(REGIONS.map(([r]) => r));
  const ids = new Set();
  for (const m of MARKETPLACES) {
    assert.ok(m.id && !ids.has(m.id), `номер площадки должен быть один: ${m.id}`);
    ids.add(m.id);
    assert.ok(m.name && m.flag && m.note, `не заполнена площадка ${m.id}`);
    assert.ok(regions.has(m.region), `неизвестная страна у ${m.id}: ${m.region}`);
    const u = m.url('кран шаровый');
    assert.match(u, /^https:\/\//, `ссылка должна быть https: ${m.id}`);
    assert.ok(!/\s/.test(u), `в ссылке не должно быть пробелов: ${m.id} → ${u}`);
    assert.ok(u.includes('%D0%BA%D1%80%D0%B0%D0%BD'), `запрос должен попадать в ссылку: ${m.id} → ${u}`);
  }
  assert.ok(MARKETPLACES.length >= 30);
});

test('зарубежной площадке уходит перевод частого материала, своей — как есть', () => {
  assert.equal(queryFor(byId('kaspi'), 'Дверная ручка'), 'Дверная ручка');
  assert.equal(queryFor(byId('homedepot'), 'Дверная ручка'), 'door handle');
  assert.equal(queryFor(byId('obi'), 'дверная ручка'), 'türgriff');
  assert.equal(queryFor(byId('c1688'), 'цемент'), '水泥');
  assert.equal(queryFor(byId('trendyol'), 'плитка керамическая'), 'seramik karo');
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

test('у каждого частого материала есть перевод на все языки площадок', () => {
  const langs = [...new Set(MARKETPLACES.map((m) => m.lang))].filter((l) => l !== 'ru');
  for (const m of MATERIAL_QUERIES) for (const l of langs) assert.ok(m[l], `нет перевода ${m.id} на ${l}`);
});
