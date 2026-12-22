import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOutbox } from './crmOutbox.js';
import { claimDevice } from './deviceOwner.js';

test('неотправленные правки не теряются при ответе сервера', () => {
  const server = { '2026-12-22': [{ id: 1, title: 'старая' }, { id: 2 }], '2026-12-23': [{ id: 3 }] };
  const out = applyOutbox(server, [{ id: '1', deal: { id: 1, title: 'новая', date: '2026-12-24' } }, { id: '3', del: true }, { id: '9', deal: { id: 9, date: '2026-12-22' } }]);
  assert.deepEqual(out['2026-12-22'].map((e) => e.id), [2, 9]);
  assert.equal(out['2026-12-24'][0].title, 'новая');
  assert.equal(out['2026-12-23'], undefined);
});

test('данные прошлого пользователя убираются, свои остаются', () => {
  const m = new Map([['qazgost_crm_calendar', 'x']]);
  const ls = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  assert.equal(claimDevice({ email: 'a@a.kz' }, ls), false);
  assert.equal(claimDevice({ email: 'a@a.kz' }, ls), false);
  assert.ok(m.has('qazgost_crm_calendar'));
  assert.equal(claimDevice({ email: 'b@b.kz' }, ls), true);
  assert.ok(!m.has('qazgost_crm_calendar'));
  assert.equal(claimDevice(null, ls), false);
});
