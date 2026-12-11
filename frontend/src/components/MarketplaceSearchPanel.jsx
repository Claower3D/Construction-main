import React, { useEffect, useMemo, useState } from 'react';
import {
  MARKETPLACES,
  REGIONS,
  DELIVERY_CITIES,
  WORLD_CATEGORIES,
  MATERIAL_QUERIES,
  queryFor,
  searchUrl,
  marketplacesFor,
  estimateDelivery,
  quickMarketplaces,
} from '../data/marketplaces';
import { authHeaders } from '../services/platformUtils';
import { useMarketplaceCurrency } from '../utils/currency';
import { useMaterialOffers } from './MaterialOffersPanel';
import './MarketplaceSearchPanel.css';

function storesWord(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'площадка';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'площадки';
  return 'площадок';
}

const CAT_LABEL = Object.fromEntries(WORLD_CATEGORIES.map((c) => [c.id, `${c.icon} ${c.label}`]));

const CATEGORY_IMG_MAP = [
  [/jbi/, '/images/products/zhbi.jpg'],
  [/mix|plaster|screed|putty|cement/, '/images/products/cement.jpg'],
  [/brick|block|masonry/, '/images/products/blocks.jpg'],
  [/metal|rebar|steel|weld/, '/images/products/metal.jpg'],
  [/aggregat|bulk|concrete/, '/images/products/bulk.jpg'],
  [/insulat|waterproof|soundproof/, '/images/products/insulation.jpg'],
  [/roof|facade/, '/images/products/roofing.jpg'],
  [/drywall|ceiling/, '/images/products/drywall.jpg'],
  [/cable|electr|light/, '/images/products/electric_cables.jpg'],
  [/switch|smart|socket/, '/images/products/electric_switches.jpg'],
  [/sewe|drain/, '/images/products/sewer.jpg'],
  [/water|pipe/, '/images/products/water.jpg'],
  [/plumb|sanit|faucet/, '/images/products/plumbing.jpg'],
  [/heat|radiat/, '/images/products/heating.jpg'],
  [/tool|drill/, '/images/products/tools.jpg'],
  [/fasten|metiz|screw|door|lock|handle/, '/images/products/fasteners.jpg'],
  [/paint/, '/images/products/paint.jpg'],
  [/floor|tile|laminat/, '/images/products/flooring.jpg'],
];

function guessImage(cat, name) {
  const s = `${cat || ''} ${name || ''}`.toLowerCase();
  const hit = CATEGORY_IMG_MAP.find(([re]) => re.test(s));
  return hit ? hit[1] : '/images/products/tools.jpg';
}

export default function MarketplaceSearchPanel({ initialQuery = '', initialCity = '' }) {
  const { fmt: money } = useMarketplaceCurrency();
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [showSuggest, setShowSuggest] = useState(false);
  const [regions, setRegions] = useState([]);
  const [cityId, setCityId] = useState(() => {
    if (initialCity && initialCity !== 'all') {
      const found = DELIVERY_CITIES.find((c) => c.name === initialCity || c.id === initialCity);
      if (found) return found.id;
    }
    return 'almaty';
  });
  const [category, setCategory] = useState('all');
  const [speedFilter, setSpeedFilter] = useState('all'); // 'all' | 'fast' | 'medium' | 'slow'
  const [sourceTab, setSourceTab] = useState('all'); // 'all' | 'live' | 'catalog'
  const [showStoresFilter, setShowStoresFilter] = useState(false);
  const [storeFilterQ, setStoreFilterQ] = useState('');
  const [selectedStoreIds, setSelectedStoreIds] = useState([]);
  const [apiCards, setApiCards] = useState([]);
  const [liveItems, setLiveItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalProduct, setModalProduct] = useState(null);

  useEffect(() => {
    if (initialQuery) {
      setText(initialQuery);
      setQuery(initialQuery.trim());
    }
  }, [initialQuery]);

  useEffect(() => {
    if (initialCity && initialCity !== 'all') {
      const found = DELIVERY_CITIES.find((c) => c.name === initialCity || c.id === initialCity);
      if (found) setCityId(found.id);
    }
  }, [initialCity]);

  const activeCity = useMemo(
    () => DELIVERY_CITIES.find((c) => c.id === cityId) || DELIVERY_CITIES[0],
    [cityId]
  );

  // Автоподсказки при вводе в глобальную строку поиска
  const suggestions = useMemo(() => {
    const qLow = text.trim().toLowerCase();
    if (!qLow) return MATERIAL_QUERIES.slice(0, 8);
    return MATERIAL_QUERIES.filter(
      (m) => m.ru.toLowerCase().includes(qLow) || m.en.toLowerCase().includes(qLow)
    ).slice(0, 8);
  }, [text]);

  // Параллельный глобальный поиск:
  // 1) Прайс-база QazGost (23 864 позиции с ценой в выбранном городе)
  // 2) Живые товары с внешних открытых каталогов (/api/v1/marketplace/global-search)
  useEffect(() => {
    if (!query || query.length < 2) {
      setApiCards([]);
      setLiveItems([]);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);

    const priceParams = new URLSearchParams({
      type: 'material',
      q: query,
      limit: '12',
      unique: '1',
    });
    if (activeCity.country === 'kz') priceParams.set('region', activeCity.name);

    const pPrices = fetch(`/api/v1/prices?${priceParams.toString()}`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    const pGlobal = fetch(`/api/v1/marketplace/global-search?q=${encodeURIComponent(query)}&limit=12`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    Promise.all([pPrices, pGlobal]).then(([priceData, globalData]) => {
      if (cancelled) return;
      const dbItems = (priceData && Array.isArray(priceData.items) ? priceData.items : []).map((it) => ({
        id: `db-${it.code}`,
        title: it.name,
        searchTerm: it.name,
        priceKzt: Math.round(Number(it.price) || 0),
        unit: it.unit || 'шт',
        img: guessImage(it.category, it.name),
        source: `База QazGost · ${activeCity.name}`,
      }));
      const extItems = (globalData && Array.isArray(globalData.items) ? globalData.items : []);
      setApiCards(dbItems);
      setLiveItems(extItems);
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [query, activeCity]);

  const ours = useMaterialOffers({
    q: query,
    category: 'all',
    city: activeCity.country === 'kz' ? activeCity.name : 'all',
  });
  const ourItems = query ? (ours.items || []).slice(0, 6) : [];

  // Отбор площадок по странам и сроку доставки (полный список для чекбоксов фильтра)
  const regionSpeedMarketplaces = useMemo(() => {
    const base = marketplacesFor(regions);
    if (speedFilter === 'all') return base;
    return base.filter((m) => estimateDelivery(m, cityId).speed === speedFilter);
  }, [regions, speedFilter, cityId]);

  const filteredMarketplaces = useMemo(() => {
    if (!selectedStoreIds.length) return regionSpeedMarketplaces;
    const picked = new Set(selectedStoreIds);
    const narrowed = regionSpeedMarketplaces.filter((m) => picked.has(m.id));
    return narrowed.length ? narrowed : regionSpeedMarketplaces;
  }, [regionSpeedMarketplaces, selectedStoreIds]);

  const storesInPanel = useMemo(() => {
    const q = storeFilterQ.trim().toLowerCase();
    if (!q) return regionSpeedMarketplaces;
    return regionSpeedMarketplaces.filter((m) => `${m.name} ${m.note}`.toLowerCase().includes(q));
  }, [regionSpeedMarketplaces, storeFilterQ]);

  const filteredLiveItems = useMemo(() => {
    if (!selectedStoreIds.length) return liveItems;
    const activeNames = new Set(filteredMarketplaces.map((m) => m.name.toLowerCase()));
    return liveItems.filter((it) => {
      const s = String(it.store || '').toLowerCase();
      return activeNames.has(s) || filteredMarketplaces.some((m) => s.includes(m.name.toLowerCase().split(' ')[0]));
    });
  }, [liveItems, selectedStoreIds, filteredMarketplaces]);

  // Главная площадка для кнопки «Заказать» на карточке (первая подходящая из выбранных стран)
  const primaryStore = filteredMarketplaces[0] || MARKETPLACES[0];

  // Быстрые площадки на карточке (3 читаемые строки без обрезки названий)
  const cardStores = useMemo(() => {
    if (selectedStoreIds.length) return filteredMarketplaces.slice(0, 3);
    const quick = quickMarketplaces(regions);
    const list = speedFilter === 'all'
      ? quick
      : quick.filter((m) => estimateDelivery(m, cityId).speed === speedFilter);
    return (list.length ? list : filteredMarketplaces).slice(0, 3);
  }, [regions, speedFilter, cityId, filteredMarketplaces, selectedStoreIds]);

  // Карточки каталога: популярные + результаты базы QazGost
  const productCards = useMemo(() => {
    const qLow = query.toLowerCase();
    const curated = MATERIAL_QUERIES
      .filter((m) => (category === 'all' || m.cat === category))
      .filter((m) => !qLow || m.ru.toLowerCase().includes(qLow) || m.en.toLowerCase().includes(qLow))
      .map((m) => ({
        id: `cur-${m.id}`,
        title: m.ru.charAt(0).toUpperCase() + m.ru.slice(1),
        searchTerm: m.ru,
        priceKzt: m.priceKzt,
        unit: m.unit,
        img: m.img,
        badge: CAT_LABEL[m.cat] || '📦 Материал',
      }));

    if (!query) return curated;

    const combined = [...curated, ...apiCards];
    if (combined.length === 0) {
      return [{
        id: `custom-${query}`,
        title: query.charAt(0).toUpperCase() + query.slice(1),
        searchTerm: query,
        priceKzt: 0,
        unit: 'шт',
        img: guessImage('', query),
        badge: '🔍 Глобальный поиск',
      }];
    }
    return combined.slice(0, 18);
  }, [query, category, apiCards]);

  const runSearch = (term) => {
    const clean = String(term || '').trim();
    setText(clean);
    setQuery(clean);
    setShowSuggest(false);
  };

  const toggleRegion = (r) => setRegions((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
  const toggleStoreId = (id) => setSelectedStoreIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const kzCities = DELIVERY_CITIES.filter((c) => c.country === 'kz');
  const worldCities = DELIVERY_CITIES.filter((c) => c.country !== 'kz');
  const activeSearchTerm = query || (productCards[0] ? productCards[0].searchTerm : 'дверная ручка');

  const showLive = sourceTab === 'all' || sourceTab === 'live';
  const showCatalog = sourceTab === 'all' || sourceTab === 'catalog';

  return (
    <section className="mps">
      {/* Глобальная поисковая шапка в стиле QazGost */}
      <div className="mps-hero-box">
        <div className="mps-head">
          <h3>🌍 Глобальный поиск материалов и товаров ({MARKETPLACES.length} площадок)</h3>
          <p>
            Единый поиск по базе QazGost, поставщикам и мировым площадкам (Kaspi, AliExpress, Temu, Wildberries,
            Ozon, Комфорт, Лемана ПРО, Trendyol, OBI, Amazon, Home Depot, 1688). Кнопка <b>«Заказать →»</b> ведёт
            напрямую на страницу товара или запроса с точным расчётом доставки в <b>{activeCity.name}</b>.
          </p>
        </div>

        <form
          className="mps-form"
          onSubmit={(e) => { e.preventDefault(); runSearch(text); }}
        >
          <div className="mps-input-wrap">
            <span className="mps-input-ico" aria-hidden="true">🔍</span>
            <input
              className="mps-input"
              value={text}
              onFocus={() => setShowSuggest(true)}
              onBlur={() => setTimeout(() => setShowSuggest(false), 180)}
              onChange={(e) => { setText(e.target.value); setShowSuggest(true); }}
              placeholder="Найти любой товар: дверная ручка, кран, плитка, цемент, перфоратор…"
              aria-label="Глобальный поиск товара"
            />
            {text && (
              <button
                type="button"
                className="mps-input-x"
                aria-label="Очистить"
                onClick={() => runSearch('')}
              >✕</button>
            )}
            {showSuggest && suggestions.length > 0 && (
              <div className="mps-suggest" role="listbox">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="mps-suggest-item"
                    onMouseDown={() => runSearch(s.ru)}
                  >
                    <span>🔍 {s.ru}</span>
                    <small>~{money(s.priceKzt)}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          <select
            className="mps-city-select"
            value={cityId}
            onChange={(e) => setCityId(e.target.value)}
            aria-label="Город доставки"
          >
            <optgroup label="Казахстан (все 20 городов)">
              {kzCities.map((c) => (
                <option key={c.id} value={c.id}>{c.name} (KZ)</option>
              ))}
            </optgroup>
            <optgroup label="Другие страны">
              {worldCities.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </optgroup>
          </select>

          <button type="submit" className="mps-go">Найти везде</button>
        </form>

        {/* Компактная строка фильтров: Страны + Скорость доставки */}
        <div className="mps-filter-row">
          <div className="mps-regions" role="group" aria-label="Страны">
            <button type="button" className={regions.length === 0 ? 'on' : ''} onClick={() => setRegions([])}>
              Все страны ({MARKETPLACES.length})
            </button>
            {REGIONS.map(([id, name, flag]) => {
              const cnt = MARKETPLACES.filter((m) => m.region === id).length;
              return (
                <button
                  type="button"
                  key={id}
                  className={regions.includes(id) ? 'on' : ''}
                  aria-pressed={regions.includes(id)}
                  onClick={() => toggleRegion(id)}
                >
                  <span aria-hidden="true">{flag}</span>{name} <small>{cnt}</small>
                </button>
              );
            })}
          </div>

          <div className="mps-speed-pills" role="group" aria-label="Срок доставки">
            {[
              ['all', 'Любой срок'],
              ['fast', '⚡ 1–4 дн.'],
              ['medium', '🚚 4–10 дн.'],
              ['slow', '✈️ 10–30+ дн.'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={speedFilter === id ? 'on' : ''}
                onClick={() => setSpeedFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`mps-stores-trigger${showStoresFilter || selectedStoreIds.length > 0 ? ' on' : ''}`}
            aria-expanded={showStoresFilter}
            onClick={() => setShowStoresFilter((v) => !v)}
          >
            🌍 Площадки: {selectedStoreIds.length > 0 ? `выбрано ${selectedStoreIds.length}` : `Все (${regionSpeedMarketplaces.length})`} {showStoresFilter ? '▲' : '▼'}
          </button>
        </div>

        {/* Все 47 площадок внутри фильтра — чекбоксы отбора и быстрый переход */}
        {showStoresFilter && (
          <div className="mps-stores-panel" role="region" aria-label="Фильтр площадок мира">
            <div className="mps-stores-panel-head">
              <input
                type="search"
                className="mps-stores-search"
                value={storeFilterQ}
                onChange={(e) => setStoreFilterQ(e.target.value)}
                placeholder="Найти площадку: Kaspi, Ozon, Wildberries, AliExpress, Temu..."
                aria-label="Поиск площадки в фильтре"
              />
              <div className="mps-stores-actions">
                <span style={{ fontSize: '0.76rem', color: '#cfc9e6' }}>
                  Доставка в г. <b>{activeCity.name}</b> · запрос «{activeSearchTerm}»
                </span>
                {selectedStoreIds.length > 0 && (
                  <button type="button" className="mps-stores-action-btn" onClick={() => setSelectedStoreIds([])}>
                    Сбросить ({selectedStoreIds.length})
                  </button>
                )}
                <button type="button" className="mps-stores-action-btn" onClick={() => setShowStoresFilter(false)}>
                  Скрыть ✕
                </button>
              </div>
            </div>

            <div className="mps-stores-checklist">
              {storesInPanel.map((m) => {
                const picked = selectedStoreIds.includes(m.id);
                const d = estimateDelivery(m, cityId);
                const href = searchUrl(m, activeSearchTerm);
                return (
                  <div key={m.id} className={`mps-store-opt${picked ? ' is-picked' : ''}`} title={m.note}>
                    <label>
                      <input
                        type="checkbox"
                        checked={picked}
                        onChange={() => toggleStoreId(m.id)}
                      />
                      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                        <span className="mps-store-opt-title">{m.flag} {m.name}</span>
                        <span className="mps-store-opt-eta">{d.icon} {d.label} · {d.method}</span>
                      </span>
                    </label>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mps-store-opt-go"
                      title={`Открыть поиск «${activeSearchTerm}» на ${m.name}`}
                    >
                      ↗
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Вкладки переключения источников результатов + Категории */}
      <div className="mps-source-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={sourceTab === 'all'} className={sourceTab === 'all' ? 'on' : ''} onClick={() => setSourceTab('all')}>
          ✨ Все результаты
        </button>
        {query && (
          <button type="button" role="tab" aria-selected={sourceTab === 'live'} className={sourceTab === 'live' ? 'on' : ''} onClick={() => setSourceTab('live')}>
            🌐 Живые карточки ({filteredLiveItems.length + ourItems.length})
          </button>
        )}
        <button type="button" role="tab" aria-selected={sourceTab === 'catalog'} className={sourceTab === 'catalog' ? 'on' : ''} onClick={() => setSourceTab('catalog')}>
          🛍️ Каталог товаров ({productCards.length})
        </button>
      </div>

      {/* Категории (когда нет активного поиска) */}
      {!query && showCatalog && (
        <div className="mps-cat-strip" role="group" aria-label="Категории">
          {WORLD_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              className={category === c.id ? 'on' : ''}
              onClick={() => setCategory(c.id)}
            >
              <span aria-hidden="true">{c.icon}</span>{c.label}
            </button>
          ))}
        </div>
      )}

      {loading && (
        <div className="mps-loading-bar" role="status">
          ⏳ Ищем «{query}» по базе 23 864 материалов, поставщикам и внешним каталогам…
        </div>
      )}

      {/* 1. ЖИВЫЕ ПРЕДЛОЖЕНИЯ НАШИХ ПОСТАВЩИКОВ QAZGOST */}
      {query && showLive && ourItems.length > 0 && (
        <section className="mps-ours">
          <h4>🏭 Локальные поставщики QazGost ({activeCity.name}) — «{query}»</h4>
          <div className="mps-ours-grid">
            {ourItems.map((o) => (
              <article key={o.id} className="mps-offer">
                <b>{o.title || o.name}</b>
                <span className="price">{money(o.price)} / {o.unit}</span>
                <span className="meta">
                  📍 {o.city} · ⚡ 1–2 дня{o.delivery ? ' · доставка' : ''}{o.pickup ? ' · самовывоз' : ''}
                </span>
                <span className="meta">{o.supplier || o.supplierName}</span>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 2. ЖИВЫЕ ТОВАРЫ С ПРЯМЫМИ ССЫЛКАМИ НА КОНКРЕТНУЮ СТРАНИЦУ ТОВАРА */}
      {query && showLive && filteredLiveItems.length > 0 && (
        <>
          <div className="mps-section-head">
            <h4>🌐 Найденные товары с прямой страницей заказа ({filteredLiveItems.length})</h4>
          </div>
          <div className="mps-live-grid">
            {filteredLiveItems.map((item) => (
              <article key={item.id} className="mps-live-card">
                <div className="mps-live-img-wrap">
                  {item.image ? (
                    <img src={item.image} alt={item.title} loading="lazy" />
                  ) : (
                    <span className="mps-live-noimg">📦</span>
                  )}
                  <span className="mps-live-badge">{item.flag} {item.store}</span>
                </div>
                <div className="mps-live-body">
                  <h5 title={item.title}>{item.title}</h5>
                  {item.description && <p className="mps-live-desc">{item.description}</p>}
                  <div className="mps-live-meta">
                    <span className="mps-live-price">
                      {item.priceKzt > 0 ? `~${money(item.priceKzt)}` : 'Цена на странице'}
                    </span>
                    <span className="mps-eta-badge is-medium">
                      🚚 {item.deliveryMin}–{item.deliveryMax} дн. → {activeCity.name}
                    </span>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mps-order-btn"
                  >
                    Заказать на {item.store} →
                  </a>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {/* 3. КАРТОЧКИ ТОВАРОВ ИЗ КАТАЛОГА + БАЗЫ QAZGOST (с главной кнопкой «Заказать») */}
      {showCatalog && (
        <>
          <div className="mps-section-head">
            <h4>
              {query
                ? `🛍️ Карточки по запросу «${query}» (${productCards.length})`
                : `🛍️ Популярные материалы — выберите и закажите напрямую (${productCards.length})`}
            </h4>
          </div>

          <div className="mps-products-grid">
            {productCards.map((prod) => {
              const primaryEta = estimateDelivery(primaryStore, cityId);
              const primaryHref = searchUrl(primaryStore, prod.searchTerm);
              return (
                <article key={prod.id} className="mps-prod-card">
                  <div className="mps-prod-hero">
                    <img src={prod.img} alt={prod.title} className="mps-prod-hero-img" loading="lazy" />
                    <div className="mps-prod-hero-fade" aria-hidden="true" />
                    <span className="mps-prod-cat-pill">{prod.badge || prod.source || '📦 Материал'}</span>
                    <span className={`mps-prod-eta-pill is-${primaryEta.speed}`}>
                      {primaryEta.icon} от {primaryEta.label}
                    </span>
                  </div>

                  <div className="mps-prod-body">
                    <h5 className="mps-prod-title" title={prod.title}>{prod.title}</h5>

                    <div className="mps-prod-price-row">
                      {prod.priceKzt > 0 ? (
                        <span className="mps-prod-price">~{money(prod.priceKzt)} <small>/ {prod.unit}</small></span>
                      ) : (
                        <span className="mps-prod-price-ask">Цена на странице площадки</span>
                      )}
                      <span className="mps-prod-city-tag">📍 {activeCity.name}</span>
                    </div>

                    <div className="mps-prod-links">
                      {cardStores.map((m) => {
                        const href = searchUrl(m, prod.searchTerm);
                        const d = estimateDelivery(m, cityId);
                        return (
                          <a
                            key={m.id}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`mps-store-row is-${d.speed}`}
                            title={`Заказать «${prod.title}» на ${m.name} · Доставка в ${activeCity.name}: ${d.label}`}
                          >
                            <span className="mps-store-name">
                              <span aria-hidden="true">{m.flag}</span>
                              <b>{m.name}</b>
                            </span>
                            <span className="mps-store-eta">{d.icon} {d.label} ↗</span>
                          </a>
                        );
                      })}
                    </div>

                    <div className="mps-prod-footer">
                      <a
                        href={primaryHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mps-order-btn"
                      >
                        Заказать на {primaryStore.name} →
                      </a>
                      {filteredMarketplaces.length > cardStores.length && (
                        <button
                          type="button"
                          className="mps-prod-all-btn"
                          onClick={() => setModalProduct(prod)}
                        >
                          Ещё {filteredMarketplaces.length - cardStores.length} {storesWord(filteredMarketplaces.length - cardStores.length)} · все сроки
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Площадки мира доступны в кнопке «🌍 Площадки» в фильтре выше и в модальном окне «Ещё N площадок» на карточке */}

      {/* Модальное окно сравнения всех площадок для выбранного товара */}
      {modalProduct && (
        <div className="mps-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setModalProduct(null)}>
          <div className="mps-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mps-modal-head">
              <div>
                <h4>{modalProduct.title}</h4>
                <p>
                  Прямые ссылки на заказ · Доставка в г. <b>{activeCity.name}</b>
                  {modalProduct.priceKzt > 0 ? ` · Ориентир рынка: ~${money(modalProduct.priceKzt)} / ${modalProduct.unit}` : ''}
                </p>
              </div>
              <button type="button" className="mps-modal-close" onClick={() => setModalProduct(null)} aria-label="Закрыть">✕</button>
            </div>
            <div className="mps-modal-body">
              {REGIONS.map(([regId, regName, regFlag]) => {
                const stores = filteredMarketplaces.filter((m) => m.region === regId);
                if (!stores.length) return null;
                return (
                  <div key={regId} className="mps-modal-group">
                    <h5>{regFlag} {regName} ({stores.length})</h5>
                    <div className="mps-modal-list">
                      {stores.map((m) => {
                        const d = estimateDelivery(m, cityId);
                        const href = searchUrl(m, modalProduct.searchTerm);
                        const tr = queryFor(m, modalProduct.searchTerm);
                        return (
                          <a key={m.id} href={href} target="_blank" rel="noopener noreferrer" className="mps-modal-row">
                            <div className="mps-modal-store">
                              <b>{m.flag} {m.name}</b>
                              <span>{d.method}{tr !== modalProduct.searchTerm ? ` · запрос: «${tr}»` : ''}</span>
                            </div>
                            <div className="mps-modal-right">
                              <span className={`mps-eta-badge is-${d.speed}`}>{d.icon} {d.label}</span>
                              <span className="mps-modal-go">Заказать ↗</span>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <p className="mps-foot">
        Кнопка «Заказать →» открывает официальную страницу товара или поиска на выбранной площадке — заказ и оплата
        оформляются напрямую по актуальным ценам. Сроки доставки рассчитаны для г. {activeCity.name}.
      </p>
    </section>
  );
}
