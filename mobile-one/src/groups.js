// Раздел «Все модули»: по каким делам сгруппированы модули и какое фото у каждого.
const key = (id) => id.replace(/^[a-z]+-/, '');
const L = '/assets/landing/';

const GROUPS = {
  customer: [['Посчитать', 'estimate redesign volume'], ['Купить и арендовать', 'materials equipment catalog'], ['Проверить', 'scan inspect engineering'], ['Вести стройку', 'vip orders calendar wallet profile']],
  executor: [['Найти работу', 'feed works calendar vip'], ['Посчитать', 'estimate soil engineering'], ['Купить и арендовать', 'materials equipment catalog'], ['Проверить', 'scan inspect'], ['Мои дела', 'wallet profile']],
  engineer: [['На объекте', 'requests scan objects calendar'], ['За столом', 'plan ai main expenses']],
  builder: [['Вести стройку', 'schedule objects create docs'], ['Посчитать и проверить', 'wbs audit'], ['Подрядчики', 'lots contractors']],
};

/** Модули роли по группам. Новый модуль, которого нет в списке, не теряется — попадает в «Ещё» */
export function groupCards(roleId, cards) {
  const plan = GROUPS[roleId];
  if (!plan) return [{ title: '', cards }];
  const left = new Set(cards);
  const out = plan.map(([title, keys]) => {
    const list = keys.split(' ').map((k) => cards.find((c) => key(c.id) === k)).filter(Boolean);
    list.forEach((c) => left.delete(c));
    return { title, cards: list };
  }).filter((g) => g.cards.length);
  if (left.size) out.push({ title: 'Ещё', cards: [...left] });
  return out;
}

const PHOTO = {
  materials: 'mk-materials', equipment: 'mk-equipment', estimate: 'feat-docs', redesign: 'cat-interior', inspect: 'cat-special', scan: 'cat-wall_finish', vip: 'hero-site',
  engineering: 'cat-hvac', orders: 'mk-crews', wallet: 'cat-windows', catalog: 'cat-roof', volume: 'geo-excavator', soil: 'geo-excavator', calendar: 'cat-facade', profile: 'cat-other',
  feed: 'budget-building', works: 'cat-concrete',
  'ing-main': 'cat-automation', 'ing-requests': 'cat-other', 'ing-plan': 'cat-stairs', 'ing-objects': 'cat-metal', 'ing-ai': 'feat-docs', 'ing-expenses': 'cat-windows',
  'b-schedule': 'hero-site', 'b-objects': 'cat-facade', 'b-create': 'cat-foundation', 'b-wbs': 'cat-design', 'b-audit': 'cat-special', 'b-lots': 'mk-equipment', 'b-docs': 'cat-stairs', 'b-contractors': 'mk-crews',
  'comp-tree': 'cat-ceilings', 'comp-profile': 'cat-interior', 'comp-employees': 'mk-crews', 'comp-stats': 'feat-docs',
  'mgr-crm': 'budget-building', 'mgr-reports': 'feat-docs',
  'adm-tree': 'cat-ceilings', 'adm-prices': 'mk-materials', 'adm-moderation': 'cat-electric', 'adm-regions': 'cat-roads', 'adm-audit': 'cat-automation', 'adm-kpi': 'cat-metal', 'adm-analytics': 'cat-landscaping', 'adm-disputes': 'cat-demolition', 'adm-contracts': 'budget-building', 'adm-documents': 'feat-docs',
  'an-home': 'feat-docs', 'an-queue': 'cat-other', 'an-leads': 'cat-windows', 'an-money': 'cat-interior', 'an-materials': 'mk-materials', 'an-hours': 'mk-equipment',
  'x-calc': 'cat-plumbing', 'x-lidar': 'cat-wood', 'x-prices': 'cat-floors',
};
export const photoOf = (id) => `${L}${PHOTO[id] || PHOTO[key(id)] || 'app-site'}.webp`;
