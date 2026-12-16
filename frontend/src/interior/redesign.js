// «Редизайн интерьера» — справочники и расчёты шага 1 (без React и без браузера: проверяется node --test).
// Шаг 1: заказчик снимает комнату, выбирает тип помещения, стиль, объём изменений и бюджет.
// Шаг 2 — концепт стиля (картинка по описанию, без ключей), шаг 3 — материалы, мебель-ориентир и бригады,
// шаг 4 — итог по бюджету и заявка. Вариант дизайна по фото комнаты появится после подключения ключа.

export const ROOM_TYPES = [
  { id: 'living', en: "living room", title: 'Гостиная' },
  { id: 'bedroom', en: "bedroom", title: 'Спальня' },
  { id: 'kitchen', en: "kitchen", title: 'Кухня', wet: true },
  { id: 'bathroom', en: "bathroom", title: 'Ванная, санузел', wet: true },
  { id: 'kids', en: "children's room", title: 'Детская' },
  { id: 'hall', en: "entrance hallway", title: 'Прихожая, коридор' },
  { id: 'office', en: "office room", title: 'Офис, кабинет' },
  { id: 'meeting', en: "meeting room", title: 'Переговорная' },
  { id: 'shop', en: "small retail shop", title: 'Магазин, салон' },
  { id: 'other', en: "room", title: 'Другое помещение' },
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
  { id: 'modern', en: 'contemporary style, calm neutral tones, flat surfaces, hidden storage, matte fronts', title: 'Современный', mood: 'Спокойные тона, ровные плоскости, скрытое хранение', palette: ['#f2efe9', '#cfc8bd', '#8a8580', '#3b3d42', '#c08a52'], materials: 'краска, ламинат или инженерная доска, матовые фасады' },
  { id: 'scandi', en: 'Scandinavian style, white walls, light oak wood, linen and wool textiles', title: 'Скандинавский', mood: 'Светло и просто: белые стены, светлое дерево, много текстиля', palette: ['#fbfaf7', '#e8e2d6', '#d1b995', '#8fa3a0', '#2f3a3d'], materials: 'белая краска, светлый дуб, лён и шерсть' },
  { id: 'loft', en: 'industrial loft style, exposed brick, concrete, black metal, open pendant lamps', title: 'Лофт', mood: 'Кирпич, бетон и металл; открытые светильники и проводка', palette: ['#b6b2ab', '#8b4a36', '#5b5f63', '#26282b', '#c7a15a'], materials: 'декоративный кирпич, микроцемент, чёрный металл' },
  { id: 'minimal', en: 'minimalist style, one or two colours, built-in furniture, empty clean surfaces', title: 'Минимализм', mood: 'Ничего лишнего: один-два цвета, встроенная мебель, пустые плоскости', palette: ['#ffffff', '#ecebe8', '#cfcdc9', '#9a9894', '#1f1f1f'], materials: 'гладкая краска, керамогранит большого формата' },
  { id: 'neoclassic', en: 'neoclassical style, wall mouldings, herringbone parquet, brass details, muted elegant tones', title: 'Неоклассика', mood: 'Симметрия, молдинги и карнизы, благородные приглушённые тона', palette: ['#f3ede2', '#d9cdb8', '#a9a08f', '#4a5560', '#b08d57'], materials: 'молдинги, паркет «ёлочка», латунь' },
  { id: 'japandi', en: 'japandi style, low furniture, wood veneer slats, natural textures, warm muted tones', title: 'Джапанди', mood: 'Японская сдержанность и северное тепло: низкая мебель, натуральные фактуры', palette: ['#efe8dc', '#d5c3a5', '#a98f6c', '#6f7466', '#2c2a27'], materials: 'шпон, рейки, рисовая бумага, камень' },
  { id: 'eco', en: 'eco style, solid wood, indoor plants, natural green and earthy tones, jute', title: 'Эко', mood: 'Дерево, зелень и природные оттенки; минимум пластика', palette: ['#f1efe4', '#cfd6b8', '#93a57a', '#6b5a43', '#2f3b2a'], materials: 'массив, пробка, джут, живые растения' },
  { id: 'hitech', en: 'high-tech style, glass, metal, glossy surfaces, LED light lines', title: 'Хай-тек', mood: 'Стекло, металл и подсветка; техника встроена и на виду', palette: ['#eef1f4', '#b9c2cc', '#6c7783', '#1c2026', '#4fc3ff'], materials: 'стекло, глянец, алюминий, светодиодные линии' },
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

// ── Шаг 2: концепт стиля ──
// Картинку рисует бесплатный сервис без ключа (одна картинка раз в 45 секунд с одного адреса).
// В запрос уходит только описание: тип комнаты, стиль, площадь. Фото заказчика не передаются.
export const CONCEPT_HOST = 'https://image.pollinations.ai/prompt/';
export const CONCEPT_PAUSE_S = 45;
export const MAX_CONCEPTS = 3;
const CONCEPT_VIEWS = ['view from the entrance', 'view towards the window, soft daylight', 'cozy evening lighting, view from the corner'];

const hash = (str) => { let h = 7; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) % 100000; return h; };

/** Описание комнаты для генератора картинок (по-английски — так модель понимает точнее). */
export function conceptPrompt(p, variant = 0) {
  const r = roomType(p.roomType);
  const s = styleOf(p.style);
  if (!r || !s) return '';
  const area = num(p.area);
  const size = area > 0 ? (area < 9 ? 'small ' : area > 30 ? 'spacious ' : '') : '';
  return `${size}${r.en} interior design, ${s.en}, ${CONCEPT_VIEWS[variant % CONCEPT_VIEWS.length]}, realistic interior photograph, wide angle, no people, no text`;
}

/** Адрес картинки-концепта. Зерно зависит от проекта и номера варианта: тот же вариант — та же картинка. */
export function conceptUrl(p, variant = 0) {
  const prompt = conceptPrompt(p, variant);
  if (!prompt) return '';
  return `${CONCEPT_HOST}${encodeURIComponent(prompt)}?width=768&height=576&seed=${hash(`${p.id}:${p.style}:${p.roomType}`) + variant}&nologo=true`;
}

/** Сколько секунд ждать после отказа «лимит»: из заголовка Retry-After или из текста ошибки. */
export function retrySeconds(retryAfter, message) {
  const h = Number(retryAfter);
  if (Number.isFinite(h) && h > 0) return Math.min(120, Math.ceil(h));
  const m = /after\s+(\d+)\s*s/i.exec(String(message || ''));
  return m ? Math.min(120, Number(m[1])) : CONCEPT_PAUSE_S;
}

// ── Шаг 3: мебель и декор — примерный каталог ──
// Цены — ориентир по рынку Казахстана за одну вещь, тенге: [от, до] для «Эконом», «Стандарт», «Премиум».
// Это не цены продавцов: настоящие поставщики мебели подключаются отдельно.
const F = (id, title, eco, std, prem, extra = {}) => ({ id, title, eco, std, prem, ...extra });
const FURNITURE = {
  living: [F('sofa', 'Диван', [150000, 250000], [300000, 600000], [700000, 1500000]), F('tv', 'Тумба под ТВ', [30000, 60000], [80000, 150000], [200000, 400000]), F('table', 'Журнальный стол', [20000, 40000], [50000, 100000], [150000, 300000]), F('shelf', 'Стеллаж или шкаф', [60000, 120000], [150000, 300000], [400000, 800000]), F('chair', 'Кресло', [50000, 90000], [120000, 250000], [300000, 600000])],
  bedroom: [F('bed', 'Кровать 160×200 с матрасом', [150000, 250000], [300000, 500000], [600000, 1200000]), F('wardrobe', 'Шкаф-купе', [150000, 250000], [300000, 500000], [600000, 1000000]), F('night', 'Прикроватные тумбы, 2 шт', [30000, 50000], [60000, 120000], [150000, 300000]), F('dresser', 'Комод', [40000, 70000], [90000, 160000], [200000, 400000])],
  kitchen: [F('set', 'Кухонный гарнитур', [80000, 120000], [150000, 250000], [300000, 500000], { per: 'п.м.', qty: (a) => Math.min(6, Math.max(2, Math.round(a / 3))) }), F('dining', 'Обеденный стол и стулья', [80000, 150000], [200000, 350000], [400000, 800000]), F('tech', 'Встраиваемая техника: плита, духовка, вытяжка', [200000, 300000], [350000, 600000], [700000, 1500000])],
  bathroom: [F('mirror', 'Зеркальный шкаф', [25000, 45000], [60000, 120000], [150000, 300000]), F('stor', 'Пенал или стеллаж', [30000, 50000], [60000, 110000], [130000, 250000])],
  kids: [F('bed', 'Кровать с матрасом', [80000, 140000], [160000, 300000], [350000, 700000]), F('desk', 'Письменный стол и стул', [50000, 90000], [110000, 200000], [250000, 450000]), F('wardrobe', 'Шкаф', [80000, 140000], [170000, 300000], [350000, 600000]), F('shelf', 'Стеллаж для игрушек и книг', [25000, 45000], [60000, 110000], [130000, 250000])],
  hall: [F('wardrobe', 'Шкаф-купе в прихожую', [120000, 200000], [250000, 420000], [500000, 900000]), F('shoe', 'Обувница с пуфом', [20000, 40000], [50000, 90000], [110000, 220000]), F('mirror', 'Зеркало в полный рост', [15000, 30000], [35000, 70000], [90000, 180000])],
  office: [F('desk', 'Рабочий стол', [40000, 70000], [90000, 160000], [200000, 400000], { qty: (a) => Math.min(12, Math.max(1, Math.round(a / 6))) }), F('chair', 'Офисное кресло', [30000, 60000], [80000, 150000], [200000, 400000], { qty: (a) => Math.min(12, Math.max(1, Math.round(a / 6))) }), F('shelf', 'Стеллаж для документов', [35000, 60000], [80000, 140000], [170000, 320000]), F('sofa', 'Диван для посетителей', [120000, 200000], [250000, 450000], [500000, 1000000])],
  meeting: [F('table', 'Стол переговорный', [120000, 200000], [250000, 500000], [600000, 1300000]), F('chair', 'Стул для переговорной', [20000, 35000], [45000, 90000], [110000, 250000], { qty: (a) => Math.min(16, Math.max(4, Math.round(a / 2.5))) }), F('board', 'Доска или экран', [40000, 80000], [150000, 300000], [400000, 900000])],
  shop: [F('racks', 'Стеллажи и витрины', [40000, 70000], [90000, 160000], [200000, 400000], { per: 'п.м.', qty: (a) => Math.min(20, Math.max(3, Math.round(a / 4))) }), F('counter', 'Прилавок, кассовая зона', [80000, 140000], [170000, 320000], [380000, 800000]), F('light', 'Трековый свет', [60000, 110000], [130000, 250000], [300000, 600000])],
  other: [F('stor', 'Шкаф или стеллаж', [60000, 120000], [150000, 300000], [400000, 800000]), F('seat', 'Диван или кресла', [120000, 220000], [260000, 500000], [600000, 1200000])],
};
const DECOR = [F('curtains', 'Шторы с карнизом', [25000, 50000], [60000, 130000], [160000, 350000]), F('rug', 'Ковёр', [20000, 45000], [55000, 120000], [150000, 400000]), F('lamps', 'Декоративный свет: торшер, бра', [20000, 40000], [50000, 110000], [140000, 320000]), F('textile', 'Текстиль и мелкий декор', [15000, 30000], [40000, 80000], [100000, 220000])];

/** Мебель и декор под помещение и отмеченный объём: [{ id, title, qty, per, eco, std, prem }] — цены уже за всё количество. */
export function furnitureList(p) {
  const scope = p.scope || [];
  const area = num(p.area);
  const base = scope.includes('furniture') ? (FURNITURE[p.roomType] || FURNITURE.other) : [];
  const decor = scope.includes('decor') ? DECOR.filter((d) => !(p.roomType === 'bathroom' && d.id !== 'textile')) : [];
  return [...base, ...decor].map((it) => {
    const qty = it.qty ? it.qty(area) : 1;
    const mul = (r) => [r[0] * qty, r[1] * qty];
    return { id: it.id, title: it.title, qty, per: it.per || 'шт', eco: mul(it.eco), std: mul(it.std), prem: mul(it.prem) };
  });
}

/** Сумма мебели по уровню: { min, max, mid }. */
export function furnitureTotal(list, tier = 'std') {
  const min = list.reduce((s, it) => s + it[tier][0], 0);
  const max = list.reduce((s, it) => s + it[tier][1], 0);
  return { min, max, mid: Math.round((min + max) / 2) };
}

// ── Шаг 3: материалы и бригады ──
/** Сводная ведомость материалов из ответов расчёта (режим «полный») для одного уровня. */
export function mergePurchases(results, tier = 'std') {
  const map = new Map();
  (results || []).forEach((r) => ((r && r.purchases && r.purchases[tier]) || []).forEach((m) => {
    const key = m.key || m.name;
    const prev = map.get(key);
    if (prev) { prev.qty += Number(m.qty) || 0; prev.total += Number(m.total) || 0; } else map.set(key, { name: m.name, unit: m.unit, qty: Number(m.qty) || 0, price: Number(m.price) || 0, total: Number(m.total) || 0, source: m.source || '', url: m.url || '' });
  }));
  return [...map.values()].map((m) => ({ ...m, qty: Math.round(m.qty * 100) / 100, total: Math.round(m.total) })).sort((a, b) => b.total - a.total);
}

const SKILL_WORDS = {
  walls: /отдел|штукат|маляр|шпакл|обо[ие]|плит|ремонт/i, floor: /пол|ламинат|плит|стяж|ремонт/i, ceiling: /потол|гкл|гипсокарт|ремонт/i,
  light: /электр/i, doors: /двер|столяр|мебел/i, plumbing: /сантех|водопров/i, furniture: /мебел/i,
};

/** Бригады каталога под выбранные работы: сначала свой город, потом по числу совпавших работ и рейтингу. */
export function matchBrigades(items, p, limit = 4) {
  const scope = (p.scope || []).filter((id) => SKILL_WORDS[id]);
  return (items || []).map((b) => {
    const text = [b.name, ...(b.skills || [])].join(' ');
    const hits = scope.filter((id) => SKILL_WORDS[id].test(text));
    return { ...b, hits, sameCity: !!p.city && b.city === p.city };
  }).filter((b) => b.hits.length > 0 && b.status !== 'inactive')
    .sort((a, b) => (b.sameCity - a.sameCity) || (b.hits.length - a.hits.length) || ((Number(b.rating) || 0) - (Number(a.rating) || 0)))
    .slice(0, limit);
}

// ── Шаг 4: итог ──
/** Итог по деньгам: ремонт + мебель против бюджета. */
export function summary(p, tier, repair, furniture) {
  const budget = num(p.budget);
  const furn = p.furnitureInBudget ? furniture : 0;
  const total = Math.round((repair || 0) + furn);
  const diff = budget > 0 ? budget - total : 0;
  let text = 'Бюджет не указан.';
  if (budget > 0) text = diff >= 0 ? `Укладывается в бюджет, в запасе ${money(diff)}.` : `Больше бюджета на ${money(-diff)}: возьмите уровень ниже или уберите часть работ.`;
  return { tier, repair: Math.round(repair || 0), furniture: Math.round(furniture || 0), total, budget, diff, ok: budget > 0 ? diff >= 0 : null, text };
}

/** Текст заявки подрядчику: задание + суммы. */
export function orderText(p, sum) {
  return [
    briefText(p),
    `Ремонт, вариант «${SCENARIO_NAMES[sum.tier]}»: ${money(sum.repair)} (работы и материалы).`,
    sum.furniture > 0 ? `Мебель и декор, ориентир: ${money(sum.furniture)}${p.furnitureInBudget ? '' : ' — вне бюджета ремонта'}.` : '',
    'Заявка создана в «Редизайне интерьера»; фото комнаты заказчик покажет при осмотре.',
  ].filter(Boolean).join('\n');
}
