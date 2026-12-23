import test from 'node:test';
import assert from 'node:assert/strict';
import { calmPath, winterSeason } from './season.js';

test('зимнее оформление включается и выключается по датам', () => {
  const at = (s) => winterSeason(new Date(`${s}T12:00:00`));
  assert.deepEqual(at('2026-11-30'), { snow: false, garland: false });
  assert.deepEqual(at('2026-12-01'), { snow: true, garland: true });
  assert.deepEqual(at('2027-01-14'), { snow: true, garland: true });
  assert.deepEqual(at('2027-01-15'), { snow: true, garland: false });
  assert.deepEqual(at('2027-02-28'), { snow: true, garland: false });
  assert.deepEqual(at('2027-03-01'), { snow: false, garland: false });
});

test('на камере, дефектах и 3D снег не падает', () => {
  for (const p of ['/customer/scan', '/customer/defects', '/engineer/plan-3d', '/lidar']) assert.ok(calmPath(p), p);
  for (const p of ['/', '/customer/materials', '/manager/crm']) assert.ok(!calmPath(p), p);
});
