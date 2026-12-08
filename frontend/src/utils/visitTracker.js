import { parseCityFromLocation, stripCityPrefix, getActiveCityName } from './cityUrl';
import { authHeaders } from '../services/platformUtils';

function getOrCreateId(storage, key, prefix) {
  try {
    let v = storage.getItem(key);
    if (v) return v;
    v = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    storage.setItem(key, v);
    return v;
  } catch {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

const sentInTab = new Set();

export function trackSiteVisit(explicitCity, explicitPath) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  const path = stripCityPrefix(explicitPath || window.location.pathname || '/') || '/';
  const fromUrl = parseCityFromLocation();
  const city = explicitCity || fromUrl || getActiveCityName();
  let citySource = 'auto';
  if (fromUrl) citySource = 'url';
  else {
    try {
      if (localStorage.getItem('qazgost_city_manual')) citySource = 'manual';
    } catch { /* ignore */ }
  }

  const dedupKey = `${path}|${city}`;
  if (sentInTab.has(dedupKey)) return;
  sentInTab.add(dedupKey);
  if (sentInTab.size > 200) sentInTab.clear();

  const visitorId = getOrCreateId(window.localStorage, 'qazgost_vid', 'v');
  const sessionId = getOrCreateId(window.sessionStorage, 'qazgost_sid', 's');

  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { tz = ''; }

  const headers = { 'Content-Type': 'application/json', ...authHeaders() };
  try {
    fetch('/api/v1/analytics/visit', {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({
        visitorId,
        sessionId,
        path,
        city,
        citySource,
        referrer: typeof document !== 'undefined' ? (document.referrer || '') : '',
        lang: typeof navigator !== 'undefined' ? (navigator.language || '') : '',
        timezone: tz,
      }),
    }).catch(() => { /* телеметрия не мешает работе приложения */ });
  } catch { /* ignore */ }
}
