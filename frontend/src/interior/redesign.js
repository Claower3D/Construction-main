// «Редизайн интерьера» — справочники и расчёты шага 1 (без React и без браузера: проверяется node --test).
// Шаг 1: заказчик снимает комнату, выбирает тип помещения, стиль, объём изменений и бюджет.
// Шаги 2–4 (варианты дизайна по фото, материалы-мебель-бригады, бюджет и заявка) добавляются позже.

export const ROOM_TYPES = [
  { id: 'living', title: 'Гостиная' },
  { id: 'bedroom', title: 'Спальня' },
  { id: 'kitchen', title: 'Кухня', wet: true },
  { id: 'bathroom', title: 'Ванная, санузел', wet: true },
  { id: 'kids', title: 'Детская' },
  { id: 'hall', title: 'Прихожая, коридор' },
  { id: 'office', title: 'Офис, кабинет' },
  { id: 'meeting', title: 'Переговорная' },
  { id: 'shop', title: 'Магазин, салон' },
  { id: 'other', title: 'Другое помещение' },
];

// Кадры «скана» комнаты: по ним на шаге 2 строятся варианты дизайна. Обязателен только первый.
export const SHOTS = [
  { id: 'entry', title: 'Общий вид от входа', hint: 'Встаньте в дверях: в кадре пол, потолок и дальняя стена', required: true },
  { id: 'back', title: 'Вид в обратную сторону', hint: 'Из дальнего угла — на вход' },
  { id: 'window', title: 'Стена с окном', hint: 'Днём, без встречного солнца' },
  { id: 'detail', title: 'Что хочется изменить', hint: 'Крупно то, что не нравится' },
];
export const MAX_EXTRA_PHOTOS = 4;

// Палитра — пять цветов от основного к акцентному; материалы — чем стиль обычно собирают.
export const STYLES = [
  { id: 'modern', title: 'Современный', mood: 'Спокойные тона, ровные плоскости, скрытое хранение', palette: ['#f2efe9', '#cfc8bd', '#8a8580', '#3b3d42', '#c08a52'], materials: 'краска, ламинат или инженерная доска, матовые фасады' },
  { id: 'scandi', title: 'Скандинавский', mood: 'Светло и просто: белые стены, светлое дерево, много текстиля', palette: ['#fbfaf7', '#e8e2d6', '#d1b995', '#8fa3a0', '#2f3a3d'], materials: 'белая краска, светлый дуб, лён и шерсть' },
  { id: 'loft', title: 'Лофт', mood: 'Кирпич, бетон и металл; открытые светильники и проводка', palette: ['#b6b2ab', '#8b4a36', '#5b5f63', '#26282b', '#c7a15a'], materials: 'декоративный кирпич, микроцемент, чёрный металл' },
  { id: 'minimal', title: 'Минимализм', mood: 'Ничего лишнего: один-два цвета, встроенная мебель, пустые плоскости', palette: ['#ffffff', '#ecebe8', '#cfcdc9', '#9a9894', '#1f1f1f'], materials: 'гладкая краска, керамогранит большого формата' },
  { id: 'neoclassic', title: 'Неоклассика', mood: 'Симметрия, молдинги и карнизы, благородные приглушённые тона', palette: ['#f3ede2', '#d9cdb8', '#a9a08f', '#4a5560', '#b08d57'], materials: 'молдинги, паркет «ёлочка», латунь' },
  { id: 'japandi', title: 'Джапанди', mood: 'Японская сдержанность и северное тепло: низкая мебель, натуральные фактуры', palette: ['#efe8dc', '#d5c3a5', '#a98f6c', '#6f7466', '#2c2a27'], materials: 'шпон, рейки, рисовая бумага, камень' },
  { id: 'eco', title: 'Эко', mood: 'Дерево, зелень и природные оттенки; минимум пластика', palette: ['#f1efe4', '#cfd6b8', '#93a57a', '#6b5a43', '#2f3b2a'], materials: 'массив, пробка, джут, живые растения' },
  { id: 'hitech', title: 'Хай-тек', mood: 'Стекло, металл и подсветка; техника встроена и на виду', palette: ['#eef1f4', '#b9c2cc', '#6c7783', '#1c2026', '#4fc3ff'], materials: 'стекло, глянец, алюминий, светодиодные линии' },
];

// Что меняем. part — вид работ в расчёте сметы; у мебели и декора расчёта на этом шаге нет.
export const SCOPE = [
  { id: 'walls', title: 'Стены', part: 'wall_finish' },
  { id: 'floor', title: 'Пол', part: 'floors' },
  { id: 'ceiling', title: 'Потолок', part: 'ceilings' },
  { id: 'light', title: 'Свет и розетки', part: 'electric' },
  { id: 'doors', title: 'Двери', part: 'interior' },
  { id: 'plumbing', title: 'Сантехника', part: 'plumbing', wetOnly: true },
  { id: 'furniture', title: 'Мебель', part: null },
  { id: 'decor', title: 'Декор и текстиль', part: null },
];
export const DEFAULT_SCOPE = ['walls', 'floor', 'ceiling', 'light', 'furniture'];

export const BUDGET_PRESETS = [500000, 1000000, 2000000, 3500000, 6000000];
export const SCENARIO_NAMES = { eco: 'Эконом', std: 'Стандарт', prem: 'Премиум' };

const num = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
export const toNum = num;
export const money = (v) => `${Math.round(Number(v) || 0).toLocaleString('ru-RU')} ₸`;

export const roomType = (id) => ROOM_TYPES.find((r) => r.id === id) || null;
export const styleOf = (id) => STYLES.find((s) => s.id === id) || null;
export const isWet = (roomId) => !!(roomType(roomId) && roomType(roomId).wet);

/** Пункты «что меняем», доступные для помещения: сантехника — только там, где есть вода. */
export function scopeFor(roomId) {
  return SCOPE.filter((s) => !s.wetOnly || isWet(roomId));
}

/** Примерный периметр по площади — когда заказчик знает только квадратные метры. */
export function roughPerimeter(area) {
  const a = num(area);
  return a > 0 ? Math.round(4.2 * Math.sqrt(a) * 10) / 10 : 0;
}

/** Размеры комнаты для расчёта сметы. Периметр: свой, а если пусто — примерный по площади. */
export function roomGeometry(p) {
  const area = num(p.area);
  const perimeter = num(p.perimeter) > 0 ? num(p.perimeter) : roughPerimeter(area);
  const height = num(p.height) > 0 ? num(p.height) : 2.7;
  return { area, perimeter, height, doors: 1, windows: p.roomType === 'bathroom' || p.roomType === 'hall' ? 0 : 1, inner: 0 };
}

/**
 * Какие расчёты нужны под выбранный объём: [{ scope, part, params }].
 * В ванной стены и пол — плитка с гидроизоляцией; на кухне сантехника — только мойка.
 */
export function estimateParts(p) {
  const wet = isWet(p.roomType);
  const bath = p.roomType === 'bathroom';
  const allowed = new Set(scopeFor(p.roomType).map((s) => s.id));
  return (p.scope || []).filter((id) => allowed.has(id)).map((id) => SCOPE.find((s) => s.id === id)).filter((s) => s && s.part).map((s) => {
    let params = {};
    if (s.id === 'walls' && bath) params = { finish: 2 };
    if (s.id === 'floor' && wet) params = { cover: 1, waterproof: 1 };
    if (s.id === 'doors') params = { doors: 1 };
    if (s.id === 'plumbing' && !bath) params = { toilet: 0, bath: 0, towel: 0, washer: 0, sink: 1, riser: 1 };
    return { scope: s.id, part: s.part, params };
  });
}

/** Складывает ответы расчёта по частям: { eco, std, prem, parts: [{ scope, eco, std, prem }] }. */
export function sumEstimates(parts, results) {
  const out = { eco: 0, std: 0, prem: 0, parts: [] };
  parts.forEach((p, i) => {
    const r = results[i];
    const row = { scope: p.scope, eco: 0, std: 0, prem: 0 };
    ((r && r.scenarios) || []).forEach((sc) => { if (sc.id in row) row[sc.id] = Math.round(Number(sc.total) || 0); });
    out.eco += row.eco; out.std += row.std; out.prem += row.prem;
    out.parts.push(row);
  });
  return out;
}

/**
 * Хватает ли бюджета на ремонт: { fit, left, short, text }.
 * fit — самый дорогой сценарий, который укладывается в бюджет; left — остаток (на мебель и декор);
 * short — сколько не хватает до «Эконом», когда не укладывается ни один.
 */
export function budgetVerdict(budget, totals, wantsFurniture) {
  const b = num(budget);
  if (!totals || !(totals.eco > 0 || totals.std > 0 || totals.prem > 0)) return null;
  if (!(b > 0)) return { fit: null, left: 0, short: 0, text: 'Укажите бюджет — покажем, какой вариант ремонта в него укладывается.' };
  const fit = ['prem', 'std', 'eco'].find((k) => totals[k] > 0 && totals[k] <= b) || null;
  if (!fit) {
    const short = totals.eco - b;
    return { fit: null, left: 0, short, text: `На ремонт в выбранном объёме не хватает ${money(short)} даже в варианте «Эконом». Уберите часть работ или увеличьте бюджет.` };
  }
  const left = b - totals[fit];
  const tail = wantsFurniture
    ? ` На мебель и декор остаётся ${money(left)}.`
    : left > 0 ? ` В запасе ${money(left)}.` : '';
  return { fit, left, short: 0, text: `В бюджет укладывается ремонт «${SCENARIO_NAMES[fit]}» — ${money(totals[fit])}.${tail}` };
}

/** Название проекта по умолчанию: «Гостиная, 18 м²». */
export function defaultName(p) {
  const r = roomType(p.roomType);
  const a = num(p.area);
  return `${r ? r.title : 'Помещение'}${a > 0 ? `, ${String(a).replace('.', ',')} м²` : ''}`;
}

/** Чего не хватает, чтобы сохранить задание: список понятных фраз (пустой — можно сохранять). */
export function missing(p, photoCount) {
  const out = [];
  if (!(photoCount > 0)) out.push('добавьте хотя бы одно фото комнаты — общий вид от входа');
  if (!roomType(p.roomType)) out.push('выберите тип помещения');
  if (!(num(p.area) > 0)) out.push('укажите площадь');
  else if (num(p.area) > 2000) out.push('площадь больше 2000 м² — проверьте число');
  if (num(p.height) && (num(p.height) < 2 || num(p.height) > 12)) out.push('высота потолка должна быть от 2 до 12 м');
  if (!styleOf(p.style)) out.push('выберите стиль');
  if (!(p.scope || []).length) out.push('отметьте, что меняем');
  return out;
}

/** Задание на редизайн одним текстом — для заявки бригаде и для шага 2. */
export function briefText(p) {
  const r = roomType(p.roomType);
  const s = styleOf(p.style);
  const g = roomGeometry(p);
  const scope = scopeFor(p.roomType).filter((x) => (p.scope || []).includes(x.id)).map((x) => x.title.toLowerCase());
  const lines = [
    `Помещение: ${r ? r.title.toLowerCase() : 'не указано'}, ${String(g.area).replace('.', ',')} м², потолок ${String(g.height).replace('.', ',')} м${p.city ? `, ${p.city}` : ''}.`,
    `Стиль: ${s ? `${s.title.toLowerCase()} — ${s.mood.charAt(0).toLowerCase()}${s.mood.slice(1)}` : 'не выбран'}.`,
    `Меняем: ${scope.length ? scope.join(', ') : 'не отмечено'}.`,
    num(p.budget) > 0 ? `Бюджет: ${money(p.budget)}${p.furnitureInBudget ? ', включая мебель и декор' : ', без мебели'}.` : 'Бюджет не указан.',
  ];
  if (String(p.wishes || '').trim()) lines.push(`Пожелания: ${String(p.wishes).trim()}`);
  return lines.join('\n');
}

export const EMPTY_PROJECT = {
  id: '', name: '', roomType: '', area: '', perimeter: '', height: '2.7', city: '',
  style: '', scope: DEFAULT_SCOPE, budget: '', furnitureInBudget: true, wishes: '', estimate: null,
};
