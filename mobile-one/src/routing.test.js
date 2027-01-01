import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, ROLE_CARDS, ROUTABLE_ROLES, DEFAULT_TOOL, roleAccess, toolSlug } from '../../frontend/src/components/dashRoles.js';
import { stripCityPrefix } from '../../frontend/src/utils/cityUrl.js';
import { createRouting } from './routing.js';
import { readFileSync } from 'node:fs';
import { groupCards, toneMap } from './groups.js';
import { serverUrl, safeName } from './native.js';

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8');
const EXTRA_CARDS = [{ id: 'x-calc', path: '/calc', title: 'Инженерный калькулятор', desc: '' }];
const R = createRouting({ ROLES, ROLE_CARDS, ROUTABLE_ROLES, DEFAULT_TOOL, roleAccess, toolSlug, LEGAL_PATHS: { '/terms': 'terms' }, stripCityPrefix, EXTRA_CARDS });
const U = (role, o = {}) => ({ id: role, role, ...o });
const ids = (u) => R.rolesOf(u).map((r) => r.id).sort().join();

test('каждый модуль каждой роли открывается по своему адресу и находит сам себя', () => {
  for (const role of ROLES) for (const card of ROLE_CARDS[role.id]) {
    const hit = R.parsePath(R.pathFor(role.id, card), U('admin'));
    assert.deepEqual([hit.view, hit.role, hit.card?.id], ['tool', role.id, card.id]);
  }
});
test('роли: админ — все восемь, тестировщик — все, кроме админки, остальные — только своя', () => {
  assert.equal(R.rolesOf(U('admin')).length, ROLES.length);
  assert.ok(!ids(U('tester')).includes('admin') && R.rolesOf(U('tester')).length === ROLES.length - 1);
  for (const r of ['customer', 'executor', 'engineer', 'manager', 'company', 'analyst']) assert.equal(ids(U(r)), r);
  assert.equal(ids(U('crm')), 'manager');
  assert.equal(ids(null), 'customer');
  assert.ok(!ids(U('executor', { observer: true })).includes('manager'));
});
test('чужой модуль по ссылке не открывается', () => {
  for (const r of ['customer', 'executor', 'engineer', 'manager', 'company', 'analyst', 'tester']) assert.equal(R.parsePath('/admin/prices', U(r)).view, 'home');
  assert.equal(R.parsePath('/manager/crm', U('customer')).view, 'home');
  assert.equal(R.parsePath('/customer/builder-schedule', U('customer')).view, 'home');
});
test('короткие адреса сайта и адреса с городом', () => {
  assert.equal(R.parsePath('/materials', U('executor')).card.id, 'e-materials');
  assert.equal(R.parsePath('/orders', U('manager')).card.id, 'c-orders');
  assert.equal(R.parsePath('/astana/calc', null).card.id, 'x-calc');
  assert.equal(R.parsePath('/terms', null).doc, 'terms');
  assert.equal(R.parsePath('/нет-такого', null).view, 'home');
});
test('без входа открыты только публичные модули', () => {
  const open = ROLE_CARDS.customer.filter((c) => R.mayOpenCard(null, c)).map((c) => c.id);
  assert.deepEqual(open.sort(), ['c-catalog', 'c-engineering', 'c-equipment', 'c-materials']);
});
test('поиск: сначала по названию, ё и е одинаковы', () => {
  assert.equal(R.searchModules(U('customer'), 'объемы')[0].card.id, 'c-volume');
  assert.equal(R.searchModules(U('customer'), 'материалы')[0].card.id, 'c-materials');
  assert.ok(R.searchModules(U('customer'), 'прайсы').every((m) => m.role?.id !== 'admin'));
});
test('запросы к серверу уходят на сервер, чужие не трогаем', () => {
  const h = 'https://s.kz', o = 'https://localhost';
  assert.equal(serverUrl('/api/v1/x?a=1', o, h), 'https://s.kz/api/v1/x?a=1');
  assert.equal(serverUrl('https://localhost/uploads/1.jpg', o, h), 'https://s.kz/uploads/1.jpg');
  assert.equal(serverUrl('/models/a.onnx', o, h), '/models/a.onnx');
  assert.equal(serverUrl('https://2gis.kz/api/x', o, h), 'https://2gis.kz/api/x');
  assert.equal(safeName('Смета: дом/2.xlsx'), 'Смета дом 2.xlsx');
});
test('в «Всех модулях» ни один модуль не потерян, не повторён и соседние карточки разного цвета', () => {
  for (const role of ROLES) {
    const all = ROLE_CARDS[role.id];
    const shown = groupCards(role.id, all).flatMap((g) => g.cards);
    assert.equal(new Set(shown).size, all.length); assert.equal(shown.length, all.length);
    assert.ok(!groupCards(role.id, all).some((g) => g.title === 'Ещё'), role.id);
    const tones = [...toneMap(role.id, all, EXTRA_CARDS).values()];
    assert.equal(tones.length, all.length + EXTRA_CARDS.length);
    tones.forEach((t, n) => { assert.ok(css.includes(`.t-${t} {`), t); for (const d of [1, 2, 3]) assert.notEqual(t, tones[n + d]); });
  }
});
