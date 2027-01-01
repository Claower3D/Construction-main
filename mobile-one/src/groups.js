// Раздел «Все модули»: по каким делам сгруппированы модули и какое фото у каждого.
const key = (id) => id.replace(/^[a-z]+-/, '');
// откуда фото: c — виды работ, m — техника, p — товары
const DIR = { c: '/assets/categories/cat_', m: '/assets/machinery/', p: '/images/products/' };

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
  materials: 'p:blocks', equipment: 'm:jcb_backhoe_loader', estimate: 'c:design', redesign: 'c:interior', inspect: 'c:special', scan: 'c:wall_finish', vip: 'm:liebherr_tower_crane',
  engineering: 'c:hvac', orders: 'c:foundation', wallet: 'p:tools', catalog: 'c:roof', volume: 'c:earth', soil: 'm:hitachi_excavator', calendar: 'c:facade', profile: 'c:other',
  feed: 'm:concrete_pump', works: 'c:masonry',
  'ing-main': 'c:automation', 'ing-requests': 'c:other', 'ing-plan': 'c:stairs', 'ing-objects': 'c:metal', 'ing-ai': 'c:design', 'ing-expenses': 'p:electric_switches',
  'b-schedule': 'm:liebherr_tower_crane', 'b-objects': 'c:facade', 'b-create': 'c:foundation', 'b-wbs': 'c:design', 'b-audit': 'c:special', 'b-lots': 'm:xcmg_mobile_crane', 'b-docs': 'c:stairs', 'b-contractors': 'c:concrete',
  'comp-tree': 'c:wood', 'comp-profile': 'c:interior', 'comp-employees': 'c:foundation', 'comp-stats': 'c:landscaping',
  'mgr-crm': 'c:windows', 'mgr-reports': 'c:design',
  'adm-tree': 'c:wood', 'adm-prices': 'p:paint', 'adm-moderation': 'c:electric', 'adm-regions': 'c:roads', 'adm-audit': 'c:automation', 'adm-kpi': 'm:bauer_piling_rig', 'adm-analytics': 'c:landscaping', 'adm-disputes': 'c:demolition', 'adm-contracts': 'c:windows', 'adm-documents': 'c:design',
  'an-home': 'c:design', 'an-queue': 'c:other', 'an-leads': 'c:landscaping', 'an-money': 'p:fasteners', 'an-materials': 'p:cement', 'an-hours': 'm:cat_bulldozer',
  'x-calc': 'c:plumbing', 'x-lidar': 'c:ceilings', 'x-prices': 'c:floors',
};
export function photoOf(id) {
  const [dir, name] = (PHOTO[id] || PHOTO[key(id)] || 'c:concrete').split(':');
  return `${DIR[dir]}${name}.jpg`;
}
