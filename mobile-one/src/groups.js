// Раздел «Все модули»: по каким делам сгруппированы модули и какого цвета карточка у каждого.
const key = (id) => id.replace(/^[a-z]+-/, '');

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

/** Цвета карточек по кругу: соседние всегда разные. Сами градиенты — .t-* в app.css */
export const TONES = ['orange', 'green', 'violet', 'sky', 'rose', 'amber', 'blue', 'teal', 'pink'];
/** Цвет каждой карточки раздела: порядок сквозной, через все группы роли и общие инструменты */
export function toneMap(roleId, cards, extra = []) {
  return new Map([...groupCards(roleId, cards).flatMap((g) => g.cards), ...extra].map((c, i) => [c.id, TONES[i % TONES.length]]));
}
