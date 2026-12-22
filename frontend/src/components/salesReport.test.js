import test from 'node:test';
import assert from 'node:assert/strict';
import { flattenEvents, salesReport } from './salesReport.js';

test('отчёт по продажам: конверсия, средний чек, период, без работ графика и повторов', () => {
  const ev = flattenEvents({
    '2026-11-02': [{ id: 'a', status: 'Успешно', budget: '1 000 000 ₸' }, { id: 'vip-1', status: 'В работе', budget: '9 000 000' }],
    '2026-12-05': [{ id: 'b', status: 'Закрыта', budget: '500 000' }, { id: 'c', status: 'Отказ', budget: '' }, { id: 'a', status: 'Новые' }, { id: 'd', status: 'В работе', budget: 200000 }],
  });
  assert.equal(ev.length, 4);
  const r = salesReport(ev);
  assert.deepEqual([r.total, r.conversion, r.winRate, r.wonSum, r.avg, r.pipeline, r.noBudget], [4, 50, 66.7, 1500000, 750000, 200000, 1]);
  assert.deepEqual(r.months.map((m) => [m.key, m.total, m.won]), [['2026-12', 3, 1], ['2026-11', 1, 1]]);
  assert.equal(salesReport(ev, { from: '2026-12-01' }).total, 3);
  assert.equal(salesReport([]).avg, 0);
});
