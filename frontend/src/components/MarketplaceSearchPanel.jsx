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
import { useMaterialOffers } from './MaterialOffersPanel';
import './MarketplaceSearchPanel.css';

const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₸`;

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
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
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
  const [apiCards, setApiCards] = useState([]);
  const [apiLoading, setApiLoading] = useState(false);
  const [modalProduct, setModalProduct] = useState(null); // карточка для сравнения всех 49 площадок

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

  // Живой поиск в прайс-базе QazGost (23 864 позиции) с учётом города
  useEffect(() => {
    if (!query || query.length < 2) {
      setApiCards([]);
      return undefined;
    }
    let cancelled = false;
    setApiLoading(true);
    const params = new URLSearchParams({
      type: 'material',
      q: query,
      limit: '12',
      unique: '1',
    });
    if (activeCity.country === 'kz') params.set('region', activeCity.name);

    fetch(`/api/v1/prices?${params.toString()}`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const items = (data && Array.isArray(data.items) ? data.items : []).map((it) => ({
          id: `db-${it.code}`,
          title: it.name,
          searchTerm: it.name,
          priceKzt: Math.round(Number(it.price) || 0),
          unit: it.unit || 'шт',
          img: guessImage(it.category, it.name),
          source: 'Прайс-база QazGost',
          code: it.code,
        }));
        setApiCards(items);
      })
      .catch(() => { if (!cancelled) setApiCards([]); })
      .finally(() => { if (!cancelled) setApiLoading(false); });
    return () => { cancelled = true; };
  }, [query, activeCity]);

  const ours = useMaterialOffers({
    q: query,
    category: 'all',
    city: activeCity.country === 'kz' ? activeCity.name : 'all',
  });
  const ourItems = query ? (ours.items || []).slice(0, 6) : [];

  // Отбор площадок по выбранным странам и скорости доставки
  const filteredMarketplaces = useMemo(() => {
    const base = marketplacesFor(regions);
    if (speedFilter === 'all') return base;
    return base.filter((m) => estimateDelivery(m, cityId).speed === speedFilter);
  }, [regions, speedFilter, cityId]);

  // Топ-6 площадок для кнопок прямо в карточке товара
  const cardStores = useMemo(() => {
    const quick = quickMarketplaces(regions);
    if (speedFilter === 'all') return quick;
    const filtered = quick.filter((m) => estimateDelivery(m, cityId).speed === speedFilter);
    return filtered.length ? filtered : filteredMarketplaces.slice(0, 6);
  }, [regions, speedFilter, cityId, filteredMarketplaces]);

  // Формируем карточки товаров: при поиске — живые из базы + совпадения из каталога (или карточка по запросу),
  // без поиска — витрина популярных стройматериалов по выбранной категории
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
        source: 'Популярный материал',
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
        source: 'Прямой поиск по всем площадкам',
      }];
    }
    return combined.slice(0, 18);
  }, [query, category, apiCards]);

  // Сводка минимального/максимального срока доставки по текущим площадкам
  const deliverySummary = useMemo(() => {
    if (!filteredMarketplaces.length) return null;
    let fastest = Infinity;
    let fastestName = '';
    for (const m of filteredMarketplaces) {
      const d = estimateDelivery(m, cityId);
      if (d.min < fastest) {
        fastest = d.min;
        fastestName = m.name;
      }
    }
    return { fastest, fastestName };
  }, [filteredMarketplaces, cityId]);

  const run = (t) => { setText(t); setQuery(t.trim()); };
  const toggleRegion = (r) => setRegions((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));

  const kzCities = DELIVERY_CITIES.filter((c) => c.country === 'kz');
  const worldCities = DELIVERY_CITIES.filter((c) => c.country !== 'kz');

  const activeSearchTerm = query || (productCards[0] ? productCards[0].searchTerm : 'дверная ручка');

  return (
    <section className="mps">
      <header className="mps-head">
        <h3>🌍 Маркетплейс материалов — все площадки мира ({MARKETPLACES.length})</h3>
        <p>
          Ищите любой товар — дверную ручку, кран, плитку, цемент, инструмент. В каждой карточке сразу видны
          <b> ориентировочные сроки доставки в выбранный город</b> и <b>прямые ссылки на заказ</b> в Kaspi,
          AliExpress, Temu, Wildberries, Ozon, 12 Месяцев, Лемана ПРО, Home Depot, OBI, 1688, Trendyol и др.
        </p>
      </header>

      {/* Поиск + Выбор города доставки + Скорость */}
      <form className="mps-form" onSubmit={(e) => { e.preventDefault(); setQuery(text.trim()); }}>
        <input
          className="mps-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Что ищем: дверная ручка, кран, плитка, цемент, перфоратор…"
          aria-label="Что ищем"
        />
        <select
          className="mps-city-select"
          value={cityId}
          onChange={(e) => setCityId(e.target.value)}
          aria-label="Город доставки"
          title="Город доставки (влияет на сроки и региональные цены)"
        >
          <optgroup label="🇰🇿 Казахстан (все города)">
            {kzCities.map((c) => (
              <option key={c.id} value={c.id}>{c.flag} {c.name}</option>
            ))}
          </optgroup>
          <optgroup label="🌍 Другие страны">
            {worldCities.map((c) => (
              <option key={c.id} value={c.id}>{c.flag} {c.name}</option>
            ))}
          </optgroup>
        </select>
        <button type="submit" className="mps-go">Найти</button>
        {query && (
          <button type="button" className="mps-clear" onClick={() => run('')}>Сбросить</button>
        )}
      </form>

      {/* Фильтры: Страны + Срок доставки */}
      <div className="mps-regions" role="group" aria-label="Страны площадок">
        <button type="button" className={regions.length === 0 ? 'on' : ''} onClick={() => setRegions([])}>
          🌍 Все страны ({MARKETPLACES.length})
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
              <span aria-hidden="true">{flag}</span>{name} <small>({cnt})</small>
            </button>
          );
        })}
      </div>

      {/* Быстрый фильтр по сроку доставки в выбранный город */}
      <div className="mps-delivery-bar">
        <span className="mps-delivery-city">
          📍 Доставка в г. <b>{activeCity.name}</b>
          {deliverySummary ? ` · от ${deliverySummary.fastest} дн. (${deliverySummary.fastestName})` : ''}
        </span>
        <div className="mps-speed-pills" role="group" aria-label="Срок доставки">
          {[
            ['all', 'Любой срок'],
            ['fast', '⚡ 1–4 дня'],
            ['medium', '🚚 4–10 дней'],
            ['slow', '✈️ 10–30+ дней'],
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
      </div>

      {/* Категории товаров */}
      <div className="mps-chips" role="group" aria-label="Категории материалов">
        {WORLD_CATEGORIES.map((c) => (
          <button
            type="button"
            key={c.id}
            className={category === c.id ? 'on' : ''}
            onClick={() => { setCategory(c.id); if (query) setQuery(''); }}
          >
            <span aria-hidden="true">{c.icon}</span>{c.label}
          </button>
        ))}
      </div>

      {/* Локальные поставщики QazGost в этом городе */}
      {query && ourItems.length > 0 && (
        <section className="mps-ours">
          <h4>🏭 Наши поставщики QazGost ({activeCity.name}) — «{query}»</h4>
          <div className="mps-ours-grid">
            {ourItems.map((o) => (
              <article key={o.id} className="mps-offer">
                <b>{o.title || o.name}</b>
                <span className="price">{money(o.price)} / {o.unit}</span>
                <span className="meta">
                  📍 {o.city} · ⚡ 1–2 дня{o.delivery ? ' · есть доставка' : ''}{o.pickup ? ' · самовывоз' : ''}
                </span>
                <span className="meta">{o.supplier || o.supplierName}</span>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Секция 1: КАРТОЧКИ ТОВАРОВ с прямыми ссылками и сроками доставки */}
      <div className="mps-section-head">
        <h4>
          {query
            ? `🛍️ Карточки товаров по запросу «${query}» (${productCards.length})`
            : `🛍️ Каталог товаров — выберите товар и закажите напрямую (${productCards.length})`}
        </h4>
        {apiLoading && <span className="mps-loading">Загрузка позиций из базы 23 864 материалов…</span>}
      </div>

      <div className="mps-products-grid">
        {productCards.map((prod) => {
          const fastEst = estimateDelivery(MARKETPLACES[0], cityId);
          const cnEst = estimateDelivery(MARKETPLACES.find((m) => m.id === 'ali'), cityId);
          return (
            <article key={prod.id} className="mps-prod-card">
              <div className="mps-prod-top">
                <img src={prod.img} alt={prod.title} className="mps-prod-img" loading="lazy" />
                <div className="mps-prod-info">
                  <span className="mps-prod-src">{prod.source}</span>
                  <h5 className="mps-prod-title" title={prod.title}>{prod.title}</h5>
                  <div className="mps-prod-price-row">
                    {prod.priceKzt > 0 ? (
                      <span className="mps-prod-price">~{money(prod.priceKzt)} <small>/ {prod.unit}</small></span>
                    ) : (
                      <span className="mps-prod-price-ask">Актуальная цена на площадке</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mps-prod-eta">
                <span>⚡ Локально ({activeCity.name}): <b>{fastEst.label}</b></span>
                <span>✈️ Китай (Ali / Temu): <b>{cnEst.label}</b></span>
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
                      className={`mps-store-btn is-${d.speed}`}
                      title={`Заказать «${prod.title}» на ${m.name} · Доставка в ${activeCity.name}: ${d.label} (${d.method})`}
                    >
                      <span className="mps-store-left">
                        <span aria-hidden="true">{m.flag}</span>
                        <b>{m.name}</b>
                      </span>
                      <span className="mps-store-eta">{d.icon} {d.label} ↗</span>
                    </a>
                  );
                })}
              </div>

              <button
                type="button"
                className="mps-prod-all-btn"
                onClick={() => setModalProduct(prod)}
              >
                Все {filteredMarketplaces.length} площадок и сроки доставки в {activeCity.name} →
              </button>
            </article>
          );
        })}
      </div>

      {/* Секция 2: ПОЛНЫЙ СПИСОК ВСЕХ ПЛОЩАДОК МИРА */}
      <div className="mps-section-head">
        <h4>
          🌐 Все площадки ({filteredMarketplaces.length}) для заказа «{activeSearchTerm}» с доставкой в г. {activeCity.name}
        </h4>
      </div>

      <div className="mps-grid">
        {filteredMarketplaces.map((m) => {
          const href = searchUrl(m, activeSearchTerm);
          const translated = queryFor(m, activeSearchTerm);
          const d = estimateDelivery(m, cityId);
          return (
            <a
              key={m.id}
              className={`mps-card${m.local ? ' local' : ''}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="mps-card-head">
                <span className="mps-flag" aria-hidden="true">{m.flag}</span>
                <span className={`mps-eta-badge is-${d.speed}`}>
                  {d.icon} {d.label}
                </span>
              </div>
              <span className="mps-name">{m.name}</span>
              <span className="mps-note">{m.note}</span>
              <span className="mps-method">📦 {d.method}</span>
              {translated !== activeSearchTerm && (
                <span className="mps-tr">Запрос: «{translated}»</span>
              )}
              <span className="mps-open">Заказать на {m.name} →</span>
            </a>
          );
        })}
      </div>

      {/* Модальное окно сравнения всех 49 площадок для выбранной карточки товара */}
      {modalProduct && (
        <div className="mps-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setModalProduct(null)}>
          <div className="mps-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mps-modal-head">
              <div>
                <h4>{modalProduct.title}</h4>
                <p>
                  Прямые ссылки на заказ · Город доставки: <b>{activeCity.flag} {activeCity.name}</b>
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
                              <span>{d.method}{tr !== modalProduct.searchTerm ? ` · поиск: «${tr}»` : ''}</span>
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
        Прямые ссылки открывают официальную страницу поиска на выбранной площадке — заказ и оплату клиент оформляет
        напрямую по актуальным ценам. Сроки доставки указаны ориентировочно для г. {activeCity.name} (точный срок и
        стоимость доставки подтверждаются на странице оформления заказа площадки).
      </p>
    </section>
  );
}
