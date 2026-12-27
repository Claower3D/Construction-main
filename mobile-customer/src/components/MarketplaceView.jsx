import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search, Plus, Check, Phone, Star, RefreshCw, AlertTriangle, MapPin, X, Users,
  ChevronDown, ChevronUp, Package, ExternalLink, Globe, ShoppingCart, Trash2, ArrowUpRight, ArrowRight
} from 'lucide-react';
import {
  fetchEquipment, fetchMaterials, fetchContractors, fetchGlobalSearch, formatPrice, telHref,
  normalizeMaterial, normalizeEquipment, matchesLocalSearch,
  MATERIAL_CATEGORIES, EQUIPMENT_CATEGORIES,
  MARKET_CURRENCIES, getStoredCurrency, setStoredCurrency
} from '../api/marketApi';
import {
  MARKETPLACES, REGIONS, DELIVERY_CITIES,
  searchUrl, marketplacesFor, estimateDelivery
} from '@world-marketplaces';
import { EmptyState, SkeletonList } from './ui/kit';
import './MarketplaceCards.css';

// Shared marketplace screen across mobile-customer, mobile-executor and mobile-engineer.
// Uses 3D .webp icons + website category photos bundled into public/, persisted cart with checkboxes, multicurrency and global search across 47 marketplaces.

const BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || './';
const matIcon = (name) => `${BASE}material-icons/${name || 'all'}.webp`;
const eqIcon = (name) => `${BASE}equipment-icons/${name || 'all'}.webp`;
const roleIcon = `${BASE}role-icons/executor.webp`;
const worldIcon = `${BASE}vip-icons/inspect.webp`;
const CART_STORAGE_KEY = 'qazgost_market_cart';

function readStoredCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredCart(items) {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch { /* ignore */ }
}

const TABS = [
  { id: 'materials', label: 'Материалы', img: matIcon('all') },
  { id: 'equipment', label: 'Техника', img: eqIcon('all') },
  { id: 'contractors', label: 'Бригады', img: roleIcon },
  { id: 'world', label: `Мир (${MARKETPLACES.length})`, img: worldIcon }
];
const PLACEHOLDER = {
  materials: 'Кольцо КС-15, труба 110, цемент',
  equipment: 'Экскаватор, кран, госномер',
  contractors: 'Септики, кровля, имя бригадира',
  world: `Найти на ${MARKETPLACES.length} площадках (перфоратор, цемент, плитка)`
};

function DemoTag() {
  return <span className="qz-tag is-warn">Демо</span>;
}

function Rating({ value, count }) {
  if (!(value > 0)) return null;
  return (
    <span className="qz-row qz-small" style={{ gap: 4, color: 'var(--warn)', fontWeight: 650 }}>
      <Star size={13} fill="currentColor" aria-hidden="true" /> {value.toFixed(1)}
      {count > 0 && <span className="qz-faint" style={{ fontWeight: 500 }}>({count} отз.)</span>}
    </span>
  );
}

function IconBox({ src, size = 48, radius = 12 }) {
  return (
    <span style={{
      width: size, height: size, borderRadius: radius, flexShrink: 0,
      background: 'linear-gradient(155deg, rgba(242,184,75,0.16), rgba(90,65,165,0.22))',
      border: '1px solid rgba(255,255,255,0.12)',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 6px 16px -8px rgba(0,0,0,0.7)',
      display: 'grid', placeItems: 'center', overflow: 'hidden'
    }}>
      <img src={src} alt="" width={Math.round(size * 0.78)} height={Math.round(size * 0.78)} style={{ objectFit: 'contain' }} decoding="async" />
    </span>
  );
}

export default function MarketplaceView({
  serverUrl,
  authHeaders,
  addLabel = 'В заявку',
  onAddItem,
  fallbackMaterials = [],
  fallbackEquipment = [],
  defaultCity = '',
  initialTab = 'materials',
  initialQuery = ''
}) {
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(String(initialQuery || '').trim());
  const searchInputRef = useRef(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [category, setCategory] = useState('all');
  const [showAllCats, setShowAllCats] = useState(false);
  const [sort, setSort] = useState('');
  const [currency, setCurrencyState] = useState(getStoredCurrency);
  const [detail, setDetail] = useState(null); // { kind: 'material'|'equipment', item }
  const [addedIds, setAddedIds] = useState(() => new Set());
  const [qtyById, setQtyById] = useState({});
  const [brokenPhotos, setBrokenPhotos] = useState({});
  const [cart, setCart] = useState(readStoredCart);
  const [showCart, setShowCart] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const timersRef = useRef([]);

  const [materials, setMaterials] = useState({ status: 'idle', items: [], total: 0, filtered: 0, error: null, demo: false, cached: false });
  const [equipment, setEquipment] = useState({ status: 'idle', items: [], error: null, demo: false, cached: false });
  const [contractors, setContractors] = useState({ status: 'idle', items: [], total: 0, error: null, demo: false, cached: false });
  const [worldLive, setWorldLive] = useState({ status: 'idle', items: [], mats: [], equip: [], crew: [], error: null, cached: false });
  const [worldRegions, setWorldRegions] = useState([]);
  const [worldSpeed, setWorldSpeed] = useState('all');
  const [showWorldStores, setShowWorldStores] = useState(false);
  const [worldStoreQ, setWorldStoreQ] = useState('');
  const [selectedWorldStoreIds, setSelectedWorldStoreIds] = useState([]);
  const [worldCityId, setWorldCityId] = useState(() => {
    const found = DELIVERY_CITIES.find(c => c.name === defaultCity || c.id === defaultCity);
    return found ? found.id : 'almaty';
  });

  useEffect(() => {
    if (initialQuery) {
      const clean = String(initialQuery).trim();
      setQuery(clean);
      setDebounced(clean);
    }
  }, [initialQuery]);

  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);
  useEffect(() => {
    const trimmed = query.trim();
    const t = setTimeout(() => setDebounced(trimmed), trimmed ? 150 : 80);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => { setCategory('all'); setShowAllCats(false); }, [tab]);

  const changeCurrency = (code) => setCurrencyState(setStoredCurrency(code));
  const openGlobalSearch = useCallback((term) => {
    const clean = String(term || '').trim();
    if (clean) {
      setQuery(clean);
      setDebounced(clean);
    }
    setTab('world');
  }, []);

  const selectedMatCat = useMemo(() => MATERIAL_CATEGORIES.find(c => c.id === category) || MATERIAL_CATEGORIES[0], [category]);

  useEffect(() => { writeStoredCart(cart); }, [cart]);

  // Materials: server-side search + category filter + sort + offline cache fallback
  useEffect(() => {
    if (tab !== 'materials') return undefined;
    const ac = new AbortController();
    setMaterials(prev => ({ ...prev, status: 'loading', error: null }));
    fetchMaterials(serverUrl, authHeaders, debounced, ac.signal, 24, selectedMatCat.api, sort)
      .then(({ items, total, filtered, cached }) => setMaterials({ status: 'ready', items, total, filtered: filtered ?? items.length, error: null, demo: false, cached: !!cached }))
      .catch(err => {
        if (err.aborted) return;
        const items = fallbackMaterials.map(normalizeMaterial).filter(m => matchesLocalSearch(m, debounced));
        setMaterials({ status: 'error', items, total: items.length, filtered: items.length, error: err.message, demo: true, cached: false });
      });
    return () => ac.abort();
  }, [tab, debounced, selectedMatCat.api, sort, reloadKey, serverUrl, authHeaders, fallbackMaterials]);

  // Equipment: whole list with offline cache fallback, filtered & sorted on the device
  useEffect(() => {
    if (tab !== 'equipment') return undefined;
    const ac = new AbortController();
    setEquipment(prev => ({ ...prev, status: 'loading', error: null }));
    fetchEquipment(serverUrl, authHeaders, ac.signal)
      .then(({ items, cached }) => setEquipment({ status: 'ready', items, error: null, demo: false, cached: !!cached }))
      .catch(err => {
        if (err.aborted) return;
        setEquipment({ status: 'error', items: fallbackEquipment.map(normalizeEquipment), error: err.message, demo: true, cached: false });
      });
    return () => ac.abort();
  }, [tab, reloadKey, serverUrl, authHeaders, fallbackEquipment]);

  // Contractors (brigades): server-side search + offline cache
  useEffect(() => {
    if (tab !== 'contractors') return undefined;
    const ac = new AbortController();
    setContractors(prev => ({ ...prev, status: 'loading', error: null }));
    fetchContractors(serverUrl, authHeaders, { city: defaultCity, q: debounced }, ac.signal)
      .then(({ items, total, cached }) => setContractors({ status: 'ready', items, total, error: null, demo: false, cached: !!cached }))
      .catch(err => {
        if (err.aborted) return;
        setContractors({ status: 'error', items: [], total: 0, error: err.message, demo: false, cached: false });
      });
    return () => ac.abort();
  }, [tab, debounced, reloadKey, serverUrl, authHeaders, defaultCity]);

  // Unified Global Search: live external products + PriceDB materials + Equipment + Contractors + 47 marketplaces
  useEffect(() => {
    if (tab !== 'world') return undefined;
    if (debounced.length < 2) {
      setWorldLive({ status: 'idle', items: [], mats: [], equip: [], crew: [], error: null, cached: false });
      return undefined;
    }
    const ac = new AbortController();
    setWorldLive(prev => ({ ...prev, status: 'loading', error: null }));
    Promise.allSettled([
      fetchGlobalSearch(serverUrl, authHeaders, debounced, ac.signal, 12),
      fetchMaterials(serverUrl, authHeaders, debounced, ac.signal, 8, ''),
      fetchEquipment(serverUrl, authHeaders, ac.signal),
      fetchContractors(serverUrl, authHeaders, { city: defaultCity, q: debounced }, ac.signal)
    ]).then(([gRes, mRes, eRes, cRes]) => {
      if (ac.signal.aborted) return;
      const gItems = gRes.status === 'fulfilled' ? gRes.value.items : [];
      const mItems = mRes.status === 'fulfilled'
        ? mRes.value.items
        : fallbackMaterials.map(normalizeMaterial).filter(m => matchesLocalSearch(m, debounced)).slice(0, 6);
      const eqPool = eRes.status === 'fulfilled' ? eRes.value.items : fallbackEquipment.map(normalizeEquipment);
      const eItems = eqPool.filter(eq => matchesLocalSearch(eq, debounced)).slice(0, 6);
      const cItems = cRes.status === 'fulfilled' ? cRes.value.items.slice(0, 4) : [];
      const anyCached = [gRes, mRes, eRes, cRes].some(r => r.status === 'fulfilled' && r.value.cached);
      setWorldLive({ status: 'ready', items: gItems, mats: mItems, equip: eItems, crew: cItems, error: null, cached: anyCached });
    });
    return () => ac.abort();
  }, [tab, debounced, reloadKey, serverUrl, authHeaders, defaultCity, fallbackMaterials, fallbackEquipment]);

  const worldStoresMatching = useMemo(() => {
    const base = marketplacesFor(worldRegions);
    if (worldSpeed === 'all') return base;
    return base.filter(mp => estimateDelivery(mp, worldCityId).speed === worldSpeed);
  }, [worldRegions, worldSpeed, worldCityId]);

  const worldMarketplaces = useMemo(() => {
    if (!selectedWorldStoreIds.length) return worldStoresMatching;
    const picked = new Set(selectedWorldStoreIds);
    const narrowed = worldStoresMatching.filter(mp => picked.has(mp.id));
    return narrowed.length ? narrowed : worldStoresMatching;
  }, [worldStoresMatching, selectedWorldStoreIds]);

  const worldStoresInFilter = useMemo(() => {
    const q = worldStoreQ.trim().toLowerCase();
    if (!q) return worldStoresMatching;
    return worldStoresMatching.filter(mp => `${mp.name} ${mp.note}`.toLowerCase().includes(q));
  }, [worldStoresMatching, worldStoreQ]);

  const filteredWorldLiveItems = useMemo(() => {
    if (!selectedWorldStoreIds.length) return worldLive.items;
    const names = new Set(worldMarketplaces.map(mp => mp.name.toLowerCase()));
    return worldLive.items.filter(p => {
      const s = String(p.store || '').toLowerCase();
      return names.has(s) || worldMarketplaces.some(mp => s.includes(mp.name.toLowerCase().split(' ')[0]));
    });
  }, [worldLive.items, selectedWorldStoreIds, worldMarketplaces]);

  const source = tab === 'materials' ? materials : (tab === 'equipment' ? equipment : (tab === 'world' ? worldLive : contractors));

  const visible = useMemo(() => {
    if (tab === 'materials' || tab === 'contractors') return source.items;
    const filtered = source.items.filter(it => {
      if (category !== 'all' && it.category !== category) return false;
      if (debounced && !matchesLocalSearch(it, debounced)) return false;
      return true;
    });
    if (tab === 'equipment' && sort) {
      const priceOf = (eq) => (eq.pricePerHour > 0 ? eq.pricePerHour : eq.pricePerDay) || 0;
      const sorted = [...filtered];
      if (sort === 'price_asc') sorted.sort((a, b) => priceOf(a) - priceOf(b));
      else if (sort === 'price_desc') sorted.sort((a, b) => priceOf(b) - priceOf(a));
      else if (sort === 'name') sorted.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
      return sorted;
    }
    return filtered;
  }, [source.items, category, debounced, tab, sort]);

  const getCardQty = useCallback((id) => Math.max(1, qtyById[id] || 1), [qtyById]);
  const stepCardQty = useCallback((id, delta) => {
    setQtyById(prev => ({ ...prev, [id]: Math.max(1, Math.min(999, (prev[id] || 1) + delta)) }));
  }, []);

  const addToCart = useCallback((kind, item, qtyOverride) => {
    const qty = Math.max(1, qtyOverride || qtyById[item.id] || 1);
    const price = kind === 'equipment'
      ? ((item.pricePerDay > 0 ? item.pricePerDay : item.pricePerHour) || 0)
      : (item.price || 0);
    const unit = kind === 'equipment'
      ? (item.pricePerDay > 0 ? 'смена' : 'час')
      : (item.unit || 'шт');
    setCart(prev => {
      const idx = prev.findIndex(x => x.id === item.id && x.kind === kind);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + qty, selected: true };
        return next;
      }
      return [...prev, {
        id: item.id,
        kind,
        name: item.name,
        category: item.categoryLabel || item.category || '',
        categoryIcon: item.categoryIcon || 'all',
        photo: item.photo || item.image || '',
        unit,
        price,
        qty,
        selected: true
      }];
    });
    setAddedIds(prev => new Set(prev).add(item.id));
    const t = setTimeout(() => {
      setAddedIds(prev => { const next = new Set(prev); next.delete(item.id); return next; });
    }, 1400);
    timersRef.current.push(t);
  }, [qtyById]);

  const selectedCartItems = useMemo(() => cart.filter(x => x.selected !== false), [cart]);
  const selectedCartTotal = useMemo(
    () => selectedCartItems.reduce((sum, x) => sum + (x.price || 0) * (x.qty || 1), 0),
    [selectedCartItems]
  );

  const checkoutSelected = useCallback(() => {
    if (!selectedCartItems.length) return;
    const estimateItems = selectedCartItems.map(x => ({
      name: x.name,
      unit: x.unit,
      qty: x.qty,
      price: x.price,
      total: Math.round((x.price || 0) * (x.qty || 1))
    }));
    const lines = selectedCartItems.map(x => `• ${x.name} — ${x.qty} ${x.unit} × ${formatPrice(x.price, currency)} = ${formatPrice((x.price || 0) * x.qty, currency)}`);
    const title = selectedCartItems.length === 1
      ? selectedCartItems[0].name
      : `Заказ из маркета (${selectedCartItems.length} поз.)`;
    const description = `Позиции из корзины:\n${lines.join('\n')}\nИтого: ${formatPrice(selectedCartTotal, currency)}`;
    if (onAddItem) {
      const accepted = onAddItem({
        title,
        name: title,
        budget: selectedCartTotal > 0 ? String(Math.round(selectedCartTotal)) : '',
        description,
        estimateItems
      });
      setShowCart(false);
      const ids = new Set(selectedCartItems.map(x => `${x.kind}:${x.id}`));
      Promise.resolve(accepted).then((ok) => { // false — заявку не отправили, корзина остаётся
        if (ok !== false) setCart(prev => prev.filter(x => !ids.has(`${x.kind}:${x.id}`)));
      });
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(description).catch(() => {});
      setCopiedNotice(true);
      const t = setTimeout(() => setCopiedNotice(false), 1800);
      timersRef.current.push(t);
    }
  }, [selectedCartItems, selectedCartTotal, currency, onAddItem]);

  const catList = tab === 'materials'
    ? (showAllCats ? MATERIAL_CATEGORIES : MATERIAL_CATEGORIES.slice(0, 6))
    : (tab === 'equipment' ? (showAllCats ? EQUIPMENT_CATEGORIES : EQUIPMENT_CATEGORIES.slice(0, 6)) : []);

  return (
    <div className="qz-page">
      {/* 3D Navigation Cards (2x2 for clean mobile tap targets) */}
      <div role="tablist" aria-label="Раздел маркетплейса" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        {TABS.map(t => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
                padding: '9px 4px', borderRadius: 13, cursor: 'pointer',
                border: active ? '1.5px solid rgba(242,184,75,0.75)' : '1px solid var(--line)',
                background: active
                  ? 'linear-gradient(160deg, rgba(242,184,75,0.22), rgba(52,37,104,0.65))'
                  : 'var(--surface)',
                boxShadow: active ? '0 8px 20px -10px rgba(242,184,75,0.65)' : 'none',
                color: active ? '#ffe29a' : 'var(--text-2)',
                fontWeight: active ? 750 : 600, fontSize: 11.2, lineHeight: 1.15, textAlign: 'center'
              }}
            >
              <img src={t.img} alt="" width={28} height={28} style={{ objectFit: 'contain' }} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Search (Android WebView IME-safe: syncs onChange + onInput + onCompositionEnd + reads ref on Submit) */}
      <form
        className="qz-search"
        style={{ marginTop: 'var(--sp-3)' }}
        onSubmit={(e) => {
          e.preventDefault();
          const live = (searchInputRef.current ? searchInputRef.current.value : query).trim();
          setQuery(live);
          setDebounced(live);
          if (searchInputRef.current) searchInputRef.current.blur();
        }}
      >
        <Search size={18} aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          aria-label="Поиск"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onCompositionEnd={(e) => {
            const v = e.currentTarget.value;
            setQuery(v);
            setDebounced(v.trim());
          }}
          placeholder={PLACEHOLDER[tab]}
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); setDebounced(''); searchInputRef.current?.focus(); }}
            aria-label="Очистить поиск"
            className="qz-iconbtn"
            style={{ width: 32, height: 32 }}
          >
            <X size={16} />
          </button>
        )}
        <button
          type="submit"
          className="qz-btn is-primary is-sm"
          style={{ padding: '0 10px', minHeight: 30, fontSize: 12, flexShrink: 0 }}
        >
          Найти
        </button>
      </form>

      {/* Currency Switcher (Materials & Equipment) */}
      {tab !== 'contractors' && (
        <div className="qz-chips" role="group" aria-label="Валюта цен" style={{ marginTop: 8, marginBottom: 6 }}>
          {MARKET_CURRENCIES.map(c => {
            const on = currency === c.code;
            return (
              <button
                key={c.code}
                type="button"
                className={`qz-chip${on ? ' is-active' : ''}`}
                onClick={() => changeCurrency(c.code)}
                style={{ padding: '4px 10px', minHeight: 30, fontSize: 12 }}
              >
                {c.flag} {c.code} ({c.symbol})
              </button>
            );
          })}
        </div>
      )}

      {/* 3D Category Tiles */}
      {catList.length > 0 && (
        <div style={{ marginTop: 6, marginBottom: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            {catList.map(c => {
              const on = category === c.id;
              const img = tab === 'materials' ? matIcon(c.icon) : eqIcon(c.icon);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 4,
                    padding: '8px 6px', borderRadius: 12, cursor: 'pointer',
                    border: on ? '1px solid rgba(242,184,75,0.7)' : '1px solid var(--line)',
                    background: on ? 'rgba(242,184,75,0.16)' : 'var(--surface)',
                    color: on ? '#ffe29a' : 'var(--text-2)',
                    fontSize: 11.5, fontWeight: on ? 700 : 550, lineHeight: 1.2
                  }}
                >
                  <img src={img} alt="" width={28} height={28} style={{ objectFit: 'contain' }} loading="lazy" />
                  <span style={{ overflowWrap: 'anywhere' }}>{c.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowAllCats(v => !v)}
            className="qz-xs"
            style={{
              marginTop: 6, width: '100%', padding: '6px 10px', borderRadius: 9,
              border: '1px solid var(--line)', background: 'transparent', color: 'var(--text-2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, cursor: 'pointer'
            }}
          >
            {showAllCats ? <><ChevronUp size={14} /> Свернуть категории</> : <><ChevronDown size={14} /> Все категории</>}
          </button>
        </div>
      )}

      {/* Cached offline notice */}
      {source.cached && (
        <div className="qz-card" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '0 0 var(--sp-3)', padding: '8px 12px', borderColor: 'rgba(242,184,75,0.35)' }}>
          <span className="qz-grow qz-xs" style={{ color: 'var(--text-2)' }}>Офлайн-кэш: показаны сохранённые позиции с телефона.</span>
          <button type="button" className="qz-btn is-sm" onClick={() => setReloadKey(k => k + 1)}><RefreshCw size={14} /> Обновить</button>
        </div>
      )}

      {source.status === 'error' && (
        <div className="qz-card is-warn" role="alert" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: 'var(--sp-2) 0 var(--sp-3)', padding: 'var(--sp-3)' }}>
          <AlertTriangle size={18} style={{ color: 'var(--warn)', flexShrink: 0, marginTop: 2 }} />
          <div className="qz-grow qz-small" style={{ color: 'var(--text-2)' }}>
            Сервер недоступен ({source.error}).{' '}
            {source.items.length ? 'Показаны демонстрационные позиции, цены условные.' : 'Подключитесь к сети, чтобы увидеть список.'}
          </div>
          <button type="button" className="qz-btn is-sm" onClick={() => setReloadKey(k => k + 1)}><RefreshCw size={15} /> Повторить</button>
        </div>
      )}

      {tab !== 'world' && source.status === 'loading' && visible.length === 0 && <SkeletonList count={3} height={tab === 'materials' ? 84 : 150} />}
      {tab !== 'world' && source.status === 'loading' && visible.length > 0 && (
        <div className="qz-xs qz-faint" style={{ margin: '0 0 6px' }}>Ищем…</div>
      )}

      {tab !== 'world' && source.status !== 'loading' && visible.length === 0 && source.status !== 'error' && (
        <EmptyState
          icon={tab === 'contractors' ? <Users size={28} /> : <Package size={28} />}
          title={debounced || category !== 'all' ? 'Ничего не найдено' : 'Список пуст'}
          text={debounced && category !== 'all' ? `В этой категории по запросу «${debounced}» ничего нет. Попробуйте искать по всем категориям.` : (debounced || category !== 'all' ? 'Измените запрос или категорию.' : 'Позиции появятся, когда их добавят на сервере.')}
          action={(debounced || category !== 'all') ? (
            <div className="qz-row" style={{ gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              {debounced && category !== 'all' && (
                <button type="button" className="qz-btn is-primary is-sm" onClick={() => setCategory('all')}>
                  Найти «{debounced}» во всех категориях
                </button>
              )}
              {tab === 'materials' && debounced.length >= 2 && (
                <button type="button" className="qz-btn is-sm" onClick={() => openGlobalSearch(debounced)}>
                  <Globe size={15} /> Искать на {MARKETPLACES.length} площадках
                </button>
              )}
              <button type="button" className="qz-btn is-sm" onClick={() => { setQuery(''); setDebounced(''); setCategory('all'); }}>Сбросить фильтры</button>
            </div>
          ) : null}
        />
      )}

      {/* Persistent Cart Bar when cart is non-empty */}
      {cart.length > 0 && tab !== 'contractors' && (
        <button type="button" className="mkc-cart-bar" onClick={() => setShowCart(true)}>
          <span className="qz-row" style={{ gap: 8, minWidth: 0 }}>
            <ShoppingCart size={18} style={{ color: '#fbbf24', flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Корзина ({cart.length}) · {formatPrice(selectedCartTotal, currency)}
            </span>
          </span>
          <span style={{ fontSize: 12, fontWeight: 750, color: '#fde68a', whiteSpace: 'nowrap' }}>
            Выбрать ({selectedCartItems.length}) →
          </span>
        </button>
      )}

      {/* Materials — 2-column website-style cards */}
      {tab === 'materials' && visible.length > 0 && (
        <>
          {debounced.length >= 2 && (
            <button
              type="button"
              className="qz-card"
              onClick={() => openGlobalSearch(debounced)}
              style={{
                width: '100%', padding: '10px 12px', marginBottom: 8, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                borderColor: 'rgba(56,189,248,0.45)',
                background: 'linear-gradient(155deg, rgba(56,189,248,0.14), rgba(52,37,104,0.45))'
              }}
            >
              <img src={worldIcon} alt="" width={28} height={28} style={{ objectFit: 'contain', flexShrink: 0 }} />
              <span className="qz-grow">
                <strong className="qz-small" style={{ display: 'block', color: '#e0f2fe' }}>Найти «{debounced}» в глобальном поиске</strong>
                <span className="qz-xs qz-faint">Kaspi, Ozon, WB, AliExpress, Temu и ещё {MARKETPLACES.length - 5} площадок →</span>
              </span>
            </button>
          )}
          <div className="mkc-toolbar">
            {!materials.demo && (
              <div className="qz-xs qz-faint">
                {(debounced || category !== 'all')
                  ? (materials.filtered > visible.length
                    ? `Найдено ${materials.filtered.toLocaleString('ru-RU')} (пок. ${visible.length})`
                    : `Найдено: ${visible.length}`)
                  : (materials.total > visible.length
                    ? `Показано ${visible.length} из ${materials.total.toLocaleString('ru-RU')}`
                    : `Показано: ${visible.length}`)}
              </div>
            )}
            <label className="mkc-sort-wrap">
              <span className="qz-xs qz-faint">Сортировка:</span>
              <select
                aria-label="Сортировка материалов"
                className="mkc-sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="">По популярности</option>
                <option value="price_asc">Сначала дешевле</option>
                <option value="price_desc">Сначала дороже</option>
                <option value="name">По названию</option>
              </select>
            </label>
          </div>
          <div className="mkc-grid">
            {visible.map(item => {
              const added = addedIds.has(item.id);
              const qty = getCardQty(item.id);
              const hasPhoto = Boolean(item.photo) && !brokenPhotos[item.id];
              return (
                <div
                  key={item.id}
                  className="mkc-card"
                  onClick={() => setDetail({ kind: 'material', item })}
                >
                  <div className="mkc-banner">
                    {hasPhoto ? (
                      <img
                        className="mkc-photo"
                        src={`${BASE}${item.photo}`}
                        alt=""
                        loading="lazy"
                        onError={() => setBrokenPhotos(prev => ({ ...prev, [item.id]: true }))}
                      />
                    ) : (
                      <span className="mkc-unit-pill">Фото нет · {item.unit}</span>
                    )}
                    <div className="mkc-banner-scrim" />
                    <span className="mkc-icon-chip" aria-hidden="true">
                      <img src={matIcon(item.categoryIcon)} alt="" width={20} height={20} style={{ objectFit: 'contain' }} loading="lazy" />
                    </span>
                    <span className="mkc-ref-badge">
                      {materials.demo ? 'Демо цена' : 'Справочная цена'}
                    </span>
                  </div>

                  <div className="mkc-body">
                    <div className="mkc-title">{item.name}</div>
                    <div className="mkc-price-box">
                      <span className="mkc-price-val">{formatPrice(item.price, currency)}</span>
                      <span className="mkc-price-unit">за {item.unit}</span>
                    </div>

                    <div className="mkc-controls" onClick={(e) => e.stopPropagation()}>
                      <div className="mkc-buy-row">
                        <div className="mkc-stepper" aria-label="Количество">
                          <button type="button" onClick={() => stepCardQty(item.id, -1)} aria-label="Уменьшить">−</button>
                          <span>{qty}</span>
                          <button type="button" onClick={() => stepCardQty(item.id, 1)} aria-label="Увеличить">+</button>
                        </div>
                        <button
                          type="button"
                          className={`mkc-btn-cart${added ? ' is-ok' : ''}`}
                          onClick={() => addToCart('material', item, qty)}
                          aria-label={`В корзину: ${item.name}`}
                        >
                          {added ? <Check size={13} /> : <ShoppingCart size={13} />}
                          <span>{added ? 'Готово' : 'В корзину'}</span>
                        </button>
                      </div>
                      <div className="mkc-foot">
                        <button type="button" className="mkc-btn-detail" onClick={() => setDetail({ kind: 'material', item })}>
                          <span>Подробнее</span>
                          <ArrowRight size={12} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="mkc-btn-ext"
                          onClick={() => openGlobalSearch(item.name)}
                          aria-label={`Найти на площадках: ${item.name}`}
                          title="Найти на 47 площадках"
                        >
                          <ArrowUpRight size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Equipment — 2-column website-style cards */}
      {source.status !== 'loading' && tab === 'equipment' && visible.length > 0 && (
        <>
          <div className="mkc-toolbar">
            <div className="qz-xs qz-faint">Техники: {visible.length}</div>
            <label className="mkc-sort-wrap">
              <span className="qz-xs qz-faint">Сортировка:</span>
              <select
                aria-label="Сортировка техники"
                className="mkc-sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="">По умолчанию</option>
                <option value="price_asc">Сначала дешевле</option>
                <option value="price_desc">Сначала дороже</option>
                <option value="name">По названию</option>
              </select>
            </label>
          </div>
          <div className="mkc-grid">
            {visible.map(eq => {
              const tel = telHref(eq.ownerPhone);
              const free = /доступ|свобод|available/i.test(eq.status);
              const added = addedIds.has(eq.id);
              const qty = getCardQty(eq.id);
              const hasImg = Boolean(eq.image) && !equipment.demo && !brokenPhotos[`eq_${eq.id}`];
              const mainPrice = eq.pricePerHour > 0 ? eq.pricePerHour : eq.pricePerDay;
              const mainUnit = eq.pricePerHour > 0 ? 'час' : 'смену';
              return (
                <div key={eq.id} className="mkc-card" onClick={() => setDetail({ kind: 'equipment', item: eq })}>
                  <div className="mkc-banner">
                    {hasImg ? (
                      <img
                        className="mkc-photo"
                        src={eq.image}
                        alt=""
                        loading="lazy"
                        onError={() => setBrokenPhotos(prev => ({ ...prev, [`eq_${eq.id}`]: true }))}
                      />
                    ) : (
                      <span className="mkc-unit-pill">{eq.city || 'Спецтехника'}</span>
                    )}
                    <div className="mkc-banner-scrim" />
                    <span className="mkc-icon-chip" aria-hidden="true">
                      <img src={eqIcon(eq.categoryIcon)} alt="" width={20} height={20} style={{ objectFit: 'contain' }} loading="lazy" />
                    </span>
                    <span className="mkc-ref-badge" style={free ? { borderColor: 'rgba(52,211,153,0.45)', color: '#a7f3d0' } : undefined}>
                      {eq.status || (equipment.demo ? 'Демо' : 'В аренду')}
                    </span>
                  </div>

                  <div className="mkc-body">
                    <div className="mkc-title">{eq.name}</div>
                    <div className="mkc-price-box">
                      {mainPrice > 0 ? (
                        <>
                          <span className="mkc-price-val">{formatPrice(mainPrice, currency)}</span>
                          <span className="mkc-price-unit">за {mainUnit}</span>
                        </>
                      ) : (
                        <span className="mkc-price-unit">Цена по запросу</span>
                      )}
                    </div>

                    <div className="mkc-controls" onClick={(e) => e.stopPropagation()}>
                      <div className="mkc-buy-row">
                        <div className="mkc-stepper" aria-label="Смен или часов">
                          <button type="button" onClick={() => stepCardQty(eq.id, -1)} aria-label="Уменьшить">−</button>
                          <span>{qty}</span>
                          <button type="button" onClick={() => stepCardQty(eq.id, 1)} aria-label="Увеличить">+</button>
                        </div>
                        <button
                          type="button"
                          className={`mkc-btn-cart${added ? ' is-ok' : ''}`}
                          onClick={() => addToCart('equipment', eq, qty)}
                          aria-label={`В корзину: ${eq.name}`}
                        >
                          {added ? <Check size={13} /> : <ShoppingCart size={13} />}
                          <span>{added ? 'Готово' : 'В корзину'}</span>
                        </button>
                      </div>
                      <div className="mkc-foot">
                        <button type="button" className="mkc-btn-detail" onClick={() => setDetail({ kind: 'equipment', item: eq })}>
                          <span>Подробнее</span>
                          <ArrowRight size={12} aria-hidden="true" />
                        </button>
                        {tel && !equipment.demo ? (
                          <a className="mkc-btn-ext" href={tel} aria-label="Позвонить владельцу" title="Позвонить">
                            <Phone size={13} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="mkc-btn-ext"
                            onClick={() => openGlobalSearch(eq.name)}
                            aria-label="Найти в мире"
                          >
                            <ArrowUpRight size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Contractors / brigades */}
      {source.status !== 'loading' && tab === 'contractors' && visible.length > 0 && (
        <div style={{ display: 'grid', gap: 'var(--sp-3)' }}>
          {contractors.total > visible.length && <div className="qz-xs qz-faint">Показано {visible.length} из {contractors.total}</div>}
          {visible.map(c => {
            const tel = telHref(c.phone);
            return (
              <div key={c.id} className="qz-card" style={{ padding: 'var(--sp-3)' }}>
                <div className="qz-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <IconBox src={roleIcon} size={44} radius={12} />
                  <div className="qz-grow" style={{ minWidth: 0 }}>
                    <div className="qz-h3" style={{ overflowWrap: 'anywhere' }}>{c.name}</div>
                    {c.companyName && c.companyName !== c.name && <div className="qz-small qz-muted">{c.companyName}</div>}
                  </div>
                  <Rating value={c.rating} />
                </div>
                <div className="qz-row qz-small qz-muted" style={{ flexWrap: 'wrap', gap: '2px 12px', marginTop: 8 }}>
                  {c.foreman && <span>Бригадир: {c.foreman}</span>}
                  {c.size > 0 && <span className="num">{c.size} чел.</span>}
                  {c.city && <span className="qz-row" style={{ gap: 3 }}><MapPin size={13} aria-hidden="true" />{c.city}</span>}
                </div>
                {c.skills.length > 0 && (
                  <div className="qz-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {c.skills.slice(0, 6).map(s => <span key={s} className="qz-tag">{s}</span>)}
                  </div>
                )}
                {(tel || c.email) && (
                  <div className="qz-row" style={{ marginTop: 10, gap: 8 }}>
                    {tel && <a className="qz-btn is-ok is-sm" href={tel}><Phone size={16} /> Позвонить</a>}
                    {c.email && <a className="qz-btn is-sm" href={`mailto:${c.email}`}>Написать</a>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Unified Global Search (QazGost + Live Stores + 47 Marketplaces) */}
      {tab === 'world' && (
        <div style={{ display: 'grid', gap: 10 }}>
          {/* Compact City + Regions + Speed + 47 Stores Filter Strip */}
          <div className="qz-chips" role="group" aria-label="Город и страны доставки" style={{ margin: 0, alignItems: 'center' }}>
            <select
              aria-label="Город доставки"
              value={worldCityId}
              onChange={(e) => setWorldCityId(e.target.value)}
              className="qz-chip"
              style={{ padding: '4px 10px', minHeight: 30, fontSize: 12, fontWeight: 650 }}
            >
              {DELIVERY_CITIES.map(c => <option key={c.id} value={c.id}>{c.flag} {c.name}</option>)}
            </select>
            <button
              type="button"
              className={`qz-chip${showWorldStores || selectedWorldStoreIds.length > 0 || worldSpeed !== 'all' ? ' is-active' : ''}`}
              aria-expanded={showWorldStores}
              onClick={() => setShowWorldStores(v => !v)}
              style={{ padding: '4px 10px', minHeight: 30, fontSize: 12, fontWeight: 700 }}
            >
              🌍 Площадки: {selectedWorldStoreIds.length > 0 ? `${selectedWorldStoreIds.length} выбр.` : `Все (${worldStoresMatching.length})`} {showWorldStores ? '▲' : '▼'}
            </button>
            <button
              type="button"
              className={`qz-chip${worldRegions.length === 0 ? ' is-active' : ''}`}
              onClick={() => setWorldRegions([])}
              style={{ padding: '4px 10px', minHeight: 30, fontSize: 12 }}
            >
              Все страны ({MARKETPLACES.length})
            </button>
            {REGIONS.map(([id, label, flag]) => {
              const on = worldRegions.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={`qz-chip${on ? ' is-active' : ''}`}
                  onClick={() => setWorldRegions(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])}
                  style={{ padding: '4px 10px', minHeight: 30, fontSize: 12 }}
                >
                  {flag} {label}
                </button>
              );
            })}
          </div>

          {/* All 47 Marketplaces tucked neatly inside the Filter Panel */}
          {showWorldStores && (
            <div className="qz-card" style={{ padding: 12, borderColor: 'rgba(139,92,246,0.35)', display: 'grid', gap: 8 }}>
              <div className="qz-chips" role="group" aria-label="Срок доставки" style={{ margin: 0 }}>
                {[
                  ['all', 'Любой срок'],
                  ['fast', '⚡ 1–4 дн.'],
                  ['medium', '🚚 4–10 дн.'],
                  ['slow', '✈️ 10–30+ дн.']
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`qz-chip${worldSpeed === id ? ' is-active' : ''}`}
                    onClick={() => setWorldSpeed(id)}
                    style={{ padding: '3px 9px', minHeight: 28, fontSize: 11.5 }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="qz-row" style={{ gap: 6 }}>
                <input
                  type="search"
                  className="qz-input"
                  value={worldStoreQ}
                  onChange={(e) => setWorldStoreQ(e.target.value)}
                  placeholder="Поиск площадки: Kaspi, Ozon, WB, AliExpress..."
                  aria-label="Поиск площадки в фильтре"
                  style={{ height: 34, padding: '0 10px', fontSize: 12.5, flex: 1 }}
                />
                {selectedWorldStoreIds.length > 0 && (
                  <button
                    type="button"
                    className="qz-btn is-sm"
                    onClick={() => setSelectedWorldStoreIds([])}
                    style={{ minHeight: 34, fontSize: 11.5 }}
                  >
                    Сброс ({selectedWorldStoreIds.length})
                  </button>
                )}
              </div>

              <div style={{ display: 'grid', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {worldStoresInFilter.map(mp => {
                  const deliv = estimateDelivery(mp, worldCityId);
                  const picked = selectedWorldStoreIds.includes(mp.id);
                  const href = searchUrl(mp, debounced || 'стройматериалы');
                  return (
                    <div
                      key={mp.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', borderRadius: 10,
                        border: picked ? '1px solid rgba(251,191,36,0.55)' : '1px solid rgba(255,255,255,0.09)',
                        background: picked ? 'rgba(251,191,36,0.09)' : 'rgba(255,255,255,0.025)'
                      }}
                    >
                      <input
                        type="checkbox"
                        className="mkc-cart-check"
                        style={{ marginTop: 0, width: 17, height: 17 }}
                        checked={picked}
                        aria-label={`Выбрать ${mp.name}`}
                        onChange={() => setSelectedWorldStoreIds(prev => prev.includes(mp.id) ? prev.filter(x => x !== mp.id) : [...prev, mp.id])}
                      />
                      <span style={{ fontSize: 17, lineHeight: 1, flexShrink: 0 }} aria-hidden="true">{mp.flag}</span>
                      <div className="qz-grow" style={{ minWidth: 0 }}>
                        <div className="qz-small" style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {mp.name}
                        </div>
                        <div className="qz-xs qz-faint" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {deliv.icon} {deliv.label} · {deliv.method}
                        </div>
                      </div>
                      <a
                        className="mkc-btn-ext"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Найти на ${mp.name}`}
                        style={{ textDecoration: 'none' }}
                      >
                        <ArrowUpRight size={14} />
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Popular quick queries (hidden immediately as soon as user starts typing) */}
          {!query.trim() && (
            <div className="qz-card" style={{ padding: '10px 12px' }}>
              <div className="qz-xs qz-muted" style={{ marginBottom: 8, fontWeight: 650 }}>Быстрый глобальный поиск (материалы, техника, {MARKETPLACES.length} площадок):</div>
              <div className="qz-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {['кран', 'цемент', 'арматура', 'экскаватор', 'перфоратор', 'смеситель', 'керамогранит', 'дверная ручка'].map(term => (
                  <button
                    key={term}
                    type="button"
                    className="qz-chip"
                    onClick={() => { setQuery(term); setDebounced(term); }}
                    style={{ padding: '5px 10px', minHeight: 30, fontSize: 12 }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Loading */}
          {debounced.length >= 2 && worldLive.status === 'loading' && (
            <>
              <div className="qz-xs qz-faint">Ищем «{debounced}» по базе QazGost и мировым площадкам…</div>
              <SkeletonList count={2} height={84} />
            </>
          )}

          {/* 1. Matching Equipment from QazGost */}
          {debounced.length >= 2 && worldLive.equip.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              <div className="qz-xs qz-faint">🏗️ Спецтехника QazGost ({worldLive.equip.length}):</div>
              {worldLive.equip.map(eq => (
                <div key={eq.id} className="qz-card" style={{ padding: 10, display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }} onClick={() => setDetail({ kind: 'equipment', item: eq })}>
                  {eq.image ? (
                    <img src={eq.image} alt="" loading="lazy" onError={(e) => { e.currentTarget.src = eqIcon(eq.categoryIcon); }} style={{ width: 48, height: 48, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} />
                  ) : (
                    <IconBox src={eqIcon(eq.categoryIcon)} size={48} />
                  )}
                  <div className="qz-grow" style={{ minWidth: 0 }}>
                    <div className="qz-h3" style={{ fontSize: 13.5, lineHeight: 1.25 }}>{eq.name}</div>
                    <div className="qz-xs qz-faint">{eq.categoryLabel}{eq.city ? ` · ${eq.city}` : ''}</div>
                    {eq.pricePerDay > 0 && <div className="qz-amount" style={{ fontSize: 13.5, marginTop: 2 }}>{formatPrice(eq.pricePerDay, currency)} / смена</div>}
                  </div>
                  <div className="qz-row" style={{ gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                    {telHref(eq.ownerPhone) && (
                      <a className="qz-btn is-ok is-sm" href={telHref(eq.ownerPhone)} aria-label="Позвонить"><Phone size={14} /></a>
                    )}
                    <button type="button" className="mkc-btn-cart" style={{ flex: 'none', padding: '0 10px' }} onClick={() => addToCart('equipment', eq, 1)}>
                      <ShoppingCart size={13} /> В корзину
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 2. Matching Materials from QazGost PriceDB */}
          {debounced.length >= 2 && worldLive.mats.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              <div className="qz-xs qz-faint">📦 Материалы из базы QazGost ({worldLive.mats.length}):</div>
              <div className="mkc-grid">
                {worldLive.mats.map(item => {
                  const added = addedIds.has(item.id);
                  const qty = getCardQty(item.id);
                  const hasPhoto = Boolean(item.photo) && !brokenPhotos[item.id];
                  return (
                    <div key={item.id} className="mkc-card" onClick={() => setDetail({ kind: 'material', item })}>
                      <div className="mkc-banner" style={{ height: 68 }}>
                        {hasPhoto ? (
                          <img className="mkc-photo" src={`${BASE}${item.photo}`} alt="" loading="lazy" onError={() => setBrokenPhotos(prev => ({ ...prev, [item.id]: true }))} />
                        ) : (
                          <span className="mkc-unit-pill">Фото нет · {item.unit}</span>
                        )}
                        <div className="mkc-banner-scrim" />
                        <span className="mkc-icon-chip" aria-hidden="true">
                          <img src={matIcon(item.categoryIcon)} alt="" width={18} height={18} style={{ objectFit: 'contain' }} loading="lazy" />
                        </span>
                      </div>
                      <div className="mkc-body">
                        <div className="mkc-title">{item.name}</div>
                        <div className="mkc-price-box">
                          <span className="mkc-price-val">{formatPrice(item.price, currency)}</span>
                          <span className="mkc-price-unit">за {item.unit}</span>
                        </div>
                        <div className="mkc-controls" onClick={(e) => e.stopPropagation()}>
                          <div className="mkc-buy-row">
                            <div className="mkc-stepper">
                              <button type="button" onClick={() => stepCardQty(item.id, -1)} aria-label="Уменьшить">−</button>
                              <span>{qty}</span>
                              <button type="button" onClick={() => stepCardQty(item.id, 1)} aria-label="Увеличить">+</button>
                            </div>
                            <button type="button" className={`mkc-btn-cart${added ? ' is-ok' : ''}`} onClick={() => addToCart('material', item, qty)}>
                              {added ? <Check size={13} /> : <ShoppingCart size={13} />}
                              <span>{added ? 'Готово' : 'В корзину'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Live global catalog cards (/api/v1/marketplace/global-search) */}
          {debounced.length >= 2 && filteredWorldLiveItems.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              <div className="qz-xs qz-faint">🌐 Живые товары с мировых площадок ({filteredWorldLiveItems.length}):</div>
              {filteredWorldLiveItems.map(p => (
                <div key={p.id} className="qz-card" style={{ padding: 'var(--sp-3)', display: 'flex', gap: 12, alignItems: 'center' }}>
                  {p.image ? (
                    <img src={p.image} alt="" loading="lazy" style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'contain', background: '#fff', padding: 4, flexShrink: 0 }} />
                  ) : (
                    <IconBox src={worldIcon} size={52} />
                  )}
                  <div className="qz-grow" style={{ minWidth: 0 }}>
                    <div className="qz-h3" style={{ fontSize: 13.5, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{p.title}</div>
                    <div className="qz-xs qz-faint" style={{ marginTop: 2 }}>{p.flag} {p.store} · ⏱ {p.deliveryMin}–{p.deliveryMax} дн.</div>
                    {p.priceKzt > 0 && (
                      <div className="qz-amount" style={{ fontSize: 'var(--fs-md)', marginTop: 4 }}>
                        {formatPrice(p.priceKzt, currency)}
                        {p.priceOriginal && <span className="qz-xs qz-faint" style={{ marginLeft: 6, fontWeight: 500 }}>({p.priceOriginal})</span>}
                      </div>
                    )}
                  </div>
                  <a className="qz-btn is-primary is-sm" href={p.url} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }}>
                    Заказать <ExternalLink size={14} />
                  </a>
                </div>
              ))}
            </div>
          )}

          {/* 4. Matching Contractors */}
          {debounced.length >= 2 && worldLive.crew.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              <div className="qz-xs qz-faint">👷 Бригады ({worldLive.crew.length}):</div>
              {worldLive.crew.map(c => (
                <div key={c.id} className="qz-card" style={{ padding: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
                  <IconBox src={roleIcon} size={42} />
                  <div className="qz-grow" style={{ minWidth: 0 }}>
                    <div className="qz-h3" style={{ fontSize: 13.5 }}>{c.name}</div>
                    <div className="qz-xs qz-faint">{[c.city, c.foreman].filter(Boolean).join(' · ')}</div>
                  </div>
                  {telHref(c.phone) && <a className="qz-btn is-ok is-sm" href={telHref(c.phone)}><Phone size={14} /> Позвонить</a>}
                </div>
              ))}
            </div>
          )}

          {/* When no inline results matched or user wants direct marketplace filter */}
          {debounced.length >= 2 && worldLive.status === 'ready' && filteredWorldLiveItems.length === 0 && worldLive.mats.length === 0 && worldLive.equip.length === 0 && worldLive.crew.length === 0 && (
            <div className="qz-card" style={{ padding: 14, textAlign: 'center', display: 'grid', gap: 8 }}>
              <div className="qz-small" style={{ fontWeight: 700 }}>По запросу «{debounced}» локальных карточек не найдено</div>
              <div className="qz-xs qz-muted">Откройте фильтр «🌍 Площадки», чтобы выбрать магазин и перейти к прямому поиску на {worldMarketplaces.length} мировых площадках.</div>
              <button type="button" className="qz-btn is-primary is-sm" style={{ justifySelf: 'center' }} onClick={() => setShowWorldStores(true)}>
                🌍 Открыть фильтр площадок ({worldStoresMatching.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Detail Bottom Sheet */}
      {detail && (
        <div className="qz-scrim" onClick={() => setDetail(null)} role="presentation">
          <section className="qz-sheet" role="dialog" aria-modal="true" aria-label={detail.item.name} onClick={(e) => e.stopPropagation()} style={{ padding: 18 }}>
            {detail.kind === 'material' && detail.item.photo && !brokenPhotos[detail.item.id] && (
              <div className="mkc-banner" style={{ height: 120, borderRadius: 12, marginBottom: 12 }}>
                <img className="mkc-photo" src={`${BASE}${detail.item.photo}`} alt="" onError={() => setBrokenPhotos(prev => ({ ...prev, [detail.item.id]: true }))} />
                <div className="mkc-banner-scrim" />
                <span className="mkc-ref-badge">Справочная цена</span>
              </div>
            )}
            <div className="qz-row" style={{ alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
              <IconBox
                src={detail.kind === 'material' ? matIcon(detail.item.categoryIcon) : eqIcon(detail.item.categoryIcon)}
                size={52}
              />
              <div className="qz-grow" style={{ minWidth: 0 }}>
                <h2 className="qz-h2" style={{ fontSize: 17, lineHeight: 1.25 }}>{detail.item.name}</h2>
                <p className="qz-small qz-muted" style={{ marginTop: 3 }}>
                  {detail.kind === 'material' ? detail.item.category : (detail.item.categoryLabel || detail.item.category)}
                </p>
              </div>
              <button type="button" className="qz-iconbtn" aria-label="Закрыть" onClick={() => setDetail(null)}><X size={20} /></button>
            </div>
            {detail.kind === 'material' ? (
              <div className="mkc-price-box" style={{ padding: '10px 12px', marginBottom: 14, display: 'block', borderRadius: '0 10px 10px 0' }}>
                <div className="mkc-price-val" style={{ fontSize: 20 }}>
                  {formatPrice(detail.item.price, currency)} <span className="mkc-price-unit" style={{ fontSize: 13 }}>за {detail.item.unit}</span>
                </div>
                {currency !== 'KZT' && (
                  <div className="qz-xs qz-faint" style={{ marginTop: 4 }}>Базовая цена: {formatPrice(detail.item.price, 'KZT')}</div>
                )}
                <div className="qz-xs qz-muted" style={{ marginTop: 6 }}>Единица измерения: {detail.item.unit} · База расценок QazGost</div>
              </div>
            ) : (
              <div className="qz-card" style={{ padding: 12, marginBottom: 14, display: 'grid', gap: 6 }}>
                {detail.item.pricePerHour > 0 && <div className="qz-amount" style={{ fontSize: 18 }}>{formatPrice(detail.item.pricePerHour, currency)} / час</div>}
                {detail.item.pricePerDay > 0 && <div className="qz-small qz-muted">{formatPrice(detail.item.pricePerDay, currency)} / смена</div>}
                {detail.item.city && <div className="qz-small">Город: {detail.item.city}</div>}
                {detail.item.capacity && <div className="qz-small">Характеристика: {detail.item.capacity}</div>}
                {detail.item.plateNumber && <div className="qz-small">Госномер: {detail.item.plateNumber}</div>}
                {detail.item.ownerName && <div className="qz-small">Владелец: {detail.item.ownerName}</div>}
              </div>
            )}
            <div style={{ display: 'grid', gap: 8 }}>
              <div className="mkc-buy-row" style={{ gap: 8 }}>
                <div className="mkc-stepper" style={{ height: 42 }}>
                  <button type="button" style={{ width: 32 }} onClick={() => stepCardQty(detail.item.id, -1)} aria-label="Уменьшить">−</button>
                  <span style={{ minWidth: 28, fontSize: 14 }}>{getCardQty(detail.item.id)}</span>
                  <button type="button" style={{ width: 32 }} onClick={() => stepCardQty(detail.item.id, 1)} aria-label="Увеличить">+</button>
                </div>
                <button
                  type="button"
                  className="mkc-btn-cart"
                  style={{ height: 42, fontSize: 14 }}
                  onClick={() => { addToCart(detail.kind, detail.item); setDetail(null); setShowCart(true); }}
                >
                  <ShoppingCart size={17} /> Добавить в корзину
                </button>
              </div>
              {detail.kind === 'equipment' && telHref(detail.item.ownerPhone) && (
                <a className="qz-btn is-ok is-block" href={telHref(detail.item.ownerPhone)}><Phone size={18} /> Позвонить владельцу</a>
              )}
              <button type="button" className="qz-btn is-block" onClick={() => { const t = detail.item.name; setDetail(null); openGlobalSearch(t); }}>
                <Globe size={18} /> Найти и заказать на {MARKETPLACES.length} площадках мира
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Cart Bottom Sheet with Checkboxes */}
      {showCart && (
        <div className="qz-scrim" onClick={() => setShowCart(false)} role="presentation">
          <section className="qz-sheet" role="dialog" aria-modal="true" aria-label="Корзина маркетплейса" onClick={(e) => e.stopPropagation()} style={{ padding: 18 }}>
            <div className="qz-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div className="qz-row" style={{ gap: 8 }}>
                <ShoppingCart size={20} style={{ color: '#fbbf24' }} />
                <h2 className="qz-h2" style={{ fontSize: 18 }}>Корзина ({cart.length})</h2>
              </div>
              <div className="qz-row" style={{ gap: 6 }}>
                {cart.length > 0 && (
                  <button type="button" className="qz-btn is-sm" onClick={() => { setCart([]); setShowCart(false); }}>
                    Очистить
                  </button>
                )}
                <button type="button" className="qz-iconbtn" aria-label="Закрыть корзину" onClick={() => setShowCart(false)}><X size={20} /></button>
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="qz-small qz-muted" style={{ padding: '16px 0', textAlign: 'center' }}>
                Корзина пуста. Добавьте материалы или технику из карточек.
              </div>
            ) : (
              <>
                <div className="qz-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                  <label className="qz-row qz-small" style={{ gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      className="mkc-cart-check"
                      checked={selectedCartItems.length === cart.length && cart.length > 0}
                      onChange={() => {
                        const allOn = selectedCartItems.length === cart.length;
                        setCart(prev => prev.map(x => ({ ...x, selected: !allOn })));
                      }}
                    />
                    <span>Выбрать все ({selectedCartItems.length} из {cart.length})</span>
                  </label>
                  <span className="qz-xs qz-faint">Отметьте нужные позиции</span>
                </div>

                <div style={{ display: 'grid', gap: 8, maxHeight: '46vh', overflowY: 'auto', marginBottom: 14 }}>
                  {cart.map(row => {
                    const checked = row.selected !== false;
                    return (
                      <div key={`${row.kind}_${row.id}`} className="mkc-cart-row" style={{ opacity: checked ? 1 : 0.6 }}>
                        <input
                          type="checkbox"
                          className="mkc-cart-check"
                          checked={checked}
                          aria-label={`Выбрать ${row.name}`}
                          onChange={() => setCart(prev => prev.map(x => (x.id === row.id && x.kind === row.kind ? { ...x, selected: !checked } : x)))}
                        />
                        <IconBox src={row.kind === 'equipment' ? eqIcon(row.categoryIcon) : matIcon(row.categoryIcon)} size={38} radius={10} />
                        <div className="qz-grow" style={{ minWidth: 0 }}>
                          <div className="qz-small" style={{ fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{row.name}</div>
                          <div className="qz-xs qz-faint" style={{ marginTop: 2 }}>
                            {formatPrice(row.price, currency)} за {row.unit}
                          </div>
                          <div className="qz-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 8 }}>
                            <div className="mkc-stepper" style={{ height: 28 }}>
                              <button
                                type="button"
                                aria-label="Уменьшить количество"
                                onClick={() => setCart(prev => prev.map(x => (x.id === row.id && x.kind === row.kind ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}
                              >−</button>
                              <span>{row.qty}</span>
                              <button
                                type="button"
                                aria-label="Увеличить количество"
                                onClick={() => setCart(prev => prev.map(x => (x.id === row.id && x.kind === row.kind ? { ...x, qty: Math.min(999, x.qty + 1) } : x)))}
                              >+</button>
                            </div>
                            <strong className="qz-amount" style={{ fontSize: 13.5, color: '#fbbf24' }}>
                              {formatPrice((row.price || 0) * (row.qty || 1), currency)}
                            </strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="qz-iconbtn"
                          style={{ width: 30, height: 30, color: 'var(--text-2)' }}
                          aria-label={`Удалить ${row.name}`}
                          onClick={() => setCart(prev => prev.filter(x => !(x.id === row.id && x.kind === row.kind)))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="mkc-price-box" style={{ padding: '10px 12px', marginBottom: 12, justifyContent: 'space-between', borderRadius: 10 }}>
                  <span className="qz-small" style={{ color: '#e2e8f0' }}>Выбрано {selectedCartItems.length} поз.:</span>
                  <span className="mkc-price-val" style={{ fontSize: 17 }}>{formatPrice(selectedCartTotal, currency)}</span>
                </div>

                <button
                  type="button"
                  disabled={selectedCartItems.length === 0}
                  className="mkc-btn-cart"
                  style={{ width: '100%', height: 44, fontSize: 14, opacity: selectedCartItems.length === 0 ? 0.5 : 1 }}
                  onClick={checkoutSelected}
                >
                  {onAddItem
                    ? `Оформить выбранные (${selectedCartItems.length}) →`
                    : (copiedNotice ? 'Смета скопирована ✓' : `Скопировать выбранные (${selectedCartItems.length})`)}
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
