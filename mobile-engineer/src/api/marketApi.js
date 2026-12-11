// Marketplace data from the Go backend (identical copy in mobile-customer, mobile-engineer and mobile-executor).
//   GET /api/v1/equipment                         → Equipment[] (or {items})
//   GET /api/v1/prices?type=material&q=&limit=24  → {items:[{code,name,unit,price,category}], total}
//   GET /api/v1/contractors?city=&q=              → {total, items:[{id,name,companyName,companyPhone,foreman,size,skills[],city,rating}]}
import { cleanServerUrl } from './syncCore';

const CACHE_PREFIX = 'qazgost_market_cache:';
const CURRENCY_KEY = 'qazgost_marketplace_currency';

export const MARKET_CURRENCIES = [
  { code: 'KZT', symbol: '₸', flag: '🇰🇿', kztPerUnit: 1, decimals: 0 },
  { code: 'USD', symbol: '$', flag: '🇺🇸', kztPerUnit: 515, decimals: 2 },
  { code: 'EUR', symbol: '€', flag: '🇪🇺', kztPerUnit: 550, decimals: 2 },
  { code: 'RUB', symbol: '₽', flag: '🇷🇺', kztPerUnit: 5.2, decimals: 0 },
  { code: 'CNY', symbol: '¥', flag: '🇨🇳', kztPerUnit: 71, decimals: 1 },
  { code: 'TRY', symbol: '₺', flag: '🇹🇷', kztPerUnit: 14.8, decimals: 1 },
  { code: 'UZS', symbol: 'сум', flag: '🇺🇿', kztPerUnit: 0.0405, decimals: 0 }
];
const CURRENCY_BY_CODE = Object.fromEntries(MARKET_CURRENCIES.map(c => [c.code, c]));

export function getStoredCurrency() {
  try {
    const raw = localStorage.getItem(CURRENCY_KEY);
    return CURRENCY_BY_CODE[raw] ? raw : 'KZT';
  } catch { return 'KZT'; }
}
export function setStoredCurrency(code) {
  const c = CURRENCY_BY_CODE[String(code || 'KZT').toUpperCase()] || CURRENCY_BY_CODE.KZT;
  try { localStorage.setItem(CURRENCY_KEY, c.code); } catch {}
  return c.code;
}

export const MATERIAL_CATEGORIES = [
  { id: 'all', api: '', label: 'Все материалы', icon: 'all' },
  { id: 'bulk', api: 'aggregates', label: 'Песок и щебень', icon: 'bulk' },
  { id: 'cement', api: 'mix', label: 'Цемент и смеси', icon: 'cement' },
  { id: 'blocks', api: 'brick', label: 'Кирпич и блоки', icon: 'blocks' },
  { id: 'zhbi', api: 'jbi', label: 'Канализация и ЖБИ', icon: 'zhbi' },
  { id: 'metal', api: 'metal', label: 'Арматура и металл', icon: 'metal' },
  { id: 'insulation', api: 'insulation', label: 'Утепление', icon: 'insulation' },
  { id: 'roofing', api: 'roofing', label: 'Кровля и фасад', icon: 'roofing' },
  { id: 'drywall', api: 'drywall', label: 'Гипсокартон', icon: 'drywall' },
  { id: 'electric', api: 'electr', label: 'Электрика', icon: 'electric' },
  { id: 'plumbing', api: 'plumbing', label: 'Сантехника', icon: 'plumbing' },
  { id: 'sewer', api: 'sewe', label: 'Трубы и дренаж', icon: 'sewer' },
  { id: 'water', api: 'water_', label: 'Водоснабжение', icon: 'water' },
  { id: 'heating', api: 'heating', label: 'Отопление', icon: 'heating' },
  { id: 'tools', api: 'tools', label: 'Инструменты', icon: 'tools' },
  { id: 'fasteners', api: 'fasten', label: 'Крепёж и метизы', icon: 'fasteners' },
  { id: 'paint', api: 'paint', label: 'ЛКМ и краски', icon: 'paint' },
  { id: 'flooring', api: 'floor', label: 'Напольные', icon: 'flooring' }
];

const MAT_CATEGORY_RULES = [
  [/jbi|кольц|плит|фбс|перемыч/i, 'zhbi', 'Канализация и ЖБИ'],
  [/aggregat|bulk|concrete|щеб|песок|грав|бутов|глина|отсев|бетон/i, 'bulk', 'Сыпучие и бетон'],
  [/mix|plaster|screed|putty|cement|цемент|смес|штукатур|шпакл|клей/i, 'cement', 'Цемент и смеси'],
  [/brick|block|masonry|кирпич|газоблок|пеноблок/i, 'blocks', 'Кирпич и блоки'],
  [/metal|rebar|steel|weld|арматур|швеллер|уголок|профил|сетк/i, 'metal', 'Металлопрокат'],
  [/insulat|waterproof|soundproof|утепл|минват|пеноплекс|гидроизол/i, 'insulation', 'Утепление и изоляция'],
  [/roof|facade|кровл|черепиц|профлист|сайдинг|фасад/i, 'roofing', 'Кровля и фасад'],
  [/drywall|ceiling|гипсокартон|гкл|потол/i, 'drywall', 'Гипсокартон и отделка'],
  [/cable|electr|light|earthing|кабел|провод|автомат|электр/i, 'electric', 'Электрика и свет'],
  [/sewe|drain|канализац|септик|дренаж/i, 'sewer', 'Канализация и дренаж'],
  [/water|насос|водоснаб|пнд|фильтр/i, 'water', 'Водоснабжение'],
  [/plumb|sanit|pipe|piping|сантех|труб|смесител|фитинг/i, 'plumbing', 'Сантехника и трубы'],
  [/heat|radiat|warmfloor|chimney|отопл|котёл|радиатор/i, 'heating', 'Отопление'],
  [/tool|consumab|инструмент|диск|бур|сверл/i, 'tools', 'Инструменты'],
  [/fasten|metiz|fixing|крепёж|саморез|анкер|болт|гвозд/i, 'fasteners', 'Крепёж и метизы'],
  [/paint|wood_protect|краск|грунт|лак|эмал/i, 'paint', 'Краски и покрытия'],
  [/floor|tile|tiling|плитк|ламинат|керамогранит|линолеум/i, 'flooring', 'Напольные покрытия'],
  [/wood|timber|lumber|доск|брус|фанера|осб|osb/i, 'roofing', 'Пиломатериалы']
];

const CATEGORY_PHOTO_RULES = [
  [/jbi|кольц|люк|плит/, 'zhbi'],
  [/mix|plaster|screed|putty|cement|цемент|смес|штукатур|шпакл/, 'cement'],
  [/brick|block|masonry|кирпич|газоблок|пеноблок/, 'blocks'],
  [/metal|rebar|steel|weld|арматур|швеллер/, 'metal'],
  [/aggregat|bulk|concrete|щеб|песок|грав|бетон|бутов/, 'bulk'],
  [/insulat|waterproof|soundproof|утепл|минват/, 'insulation'],
  [/roof|facade|кровл|профлист|фасад/, 'roofing'],
  [/drywall|ceiling|гипсокартон|гкл/, 'drywall'],
  [/cable|electr|light|earthing|кабел|провод|электр/, 'electric_cables'],
  [/switch|lowvolt|low_volt|smart|розет|выключат/, 'electric_switches'],
  [/sewe|drain|канализац|септик/, 'sewer'],
  [/water|насос|водоснаб|пнд/, 'water'],
  [/plumb|sanit|pipe|piping|сантех|труб|смесител|кран/, 'plumbing'],
  [/heat|radiat|warmfloor|chimney|fireplace|отопл|радиатор/, 'heating'],
  [/tool|consumab|инструмент|перфоратор/, 'tools'],
  [/fasten|metiz|fixing|крепёж|саморез|болт/, 'fasteners'],
  [/paint|wood_protect|краск|грунт|лак/, 'paint'],
  [/floor|tile|tiling|плитк|ламинат|керамогранит/, 'flooring']
];

export function resolveMaterialPhoto(rawCategory = '', name = '') {
  const hay = `${String(rawCategory || '').toLowerCase()} ${String(name || '').toLowerCase()}`;
  for (const [re, img] of CATEGORY_PHOTO_RULES) {
    if (re.test(hay)) return `images/products/${img}.jpg`;
  }
  return '';
}

export function resolveMaterialCategory(rawCategory = '', name = '') {
  const raw = String(rawCategory || '').trim();
  const hay = `${raw} ${name || ''}`;
  for (const [re, icon, label] of MAT_CATEGORY_RULES) {
    if (re.test(hay)) return { icon, label };
  }
  // Если сервер уже прислал кириллицу — оставляем её, иначе не светим английские slug-коды
  if (/[а-яА-ЯёЁ]/.test(raw)) return { icon: 'all', label: raw };
  return { icon: 'all', label: 'Стройматериалы' };
}

export const EQUIPMENT_CATEGORIES = [
  { id: 'all', label: 'Вся техника', icon: 'all' },
  { id: 'earth', label: 'Землеройная', icon: 'earth' },
  { id: 'lift', label: 'Краны и подъём', icon: 'lift' },
  { id: 'loader', label: 'Погрузчики', icon: 'loader' },
  { id: 'road', label: 'Дорожная', icon: 'road' },
  { id: 'concrete', label: 'Бетон и раствор', icon: 'concrete' },
  { id: 'transport', label: 'Самосвалы', icon: 'transport' },
  { id: 'drill', label: 'Буровая', icon: 'drill' },
  { id: 'power', label: 'Энергетика', icon: 'power' }
];

export function resolveEquipmentCategory(rawCategory = '', name = '') {
  const hay = `${rawCategory || ''} ${name || ''}`.toLowerCase();
  if (/грузо|кран|вышк|кму|манипулятор|подъ/.test(hay)) return { id: 'lift', label: 'Краны и подъём', icon: 'lift' };
  if (/погруз/.test(hay)) return { id: 'loader', label: 'Погрузчики', icon: 'loader' };
  if (/бетон|миксер|насос/.test(hay)) return { id: 'concrete', label: 'Бетон и раствор', icon: 'concrete' };
  if (/самосвал|транспорт|тягач|трал|шалан/.test(hay)) return { id: 'transport', label: 'Самосвалы и транспорт', icon: 'transport' };
  if (/бур|ямобур|сваебо/.test(hay)) return { id: 'drill', label: 'Буровая техника', icon: 'drill' };
  if (/дорож|каток|грейдер|фрез|асфальт/.test(hay)) return { id: 'road', label: 'Дорожная техника', icon: 'road' };
  if (/энерг|генератор|дгу|компрессор/.test(hay)) return { id: 'power', label: 'Энергетика', icon: 'power' };
  if (/землеро|экскаватор|бульдозер|транше/.test(hay)) return { id: 'earth', label: 'Землеройная', icon: 'earth' };
  return { id: 'earth', label: /[а-яА-ЯёЁ]/.test(String(rawCategory || '')) ? rawCategory : 'Спецтехника', icon: 'all' };
}

function readCache(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_PREFIX + key) || 'null');
    return raw && raw.data !== undefined ? raw.data : null;
  } catch { return null; }
}
function writeCache(key, data) {
  try {
    const raw = JSON.stringify({ t: Date.now(), data });
    if (raw.length < 800_000) localStorage.setItem(CACHE_PREFIX + key, raw);
  } catch {}
}

function compactText(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, '');
}

const MAT_POOL_KEY = 'materials_pool';
function mergeMaterialsPool(items) {
  if (!Array.isArray(items) || !items.length) return;
  const cur = readCache(MAT_POOL_KEY);
  const byId = new Map((Array.isArray(cur) ? cur : []).map(x => [x.id, x]));
  for (const it of items) byId.set(it.id, it);
  writeCache(MAT_POOL_KEY, Array.from(byId.values()).slice(-600));
}

export function matchesLocalSearch(item, query = '') {
  const q = String(query || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!q) return true;
  const hay = `${item.name || ''} ${item.category || ''} ${item.rawCategory || ''} ${item.code || ''} ${item.city || ''} ${item.plateNumber || ''} ${item.ownerName || ''}`.toLowerCase().replace(/ё/g, 'е');
  const hayC = compactText(hay);
  return q.split(/\s+/).every(term => {
    if (hay.includes(term)) return true;
    const ct = compactText(term);
    if (ct && (hayC.includes(ct) || (ct.includes('кс') && hayC.includes(ct.replace(/кс/g, 'ks'))))) return true;
    if (term.length >= 5) {
      const stem = term.replace(/(ов|ев|ей|ам|ям|ах|ях|ом|ем|ой|ую|юю|ые|ие|ый|ий|ая|яя|ое|ее|[ыиаяуюео])$/, '');
      if (stem.length >= 4 && hay.includes(stem)) return true;
    }
    return false;
  });
}

async function getJson(url, headers, signal, timeoutMs = 10000) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json', ...(headers || {}) }, signal: controller.signal });
    if (!res.ok) throw new Error(`сервер ответил HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { aborted: true });
    throw new Error(e.name === 'AbortError' ? 'таймаут соединения' : (e.message || 'нет сети'));
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export function normalizeEquipment(e) {
  const cat = resolveEquipmentCategory(e.category, e.name);
  return {
    id: String(e.id ?? `${e.name}-${e.plateNumber || ''}`),
    name: e.name || 'Спецтехника',
    category: cat.id,
    categoryLabel: cat.label,
    categoryIcon: cat.icon,
    city: e.city || '',
    status: e.status || '',
    image: e.image || '',
    pricePerHour: num(e.pricePerHour),
    pricePerDay: num(e.pricePerDay),
    ownerName: e.ownerName || '',
    ownerPhone: e.ownerPhone || '',
    plateNumber: e.plateNumber || '',
    capacity: e.capacity || '',
    rating: num(e.rating),
    reviewsCount: Math.max(0, Math.round(num(e.reviewsCount)))
  };
}

function sortMaterialsList(items, sort = '') {
  if (!sort || !Array.isArray(items)) return items;
  const copy = [...items];
  if (sort === 'price_asc') copy.sort((a, b) => num(a.price) - num(b.price));
  else if (sort === 'price_desc') copy.sort((a, b) => num(b.price) - num(a.price));
  else if (sort === 'name') copy.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
  return copy;
}

export function normalizeMaterial(m) {
  const cat = resolveMaterialCategory(m.category, m.name || m.title);
  const title = m.name || m.title || 'Материал';
  return {
    id: String(m.code || m.id || title),
    code: m.code || '',
    name: title,
    unit: m.unit || 'шт',
    price: num(m.price),
    category: cat.label,
    categoryIcon: cat.icon,
    photo: m.photo || resolveMaterialPhoto(m.category, title),
    rawCategory: m.category || ''
  };
}

export async function fetchEquipment(serverUrl, headers, signal) {
  const cacheKey = 'equipment';
  try {
    const data = await getJson(`${cleanServerUrl(serverUrl)}/api/v1/equipment`, headers, signal);
    const list = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
    const items = list.map(normalizeEquipment);
    writeCache(cacheKey, items);
    return { items, cached: false };
  } catch (e) {
    if (e.aborted) throw e;
    const cached = readCache(cacheKey);
    if (Array.isArray(cached) && cached.length) return { items: cached, cached: true, error: e.message };
    throw e;
  }
}

export async function fetchMaterials(serverUrl, headers, query = '', signal, limit = 24, categoryApi = '', sort = '') {
  const qs = new URLSearchParams({ type: 'material', q: query || '', limit: String(limit), unique: '1' });
  if (categoryApi) qs.set('category', categoryApi);
  if (sort) qs.set('sort', sort);
  const cacheKey = `materials:${categoryApi || 'all'}:${sort || 'popular'}:${query || ''}`;
  try {
    const data = await getJson(`${cleanServerUrl(serverUrl)}/api/v1/prices?${qs.toString()}`, headers, signal);
    const list = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
    const items = list.map(normalizeMaterial);
    const total = typeof data?.total === 'number' ? data.total : items.length;
    const filtered = typeof data?.filtered === 'number' ? data.filtered : items.length;
    writeCache(cacheKey, { items, total, filtered });
    mergeMaterialsPool(items);
    if (!query && !categoryApi && !sort) writeCache('materials:fallback_all', { items, total, filtered });
    return { items, total, filtered, cached: false };
  } catch (e) {
    if (e.aborted) throw e;
    const cached = readCache(cacheKey);
    if (cached && Array.isArray(cached.items)) {
      return { items: cached.items, total: cached.total || cached.items.length, filtered: cached.filtered ?? cached.items.length, cached: true, error: e.message };
    }
    const pool = readCache(MAT_POOL_KEY) || readCache('materials:fallback_all')?.items;
    if (Array.isArray(pool) && pool.length) {
      const catObj = categoryApi ? MATERIAL_CATEGORIES.find(c => c.api === categoryApi) : null;
      const filteredPool = pool.filter(it => (!catObj || it.category === catObj.label || String(it.rawCategory || '').toLowerCase().includes(categoryApi)) && matchesLocalSearch(it, query));
      const sortedPool = sortMaterialsList(filteredPool, sort);
      return { items: sortedPool.slice(0, limit), total: pool.length, filtered: filteredPool.length, cached: true, error: e.message };
    }
    throw e;
  }
}

export function normalizeContractor(c) {
  return {
    id: String(c.id ?? c.name ?? Math.random()),
    name: c.name || c.companyName || 'Бригада',
    companyName: c.companyName || '',
    companyType: c.companyType || '',
    phone: c.companyPhone || c.phone || '',
    email: c.companyEmail || '',
    foreman: c.foreman || '',
    size: Math.max(0, Math.round(num(c.size))),
    skills: Array.isArray(c.skills) ? c.skills.map(String).filter(Boolean) : [],
    city: c.city || '',
    rating: num(c.rating)
  };
}

/** GET /api/v1/contractors?city=&q= → {total, items[]} (public) */
export async function fetchContractors(serverUrl, headers, { city = '', q = '' } = {}, signal) {
  const qs = new URLSearchParams({ city: city || '', q: q || '' });
  const cacheKey = `contractors:${city || 'all'}:${q || ''}`;
  try {
    const data = await getJson(`${cleanServerUrl(serverUrl)}/api/v1/contractors?${qs.toString()}`, headers, signal);
    const list = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
    const items = list.map(normalizeContractor);
    const total = typeof data?.total === 'number' ? data.total : items.length;
    writeCache(cacheKey, { items, total });
    return { items, total, cached: false };
  } catch (e) {
    if (e.aborted) throw e;
    const cached = readCache(cacheKey);
    if (cached && Array.isArray(cached.items)) {
      return { items: cached.items, total: cached.total || cached.items.length, cached: true, error: e.message };
    }
    throw e;
  }
}

/** GET /api/v1/marketplace/global-search?q=&limit=12 → { items[] } с кэшем в localStorage */
export async function fetchGlobalSearch(serverUrl, headers, query = '', signal, limit = 12) {
  const cleanQ = String(query || '').trim();
  if (cleanQ.length < 2) return { items: [], cached: false };
  const qs = new URLSearchParams({ q: cleanQ, limit: String(limit) });
  const cacheKey = `global:${cleanQ.toLowerCase()}`;
  try {
    const data = await getJson(`${cleanServerUrl(serverUrl)}/api/v1/marketplace/global-search?${qs.toString()}`, headers, signal, 12000);
    const items = Array.isArray(data?.items) ? data.items : [];
    writeCache(cacheKey, items);
    return { items, cached: false };
  } catch (e) {
    if (e.aborted) throw e;
    const cached = readCache(cacheKey);
    if (Array.isArray(cached)) return { items: cached, cached: true, error: e.message };
    throw e;
  }
}

export function formatPrice(v, currencyCode = 'KZT') {
  const c = CURRENCY_BY_CODE[String(currencyCode || 'KZT').toUpperCase()] || CURRENCY_BY_CODE.KZT;
  const val = c.code === 'KZT' ? num(v) : num(v) / c.kztPerUnit;
  if (c.decimals === 0 || Math.abs(val) >= 1000) {
    const rounded = Math.round(val).toLocaleString('ru-RU');
    return c.code === 'USD' || c.code === 'EUR' ? `${c.symbol}${rounded}` : `${rounded} ${c.symbol}`;
  }
  const fixed = val.toLocaleString('ru-RU', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });
  return c.code === 'USD' || c.code === 'EUR' ? `${c.symbol}${fixed}` : `${fixed} ${c.symbol}`;
}

export function telHref(phone) {
  const clean = String(phone || '').replace(/[^\d+]/g, '');
  return clean ? `tel:${clean}` : '';
}
