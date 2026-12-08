// Утилиты привязки выбранного города Казахстана к URL (формат /?Karaganda/, /materials?Karaganda/ и т.д.)

export const KZ_CITIES_DATA = [
  { name: 'Алматы', slug: 'Almaty', lat: 43.2380, lng: 76.9457, aliases: ['almaty', 'алматы', 'alma-ata'] },
  { name: 'Астана', slug: 'Astana', lat: 51.1694, lng: 71.4491, aliases: ['astana', 'астана', 'nur-sultan', 'nursultan', 'нур-султан'] },
  { name: 'Шымкент', slug: 'Shymkent', lat: 42.3417, lng: 69.5901, aliases: ['shymkent', 'shimkent', 'шымкент'] },
  { name: 'Караганда', slug: 'Karaganda', lat: 49.8047, lng: 73.0856, aliases: ['karaganda', 'qaraganda', 'karagandy', 'караганда', 'караганды'] },
  { name: 'Актау', slug: 'Aktau', lat: 43.6353, lng: 51.1689, aliases: ['aktau', 'aqtau', 'актау'] },
  { name: 'Актобе', slug: 'Aktobe', lat: 50.2839, lng: 57.1670, aliases: ['aktobe', 'aqtobe', 'актобе'] },
  { name: 'Атырау', slug: 'Atyrau', lat: 47.1076, lng: 51.9141, aliases: ['atyrau', 'атырау'] },
  { name: 'Тараз', slug: 'Taraz', lat: 42.9000, lng: 71.3667, aliases: ['taraz', 'тараз'] },
  { name: 'Павлодар', slug: 'Pavlodar', lat: 52.2873, lng: 76.9674, aliases: ['pavlodar', 'павлодар'] },
  { name: 'Усть-Каменогорск', slug: 'Ust-Kamenogorsk', lat: 49.9481, lng: 82.6279, aliases: ['ust-kamenogorsk', 'oskemen', 'усть-каменогорск', 'оскемен'] },
  { name: 'Семей', slug: 'Semey', lat: 50.4111, lng: 80.2275, aliases: ['semey', 'semipalatinsk', 'семей'] },
  { name: 'Костанай', slug: 'Kostanay', lat: 53.2198, lng: 63.6354, aliases: ['kostanay', 'qostanay', 'костанай'] },
  { name: 'Кызылорда', slug: 'Kyzylorda', lat: 44.8488, lng: 65.5093, aliases: ['kyzylorda', 'qyzylorda', 'кызылорда'] },
  { name: 'Петропавловск', slug: 'Petropavlovsk', lat: 54.8753, lng: 69.1408, aliases: ['petropavlovsk', 'petropavl', 'петропавловск'] },
  { name: 'Уральск', slug: 'Uralsk', lat: 51.2269, lng: 51.3863, aliases: ['uralsk', 'oral', 'уральск'] },
  { name: 'Талдыкорган', slug: 'Taldykorgan', lat: 45.0175, lng: 78.3739, aliases: ['taldykorgan', 'талдыкорган'] },
  { name: 'Кокшетау', slug: 'Kokshetau', lat: 53.2948, lng: 69.3965, aliases: ['kokshetau', 'кокшетау'] },
  { name: 'Туркестан', slug: 'Turkestan', lat: 43.3017, lng: 68.2522, aliases: ['turkestan', 'turkistan', 'туркестан'] },
  { name: 'Жезказган', slug: 'Zhezkazgan', lat: 47.7833, lng: 67.7131, aliases: ['zhezkazgan', 'jezkazgan', 'жезказган'] },
  { name: 'Темиртау', slug: 'Temirtau', lat: 50.0547, lng: 72.9647, aliases: ['temirtau', 'темиртау'] },
];

const LOOKUP = new Map();
const SLUG_BY_NAME = new Map();

for (const city of KZ_CITIES_DATA) {
  SLUG_BY_NAME.set(city.name, city.slug);
  LOOKUP.set(city.name.toLowerCase(), city.name);
  LOOKUP.set(city.slug.toLowerCase(), city.name);
  for (const alias of city.aliases) {
    LOOKUP.set(alias.toLowerCase(), city.name);
  }
}

export function resolveCityName(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw;
  try { cleaned = decodeURIComponent(cleaned); } catch { /* ignore invalid %-encoding */ }
  cleaned = cleaned.replace(/^\/+|\/+$/g, '').trim().toLowerCase();
  if (!cleaned) return null;
  return LOOKUP.get(cleaned) || null;
}

export function getCitySlug(cityName) {
  const canonical = resolveCityName(cityName) || 'Астана';
  return SLUG_BY_NAME.get(canonical) || 'Astana';
}

export function stripCityPrefix(pathname = '/') {
  const raw = String(pathname || '/');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length > 0 && resolveCityName(parts[0])) {
    const rest = parts.slice(1);
    return rest.length > 0 ? `/${rest.join('/')}` : '/';
  }
  return raw || '/';
}

export function parseCityFromSearch(search = '') {
  const raw = String(search || '').replace(/^\?/, '');
  if (!raw) return null;
  const tokens = raw.split('&').filter(Boolean);
  for (const token of tokens) {
    const eqIdx = token.indexOf('=');
    if (eqIdx === -1) {
      const hit = resolveCityName(token);
      if (hit) return hit;
      continue;
    }
    const key = token.slice(0, eqIdx);
    const val = token.slice(eqIdx + 1);
    let keyDecoded = key;
    try { keyDecoded = decodeURIComponent(key); } catch { /* ignore */ }
    if (keyDecoded.trim().toLowerCase() === 'city') {
      const hit = resolveCityName(val);
      if (hit) return hit;
    } else if (!val) {
      const hit = resolveCityName(key);
      if (hit) return hit;
    }
  }
  return null;
}

export function parseCityFromLocation(loc) {
  const target = loc || (typeof window !== 'undefined' ? window.location : null);
  if (!target) return null;
  const fromSearch = parseCityFromSearch(target.search || '');
  if (fromSearch) return fromSearch;
  const parts = String(target.pathname || '/').split('/').filter(Boolean);
  if (parts.length > 0) {
    return resolveCityName(parts[0]);
  }
  return null;
}

export function getActiveCityName(explicitCity) {
  const resolved = resolveCityName(explicitCity);
  if (resolved) return resolved;
  const fromUrl = parseCityFromLocation();
  if (fromUrl) return fromUrl;
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('qazgost_city') : '';
    const fromStorage = resolveCityName(stored);
    if (fromStorage) return fromStorage;
  } catch { /* ignore */ }
  return 'Астана';
}

export function withCityUrl(targetUrl = '/', explicitCity) {
  const raw = String(targetUrl || '/');
  const hashIdx = raw.indexOf('#');
  const hash = hashIdx !== -1 ? raw.slice(hashIdx) : '';
  const beforeHash = hashIdx !== -1 ? raw.slice(0, hashIdx) : raw;
  const qIdx = beforeHash.indexOf('?');
  const rawPath = qIdx !== -1 ? beforeHash.slice(0, qIdx) : beforeHash;
  const rawSearch = qIdx !== -1 ? beforeHash.slice(qIdx + 1) : '';

  const cleanPath = stripCityPrefix(rawPath || '/');
  const otherTokens = rawSearch
    .split('&')
    .filter(Boolean)
    .filter((token) => {
      const eqIdx = token.indexOf('=');
      if (eqIdx === -1) return !resolveCityName(token);
      const key = token.slice(0, eqIdx);
      const val = token.slice(eqIdx + 1);
      let keyDecoded = key;
      try { keyDecoded = decodeURIComponent(key); } catch { /* ignore */ }
      if (keyDecoded.trim().toLowerCase() === 'city') return false;
      if (!val && resolveCityName(key)) return false;
      return true;
    });

  const slug = getCitySlug(getActiveCityName(explicitCity));
  const query = otherTokens.length > 0 ? `?${slug}/&${otherTokens.join('&')}` : `?${slug}/`;
  return `${cleanPath}${query}${hash}`;
}

export function syncCityToHistory(cityName, { replace = true } = {}) {
  if (typeof window === 'undefined' || !window.history) return;
  const next = withCityUrl(
    `${window.location.pathname || '/'}${window.location.search || ''}${window.location.hash || ''}`,
    cityName
  );
  const current = `${window.location.pathname || '/'}${window.location.search || ''}${window.location.hash || ''}`;
  if (current !== next) {
    try {
      window.history[replace ? 'replaceState' : 'pushState'](window.history.state || {}, '', next);
    } catch { /* ignore */ }
  }
}
