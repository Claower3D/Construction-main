import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { PAYMENTS_NOTE, noPrepaymentLabel } from '../services/walletEngine';
import { createPlatformOrder } from '../services/orderSyncService';
import { authHeaders, responseError } from '../services/platformUtils';
import { MARKETPLACE_PRODUCTS } from '../data/marketplaceProducts';
import './MaterialsMarketplacePage.css';
import './marketplace-refresh.css';
import MarketBackdrop from './MarketBackdrop';
import MarketSelect from './MarketSelect';
import { SupplierPanel, useMaterialOffers } from './MaterialOffersPanel';
import MarketplaceSearchPanel from './MarketplaceSearchPanel';
import { MARKETPLACES, searchUrl, estimateDelivery } from '../data/marketplaces';
import { CURRENCY_SELECT_OPTIONS, useMarketplaceCurrency } from '../utils/currency';
import { stripCityPrefix, withCityUrl } from '../utils/cityUrl';
import './marketplace-lux.css';

const CARD_QUICK_STORES = ['kaspi', 'ali', 'temu', 'wb_kz']
  .map((id) => MARKETPLACES.find((m) => m.id === id))
  .filter(Boolean);

// ── Каталог цен API: GET /api/v1/prices?type=material (10 000+ позиций) ──
const PAGE_SIZE = 24;
// Чип категории → подстрока кода категории в каталоге цен
const MAT_CATEGORY_API = {
  zhbi: 'jbi', cement: 'mix', blocks: 'brick', metal: 'metal', bulk: 'aggregates',
  insulation: 'insulation', roofing: 'roofing', drywall: 'drywall', electric: 'electr',
  plumbing: 'plumbing', sewer: 'sewe', water: 'water_', heating: 'heating', tools: 'tools',
  fasteners: 'fasten', paint: 'paint', flooring: 'floor',
};
const CATEGORY_IMAGES = [
  [/jbi/, 'zhbi'], [/mix|plaster|screed|putty/, 'cement'], [/brick|block|masonry/, 'blocks'],
  [/metal|rebar|steel|weld/, 'metal'], [/aggregat|bulk|concrete/, 'bulk'], [/insulat|waterproof|soundproof/, 'insulation'],
  [/roof|facade/, 'roofing'], [/drywall|ceiling/, 'drywall'], [/cable|electr|light|earthing/, 'electric_cables'],
  [/switch|lowvolt|low_volt|smart/, 'electric_switches'], [/sewe|drain/, 'sewer'], [/water/, 'water'],
  [/plumb|sanit|pipe|piping/, 'plumbing'], [/heat|radiat|warmfloor|chimney|fireplace/, 'heating'],
  [/tool|consumab/, 'tools'], [/fasten|metiz|fixing/, 'fasteners'], [/paint|wood_protect/, 'paint'],
  [/floor|tile|tiling/, 'flooring'],
];
function categoryImage(code) {
  const c = String(code || '').toLowerCase();
  const hit = CATEGORY_IMAGES.find(([re]) => re.test(c));
  return hit ? `/images/products/${hit[1]}.jpg` : null;
}
// Без фото — условная штриховка материала, как на строительных чертежах
function hatchClass(code) {
  const c = String(code || '').toLowerCase();
  if (/brick|block|masonry|stone|tile|ceramic/.test(c)) return 'hatch-brick';
  if (/concrete|jbi|mix|screed|aggregat|bulk|plaster|drymix/.test(c)) return 'hatch-concrete';
  if (/metal|steel|rebar|pipe|profile|weld|fasten|metiz/.test(c)) return 'hatch-metal';
  if (/insul|sound|waterproof|roof|membrane/.test(c)) return 'hatch-insulation';
  if (/wood|lumber|timber|floor|door|furniture|kitchen/.test(c)) return 'hatch-wood';
  return 'hatch-generic';
}
// Дробное количество допустимо только для мерных единиц
export function isFractionalUnit(unit) {
  return /^(м³|м3|т|тн|м²|м2|п\.?\s?м\.?|м\.?\s?п\.?|пог\.?\s?м\.?|м|кг|л)$/i.test(String(unit || '').trim());
}
export function parseQty(raw, unit) {
  const n = Number(String(raw ?? '').replace(',', '.').trim());
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'Количество должно быть больше 0' };
  if (!isFractionalUnit(unit) && !Number.isInteger(n)) return { ok: false, error: `Для единицы «${unit}» укажите целое количество` };
  if (n > 100000) return { ok: false, error: 'Слишком большое количество для одной позиции' };
  return { ok: true, value: isFractionalUnit(unit) ? Math.round(n * 100) / 100 : n };
}
const fmtKzt = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₸`;
// Цена строки корзины: оптовая цена поставщика действует от указанного количества
export function cartUnitPrice(item) {
  return item.wholesalePrice > 0 && item.wholesaleFrom > 0 && item.count >= item.wholesaleFrom ? item.wholesalePrice : item.price;
}

export default function MaterialsMarketplacePage({ onBack, hideHeader = false }) {
  const { currency, setCurrency, fmt: fmtPrice } = useMarketplaceCurrency();
  const fmtKzt = fmtPrice;
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('product')) return 'product';
      if (sp.get('tab') === 'cart') return 'cart';
      return 'catalog';
    } catch { return 'catalog'; }
  }); // 'catalog' | 'product' | 'cart' | 'ai_calc' | 'rfq' | 'my_orders' | 'world' | 'supplier'
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [productLoading, setProductLoading] = useState(false);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewsTick, setReviewsTick] = useState(0);
  const [worldQuery, setWorldQuery] = useState('');
  const openWorldSearch = useCallback((term) => {
    setWorldQuery(String(term || '').trim());
    setActiveTab('world');
  }, []);

  const productUrl = useCallback((p) => {
    if (!p) return withCityUrl('/materials');
    const params = new URLSearchParams();
    params.set('product', String(p.id));
    if (p.code) params.set('code', String(p.code));
    if (p.title) params.set('q', String(p.title));
    return withCityUrl(`/materials?${params.toString()}`);
  }, []);

  const openProductDetail = useCallback((p) => {
    if (!p) return;
    try { localStorage.setItem(`mmp_product_${p.id}`, JSON.stringify(p)); } catch { /* ignore */ }
    setSelectedProduct(p);
    setActiveTab('product');
    try {
      const nextUrl = productUrl(p);
      if (stripCityPrefix(window.location.pathname) === '/materials') {
        window.history.replaceState({}, '', nextUrl);
      }
    } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [productUrl]);

  const closeProductDetail = useCallback(() => {
    setSelectedProduct(null);
    setActiveTab('catalog');
    try {
      if (stripCityPrefix(window.location.pathname) === '/materials') {
        window.history.replaceState({}, '', withCityUrl('/materials'));
      }
    } catch { /* ignore */ }
  }, []);

  const openCartPage = useCallback(() => {
    setActiveTab('cart');
    try {
      if (stripCityPrefix(window.location.pathname) === '/materials') {
        window.history.replaceState({}, '', withCityUrl('/materials?tab=cart'));
      }
    } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeCartPage = useCallback(() => {
    setActiveTab('catalog');
    try {
      if (stripCityPrefix(window.location.pathname) === '/materials') {
        window.history.replaceState({}, '', withCityUrl('/materials'));
      }
    } catch { /* ignore */ }
  }, []);
  const [offersReload, setOffersReload] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState('all');
  const [sortBy, setSortBy] = useState('popular');
  const [priceMax, setPriceMax] = useState(250000);
  const [radius, setRadius] = useState(100);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [gostOnly, setGostOnly] = useState(false);
  const [wholesaleOnly, setWholesaleOnly] = useState(false);
  const [deliveryType, setDeliveryType] = useState('all'); // 'all' | 'delivery' | 'pickup'
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Quantities in card selectors: { [productId]: count }
  const [quantities, setQuantities] = useState({});

  // Cart State: [ { ...product, count: number } ] + selected checkboxes
  const [cart, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mmp_cart') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const [selectedCartIds, setSelectedCartIds] = useState(() => {
    try {
      const savedSel = JSON.parse(localStorage.getItem('mmp_cart_selected') || 'null');
      if (Array.isArray(savedSel)) return savedSel;
      const savedCart = JSON.parse(localStorage.getItem('mmp_cart') || '[]');
      return Array.isArray(savedCart) ? savedCart.map((c) => c.id) : [];
    } catch { return []; }
  });
  useEffect(() => {
    try { localStorage.setItem('mmp_cart', JSON.stringify(cart)); } catch { /* ignore */ }
  }, [cart]);
  useEffect(() => {
    try { localStorage.setItem('mmp_cart_selected', JSON.stringify(selectedCartIds)); } catch { /* ignore */ }
  }, [selectedCartIds]);
  const [isCheckoutModal, setIsCheckoutModal] = useState(false);
  const [checkoutName, setCheckoutName] = useState('');
  const [checkoutPhone, setCheckoutPhone] = useState('');
  const [checkoutAddress, setCheckoutAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('kaspi');
  
  const [toastMessage, setToastMessage] = useState(null);

  // ── Каталог из API (debounce поиска, пагинация, региональный коэффициент) ──
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [regions, setRegions] = useState(null); // { Город: коэффициент }
  const [catalog, setCatalog] = useState({ status: 'loading', items: [], filtered: 0, total: 0, coefficient: 1, error: null });
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    fetch('/api/v1/prices/regions', { headers: authHeaders() })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d && d.regions && typeof d.regions === 'object') setRegions(d.regions); })
      .catch(() => {});
  }, []);

  const mapApiItem = useCallback((it, region) => ({
    id: `api-${it.code}`,
    code: it.code,
    title: it.name,
    supplier: 'Справочная цена QazGost (рынок РК, 2026)',
    corrected: it.qa === 'corrected',
    city: region || 'Вся РК',
    price: Math.round(Number(it.price) || 0),
    unit: it.unit || 'шт',
    category: it.category,
    image: categoryImage(it.category),
    isApi: true,
  }), []);

  // Если открыли карточку товара в новой вкладке по URL /materials?product=...
  useEffect(() => {
    let params;
    try { params = new URLSearchParams(window.location.search); } catch { return; }
    const pid = params.get('product');
    if (!pid) return;
    // 1. Пробуем мгновенно взять из localStorage (сохраняется при клике/открытии)
    try {
      const cached = localStorage.getItem(`mmp_product_${pid}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.id) {
          setSelectedProduct(parsed);
          setActiveTab('product');
          return;
        }
      }
    } catch { /* ignore */ }
    // 2. Ищем в локальном каталоге MARKETPLACE_PRODUCTS
    const localHit = MARKETPLACE_PRODUCTS.find((x) => String(x.id) === String(pid));
    if (localHit) {
      setSelectedProduct(localHit);
      setActiveTab('product');
      return;
    }
    // 3. Подгружаем из API цен по code или названию
    const code = params.get('code') || (pid.startsWith('api-') ? pid.slice(4) : '');
    const q = params.get('q') || code;
    if (!q) { setActiveTab('catalog'); return; }
    let cancelled = false;
    setProductLoading(true);
    setActiveTab('product');
    fetch(`/api/v1/prices?type=material&limit=20&q=${encodeURIComponent(q)}`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        const items = Array.isArray(d?.items) ? d.items : [];
        const match = (code && items.find((it) => String(it.code) === String(code))) || items[0];
        if (match) {
          setSelectedProduct(mapApiItem(match, d?.region));
        } else {
          setActiveTab('catalog');
        }
      })
      .catch(() => { if (!cancelled) setActiveTab('catalog'); })
      .finally(() => { if (!cancelled) setProductLoading(false); });
    return () => { cancelled = true; };
  }, [mapApiItem]);

  const fetchCatalogPage = useCallback(async (offset, limit) => {
    // unique=1 — одна строка на материал (дубли источников скрыты); позиции с ценой вне коридора сервер не отдаёт
    const params = new URLSearchParams({ type: 'material', limit: String(limit), offset: String(offset), unique: '1' });
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (sortBy === 'price_asc' || sortBy === 'price_desc') params.set('sort', sortBy);
    if (priceMax < 250000) params.set('maxPrice', String(priceMax));
    if (MAT_CATEGORY_API[selectedCategory]) params.set('category', MAT_CATEGORY_API[selectedCategory]);
    if (selectedCity !== 'all') params.set('region', selectedCity);
    const res = await fetch(`/api/v1/prices?${params.toString()}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(await responseError(res));
    const data = await res.json();
    if (!data || !Array.isArray(data.items)) throw new Error('Некорректный ответ каталога');
    return data;
  }, [debouncedQuery, selectedCategory, selectedCity, sortBy, priceMax]);

  useEffect(() => {
    let cancelled = false;
    setCatalog(c => ({ ...c, status: 'loading', error: null }));
    setVisibleCount(PAGE_SIZE);
    (async () => {
      try {
        // сортировка и фильтр цены — на сервере, по всей выборке
        const data = await fetchCatalogPage(0, PAGE_SIZE);
        if (cancelled) return;
        const region = selectedCity !== 'all' ? selectedCity : '';
        setCatalog({
          status: 'ready',
          items: data.items.map(it => mapApiItem(it, region)),
          filtered: Number(data.filtered) || 0,
          total: Number(data.total) || 0,
          coefficient: Number(data.coefficient) || 1,
          error: null,
        });
      } catch (e) {
        if (!cancelled) setCatalog({ status: 'error', items: [], filtered: 0, total: 0, coefficient: 1, error: e.message || 'Сеть недоступна' });
      }
    })();
    return () => { cancelled = true; };
  }, [fetchCatalogPage, selectedCity, mapApiItem, reloadKey]);

  const apiMode = catalog.status !== 'error';

  // AI BOM Calculator State
  const [calcArea, setCalcArea] = useState(100);
  const [calcType, setCalcType] = useState('walls'); // 'walls' | 'foundation' | 'screed' | 'roof'
  const [bomTier, setBomTier] = useState('standard'); // 'econom' | 'standard' | 'premium'
  const [aiBOMResult, setAiBOMResult] = useState(null);

  // RFQ Form State
  const [rfqTitle, setRfqTitle] = useState('');
  const [rfqVolume, setRfqVolume] = useState('');
  const [rfqCity, setRfqCity] = useState('Караганда');
  const [rfqPhone, setRfqPhone] = useState('+7 702 364 08 71');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const [showAllCats, setShowAllCats] = useState(false);

  const categories = [
    { id: 'all', name: 'Все материалы', sub: '10 000+ позиций РК', icon: '📦', img: '/material-icons/all.webp', label: '📦 Все материалы' },
    { id: 'zhbi', name: 'Канализация', sub: 'Кольца, люки, плиты ЖБИ', icon: '🏗️', img: '/material-icons/zhbi.webp', label: '🏗️ Канализация (кольца, люки, ЖБИ)' },
    { id: 'cement', name: 'Цемент и смеси', sub: 'Цемент, штукатурка, клей', icon: '🧱', img: '/material-icons/cement.webp', label: '🧱 Цемент и смеси' },
    { id: 'blocks', name: 'Кирпич и блоки', sub: 'Кирпич, газоблок, пеноблок', icon: '🧱', img: '/material-icons/blocks.webp', label: '🧱 Кирпич и блоки' },
    { id: 'metal', name: 'Арматура и металл', sub: 'Арматура, трубы, швеллер', icon: '🔩', img: '/material-icons/metal.webp', label: '🔩 Арматура и металл' },
    { id: 'bulk', name: 'Песок и щебень', sub: 'Песок, щебень, бетон', icon: '⛰️', img: '/material-icons/bulk.webp', label: '⛰️ Песок, щебень, бетон' },
    { id: 'insulation', name: 'Утепление', sub: 'Минвата, PIR, пеноплекс', icon: '🧊', img: '/material-icons/insulation.webp', label: '🧊 Тепло- и гидроизоляция' },
    { id: 'roofing', name: 'Кровля и фасад', sub: 'Профлист, черепица, сайдинг', icon: '🏠', img: '/material-icons/roofing.webp', label: '🏠 Кровля и фасад' },
    { id: 'drywall', name: 'Гипсокартон', sub: 'ГКЛ, профили, потолки', icon: '📐', img: '/material-icons/drywall.webp', label: '📐 Гипсокартон и отделка' },
    { id: 'electric', name: 'Электрика', sub: 'Кабель, автоматы, щитки', icon: '⚡', img: '/material-icons/electric.webp', label: '⚡ Электрика и кабель' },
    { id: 'plumbing', name: 'Сантехника', sub: 'Смесители, ППР, фитинги', icon: '🚿', img: '/material-icons/plumbing.webp', label: '🚿 Сантехника и трубы' },
    { id: 'sewer', name: 'Трубы и дренаж', sub: 'Трубы ПВХ, септики, дренаж', icon: '🔧', img: '/material-icons/sewer.webp', label: '🔧 Трубы и дренаж' },
    { id: 'water', name: 'Водоснабжение', sub: 'Насосы, фильтры, ПНД', icon: '💧', img: '/material-icons/water.webp', label: '💧 Водоснабжение' },
    { id: 'heating', name: 'Отопление', sub: 'Котлы, радиаторы, тёплый пол', icon: '🔥', img: '/material-icons/heating.webp', label: '🔥 Отопление' },
    { id: 'tools', name: 'Инструменты', sub: 'Электроинструмент, расходники', icon: '🛠️', img: '/material-icons/tools.webp', label: '🛠️ Инструменты' },
    { id: 'fasteners', name: 'Крепёж и метизы', sub: 'Саморезы, анкеры, болты', icon: '🔩', img: '/material-icons/fasteners.webp', label: '🔩 Крепёж и метизы' },
    { id: 'paint', name: 'ЛКМ и краски', sub: 'Краски, грунтовки, лаки', icon: '🎨', img: '/material-icons/paint.webp', label: '🎨 ЛКМ и краски' },
    { id: 'flooring', name: 'Напольные', sub: 'Ламинат, плитка, керамогранит', icon: '🪵', img: '/material-icons/flooring.webp', label: '🪵 Напольные покрытия' },
  ];

  const categorySelectOptions = useMemo(() => (
    categories.map((c) => ({
      value: c.id,
      label: c.name,
      img: c.img,
      meta: c.id === 'all' ? '10 000+' : '',
    }))
  ), []);

  const regionNames = useMemo(() => (
    regions
      ? Object.keys(regions).filter((r) => r !== 'default').sort((a, b) => a.localeCompare(b, 'ru'))
      : ['Алматы', 'Астана', 'Шымкент', 'Караганда']
  ), [regions]);

  const regionQuickOptions = useMemo(() => ([
    { value: 'all', label: 'Все регионы' },
    ...regionNames.map((r) => ({
      value: r,
      label: r,
      meta: regions && regions[r] !== 1 ? `×${regions[r]}` : '',
    })),
  ]), [regionNames, regions]);

  const regionSidebarOptions = useMemo(() => ([
    { value: 'all', label: 'Все регионы (базовые цены)' },
    ...regionNames.map((r) => ({
      value: r,
      label: r,
      meta: regions && regions[r] !== 1 ? `×${regions[r]}` : '',
    })),
  ]), [regionNames, regions]);

  const sortOptions = useMemo(() => ([
    { value: 'popular', label: 'По популярности', icon: '⚡' },
    { value: 'price_asc', label: 'Сначала дешевле', icon: '📉' },
    { value: 'price_desc', label: 'Сначала дороже', icon: '📈' },
  ]), []);

  const products = [
    // 1. Цемент и смеси
    {
      id: 'mat-1',
      category: 'cement',
      title: 'Портландцемент М500 Д0 «Казцемент» (мешок 50 кг)',
      supplier: 'ТОО «КазЦемент Индастри»',
      city: 'Алматы',
      price: 2450,
      unit: 'мешок',
      weightKg: 50,
      gost: 'ГОСТ 31108-2016',
      inStock: 3400,
      wholesaleNote: 'Опт от 50 мешков: 2 200 ₸',
      image: '/images/products/cement.jpg',
      badge: 'ХИТ ПРОДАЖ'
    },
    {
      id: 'mat-2',
      category: 'cement',
      title: 'Штукатурка гипсовая Knauf Rotband (30 кг)',
      supplier: 'ТОО «Кнауф Гипс Казахстан»',
      city: 'Астана',
      price: 3650,
      unit: 'мешок',
      weightKg: 30,
      gost: 'СТ РК ГОСТ 31377',
      inStock: 1200,
      wholesaleNote: 'Опт от 40 шт: 3 350 ₸',
      image: '/images/products/cement.jpg',
      badge: 'ПРЕМИУМ'
    },
    {
      id: 'mat-3',
      category: 'cement',
      title: 'Клей для плитки и керамогранита AlinEX «Set 300» (25 кг)',
      supplier: 'AlinEX / ТОО «Alina Group»',
      city: 'Алматы',
      price: 2850,
      unit: 'мешок',
      weightKg: 25,
      gost: 'ГОСТ РК 2026',
      inStock: 2100,
      wholesaleNote: 'Опт от 100 шт: 2 550 ₸',
      image: '/images/products/cement.jpg',
      badge: 'В НАЛИЧИИ'
    },

    // 2. Кирпич и блоки
    {
      id: 'mat-4',
      category: 'blocks',
      title: 'Газоблок автоклавный «Экотон» D500 (600×300×200 мм)',
      supplier: 'ТОО «Экотон-Батыс»',
      city: 'Астана',
      price: 980,
      unit: 'шт',
      weightKg: 22,
      gost: 'ГОСТ 31360-2007',
      inStock: 8500,
      wholesaleNote: 'Опт от 10 поддонов (400 шт): 910 ₸',
      image: '/images/products/blocks.jpg',
      badge: 'ТОП ВЫБОР'
    },
    {
      id: 'mat-5',
      category: 'blocks',
      title: 'Кирпич керамический полнотелый М-125 (250×120×65 мм)',
      supplier: 'ТОО «Алматинский Кирпичный Завод №1»',
      city: 'Алматы',
      price: 85,
      unit: 'шт',
      weightKg: 3.5,
      gost: 'ГОСТ 530-2012',
      inStock: 45000,
      wholesaleNote: 'Опт от 5000 шт: 76 ₸',
      image: '/images/products/blocks.jpg',
      badge: 'ГОСТ РК'
    },

    // 3. Металл и арматура
    {
      id: 'mat-6',
      category: 'metal',
      title: 'Арматура стальная рифленая А500С Ø12 мм (длина 11.7 м)',
      supplier: 'ТОО «АрселорМиттал Темиртау Сбыт»',
      city: 'Караганда',
      price: 365000,
      unit: 'тонна',
      weightKg: 1000,
      gost: 'ГОСТ 34028-2016',
      inStock: 120,
      wholesaleNote: 'Опт от 5 тонн: 348 000 ₸',
      image: '/images/products/metal.jpg',
      badge: 'СЕРТИФИЦИРОВАНО'
    },
    {
      id: 'mat-7',
      category: 'metal',
      title: 'Труба профильная 40×40×2.0 мм (хлыст 6 м)',
      supplier: 'ТОО «КазМетСервис»',
      city: 'Шымкент',
      price: 5400,
      unit: 'хлыст (6м)',
      weightKg: 14.5,
      gost: 'ГОСТ 8639-82',
      inStock: 800,
      wholesaleNote: 'Опт от 50 хлыстов: 4 950 ₸',
      image: '/images/products/metal.jpg',
      badge: 'В НАЛИЧИИ'
    },

    // 4. Бетон и сыпучие
    {
      id: 'mat-8',
      category: 'bulk',
      title: 'Товарный бетон марки М-350 (В25) с доставкой миксером',
      supplier: 'Бетонный завод ТОО «СтройМонолит KZ»',
      city: 'Алматы',
      price: 24500,
      unit: 'м³',
      weightKg: 2400,
      gost: 'СТ РК ГОСТ 7473-2010',
      inStock: 500,
      wholesaleNote: 'Опт от 50 м³: 22 800 ₸',
      image: '/images/products/bulk.jpg',
      badge: 'БЫСТРАЯ ДОСТАВКА'
    },
    {
      id: 'mat-9',
      category: 'bulk',
      title: 'Песок речной мытый фракции 0-2 мм (самосвал 20 т)',
      supplier: 'ТОО «Карьер НерудТранс»',
      city: 'Астана',
      price: 68000,
      unit: 'машина 20т',
      weightKg: 20000,
      gost: 'ГОСТ 8736-2014',
      inStock: 40,
      wholesaleNote: 'От 3 машин: 62 000 ₸',
      image: '/images/products/bulk.jpg',
      badge: 'КАРЬЕР'
    },

    // 5. Тепло- и гидроизоляция
    {
      id: 'mat-10',
      category: 'insulation',
      title: 'Утеплитель минераловатный ТехноНИКОЛЬ Роклайт (1200×600×50 мм)',
      supplier: 'ТОО «ТехноНИКОЛЬ Казахстан»',
      city: 'Алматы',
      price: 8900,
      unit: 'упаковка (5.76 м²)',
      weightKg: 12,
      gost: 'ГОСТ 9573-2012',
      inStock: 650,
      wholesaleNote: 'Опт от 50 упаковок: 8 100 ₸',
      image: '/images/products/insulation.jpg',
      badge: 'ЭНЕРГОЭФФЕКТИВНОСТЬ'
    },
    {
      id: 'mat-11',
      category: 'insulation',
      title: 'Экструдированный пенополистирол ПЕНОПЛЭКС Комфорт 50 мм',
      supplier: 'ТОО «Пеноплэкс РК»',
      city: 'Шымкент',
      price: 11500,
      unit: 'упаковка (4.85 м²)',
      weightKg: 9,
      gost: 'ГОСТ 32310-2012',
      inStock: 420,
      wholesaleNote: 'Опт от 30 упаковок: 10 600 ₸',
      image: '/images/products/insulation.jpg',
      badge: 'ВЛАГОСТОЙКИЙ'
    },

    // 6. Гипсокартон и отделка
    {
      id: 'mat-12',
      category: 'drywall',
      title: 'Гипсокартон Knauf влагостойкий ГКЛВ (2500×1200×12.5 мм)',
      supplier: 'ТОО «Кнауф Гипс»',
      city: 'Алматы',
      price: 3450,
      unit: 'лист (3 м²)',
      weightKg: 28,
      gost: 'ГОСТ 6266-97',
      inStock: 1800,
      wholesaleNote: 'Опт от 50 листов: 3 150 ₸',
      image: '/images/products/drywall.jpg',
      badge: 'АКЦИЯ'
    },

    // 7. ЖБИ, Кольца, Плиты, ФБС и Опоры — ТОО «ТАБЫС - АСМ» (г. Караганда)
    {
      id: 'zhbi-1',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 20.9 (d=2.0м, h=0.9м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 45000,
      unit: 'шт',
      weightKg: 1470,
      gost: 'ГОСТ 8020-90',
      inStock: 85,
      wholesaleNote: 'Доставка манипулятором. Опт от 5 шт: 43 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-2',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 20.6 (d=2.0м, h=0.6м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 40000,
      unit: 'шт',
      weightKg: 980,
      gost: 'ГОСТ 8020-90',
      inStock: 60,
      wholesaleNote: 'Доставка манипулятором. Опт от 5 шт: 38 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-3',
      category: 'zhbi',
      title: 'Плита перекрытия 1 ПП 20-1 (d=2.0м с отверстием)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 65000,
      unit: 'шт',
      weightKg: 1280,
      gost: 'ГОСТ 8020-90',
      inStock: 45,
      wholesaleNote: 'Доставка манипулятором. В комплекте с посадочным местом',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-4',
      category: 'zhbi',
      title: 'Плита днища ПН-20 (d=2.0м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 70000,
      unit: 'шт',
      weightKg: 1470,
      gost: 'ГОСТ 8020-90',
      inStock: 40,
      wholesaleNote: 'Доставка манипулятором. Гидротехнический бетон',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-5',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 15.9 (d=1.5м, h=0.9м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 26000,
      unit: 'шт',
      weightKg: 1000,
      gost: 'ГОСТ 8020-90',
      inStock: 120,
      wholesaleNote: 'Хит продаж для септиков и колодцев',
      image: '/images/products/zhbi.jpg',
      badge: 'ХИТ СЕПТИК'
    },
    {
      id: 'zhbi-6',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 15.6 (d=1.5м, h=0.6м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 22000,
      unit: 'шт',
      weightKg: 660,
      gost: 'ГОСТ 8020-90',
      inStock: 75,
      wholesaleNote: 'Доставка манипулятором по Караганде и области',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-7',
      category: 'zhbi',
      title: 'Плита перекрытия 1 ПП 15-1 (d=1.5м с люком)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 26000,
      unit: 'шт',
      weightKg: 680,
      gost: 'ГОСТ 8020-90',
      inStock: 90,
      wholesaleNote: 'С отверстием под стандартный люк',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-8',
      category: 'zhbi',
      title: 'Плита днища ПН-15 (d=1.5м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 27000,
      unit: 'шт',
      weightKg: 940,
      gost: 'ГОСТ 8020-90',
      inStock: 80,
      wholesaleNote: 'Доставка манипулятором',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-9',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 10.9 (d=1.0м, h=0.9м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 18000,
      unit: 'шт',
      weightKg: 600,
      gost: 'ГОСТ 8020-90',
      inStock: 150,
      wholesaleNote: 'Для водопроводных и кабельных колодцев',
      image: '/images/products/zhbi.jpg',
      badge: 'В НАЛИЧИИ'
    },
    {
      id: 'zhbi-10',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 10.6 (d=1.0м, h=0.6м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 16000,
      unit: 'шт',
      weightKg: 400,
      gost: 'ГОСТ 8020-90',
      inStock: 95,
      wholesaleNote: 'Доставка манипулятором',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-11',
      category: 'zhbi',
      title: 'Плита перекрытия ПП 10-1 (d=1.0м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 18000,
      unit: 'шт',
      weightKg: 250,
      gost: 'ГОСТ 8020-90',
      inStock: 110,
      wholesaleNote: 'Крышка колодца с отверстием',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-12',
      category: 'zhbi',
      title: 'Плита днища ПН-10 (d=1.0м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 19000,
      unit: 'шт',
      weightKg: 440,
      gost: 'ГОСТ 8020-90',
      inStock: 85,
      wholesaleNote: 'Доставка манипулятором',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-13',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 7.9 (d=0.7м, h=0.9м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 17000,
      unit: 'шт',
      weightKg: 410,
      gost: 'ГОСТ 8020-90',
      inStock: 70,
      wholesaleNote: 'Доборное кольцо колодца',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-14',
      category: 'zhbi',
      title: 'Кольцо стеновое КС 7.6 (d=0.7м, h=0.6м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 15000,
      unit: 'шт',
      weightKg: 280,
      gost: 'ГОСТ 8020-90',
      inStock: 65,
      wholesaleNote: 'Доставка манипулятором',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-15',
      category: 'zhbi',
      title: 'Горловина колодца КС 7.3 (d=0.7м, h=0.3м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 13000,
      unit: 'шт',
      weightKg: 140,
      gost: 'ГОСТ 8020-90',
      inStock: 130,
      wholesaleNote: 'Выравнивание уровня люка',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-16',
      category: 'zhbi',
      title: 'Кольцо опорное КО-6',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 9000,
      unit: 'шт',
      weightKg: 50,
      gost: 'ГОСТ 8020-90',
      inStock: 200,
      wholesaleNote: 'Под люк смотрового колодца',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-17',
      category: 'zhbi',
      title: 'Блоки стеновые ФБС 24.4.6т (2380×400×580 мм)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 18000,
      unit: 'шт',
      weightKg: 1300,
      gost: 'ГОСТ 13579-78',
      inStock: 240,
      wholesaleNote: 'Тяжелый бетон для фундаментов и подвалов',
      image: '/images/products/zhbi.jpg',
      badge: 'ФУНДАМЕНТ ФБС'
    },
    {
      id: 'zhbi-18',
      category: 'zhbi',
      title: 'Блоки стеновые ФБС 12.4.6т (1180×400×580 мм)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 10000,
      unit: 'шт',
      weightKg: 640,
      gost: 'ГОСТ 13579-78',
      inStock: 180,
      wholesaleNote: 'Доборный фундаментный блок',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-19',
      category: 'zhbi',
      title: 'Блоки стеновые ФБС 9.4.6т (880×400×580 мм)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 9000,
      unit: 'шт',
      weightKg: 470,
      gost: 'ГОСТ 13579-78',
      inStock: 160,
      wholesaleNote: 'Доставка манипулятором',
      image: '/images/products/zhbi.jpg',
      badge: 'ТАБЫС-АСМ'
    },
    {
      id: 'zhbi-20',
      category: 'zhbi',
      title: 'Стойка железобетонная СВ 105-3,5 (опора ЛЭП 10.5м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 80000,
      unit: 'шт',
      weightKg: 1180,
      gost: 'ГОСТ 23613-79',
      inStock: 50,
      wholesaleNote: 'Вибрированная опора для линий 0.4–10 кВ',
      image: '/images/products/zhbi.jpg',
      badge: 'ЛЭП ОПОРА'
    },
    {
      id: 'zhbi-21',
      category: 'zhbi',
      title: 'Стойка железобетонная СВ 110-3,5 (опора ЛЭП 11.0м)',
      supplier: 'ТОО «ТАБЫС - АСМ» (Наталья)',
      city: 'Караганда',
      price: 90000,
      unit: 'шт',
      weightKg: 1300,
      gost: 'ГОСТ 23613-79',
      inStock: 45,
      wholesaleNote: 'Усиленная железобетонная опора ЛЭП 11м',
      image: '/images/products/zhbi.jpg',
      badge: 'ЛЭП ОПОРА'
    },

    // 8. ЖБИ кольца, крышки и люки — ИП «Медина» (Манарбек, г. Караганда)
    {
      id: 'medina-1',
      category: 'zhbi',
      title: 'Кольцо КС 15.9 (1500×900 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 28000,
      unit: 'шт',
      weightKg: 1000,
      gost: 'ГОСТ 8020-90',
      inStock: 110,
      wholesaleNote: 'Розница: 28 000 ₸ / с документами: 30 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-2',
      category: 'zhbi',
      title: 'Кольцо КС 15.6 (1500×600 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 19000,
      unit: 'шт',
      weightKg: 660,
      gost: 'ГОСТ 8020-90',
      inStock: 90,
      wholesaleNote: 'Розница: 19 000 ₸ / с документами: 20 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-3',
      category: 'zhbi',
      title: 'Кольцо КС 10.9 (1000×900 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 19000,
      unit: 'шт',
      weightKg: 600,
      gost: 'ГОСТ 8020-90',
      inStock: 130,
      wholesaleNote: 'Розница: 19 000 ₸ / с документами: 20 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-4',
      category: 'zhbi',
      title: 'Кольцо КС 10.3 (1000×300 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 9000,
      unit: 'шт',
      weightKg: 200,
      gost: 'ГОСТ 8020-90',
      inStock: 140,
      wholesaleNote: 'Розница: 9 000 ₸ / с документами: 9 500 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-5',
      category: 'zhbi',
      title: 'Кольцо КС 7.3 (700×300 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 7500,
      unit: 'шт',
      weightKg: 140,
      gost: 'ГОСТ 8020-90',
      inStock: 100,
      wholesaleNote: 'Розница: 7 500 ₸ / с документами: 8 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-6',
      category: 'zhbi',
      title: 'Кольцо опорное КО 6 (600×900×100 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 4000,
      unit: 'шт',
      weightKg: 50,
      gost: 'ГОСТ 8020-90',
      inStock: 250,
      wholesaleNote: 'Розница: 4 000 ₸ / с документами: 4 500 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-7',
      category: 'zhbi',
      title: 'Крышка колодца 2ПП-15-1 (d=1700 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 19000,
      unit: 'шт',
      weightKg: 650,
      gost: 'ГОСТ 8020-90',
      inStock: 80,
      wholesaleNote: 'Розница: 19 000 ₸ / с документами: 20 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-8',
      category: 'zhbi',
      title: 'Крышка колодца 1ПП-15-1У усиленная (d=1700 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 26000,
      unit: 'шт',
      weightKg: 720,
      gost: 'ГОСТ 8020-90',
      inStock: 75,
      wholesaleNote: 'Розница: 26 000 ₸ / с документами: 27 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'УСИЛЕННАЯ'
    },
    {
      id: 'medina-9',
      category: 'zhbi',
      title: 'Крышка колодца 1ПП-15-2 усиленная под автонагрузку (d=1700 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 35000,
      unit: 'шт',
      weightKg: 850,
      gost: 'ГОСТ 8020-90',
      inStock: 50,
      wholesaleNote: 'Розница: 35 000 ₸ / с документами: 36 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'АВТОНАГРУЗКА'
    },
    {
      id: 'medina-10',
      category: 'zhbi',
      title: 'Днище колодца ПН-15 (d=1700 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 20000,
      unit: 'шт',
      weightKg: 940,
      gost: 'ГОСТ 8020-90',
      inStock: 65,
      wholesaleNote: 'Розница: 20 000 ₸ / с документами: 21 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-11',
      category: 'zhbi',
      title: 'Крышка колодца 1ПП-10-1У усиленная (d=1200 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 14000,
      unit: 'шт',
      weightKg: 280,
      gost: 'ГОСТ 8020-90',
      inStock: 90,
      wholesaleNote: 'Розница: 14 000 ₸ / с документами: 15 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-12',
      category: 'zhbi',
      title: 'Крышка колодца 1ПП-10-2 усиленная (d=1200 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 21000,
      unit: 'шт',
      weightKg: 360,
      gost: 'ГОСТ 8020-90',
      inStock: 70,
      wholesaleNote: 'Розница: 21 000 ₸ / с документами: 23 500 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-13',
      category: 'zhbi',
      title: 'Днище колодца ПН-10 (d=1200 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 15000,
      unit: 'шт',
      weightKg: 440,
      gost: 'ГОСТ 8020-90',
      inStock: 80,
      wholesaleNote: 'Розница: 15 000 ₸ / с документами: 16 000 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ИП МЕДИНА'
    },
    {
      id: 'medina-14',
      category: 'zhbi',
      title: 'Люк железобетонный ЖБ (750×100 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 4000,
      unit: 'шт',
      weightKg: 85,
      gost: 'ГОСТ 8020-90',
      inStock: 180,
      wholesaleNote: 'Розница: 4 000 ₸ / с документами: 4 500 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ЛЮК ЖБ'
    },
    {
      id: 'medina-15',
      category: 'zhbi',
      title: 'Люк чугунно-бетонный КПР-14 (900×100 мм)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 5000,
      unit: 'шт',
      weightKg: 120,
      gost: 'ГОСТ 3634-99',
      inStock: 140,
      wholesaleNote: 'Розница: 5 000 ₸ / с документами: 5 500 ₸',
      image: '/images/products/zhbi.jpg',
      badge: 'ЛЮК КПР-14'
    },
    {
      id: 'medina-16',
      category: 'zhbi',
      title: 'Люк полимерный тяжелый (нагрузка 25 тн)',
      supplier: 'ИП «Медина» (Манарбек)',
      city: 'Караганда',
      price: 10000,
      unit: 'шт',
      weightKg: 45,
      gost: 'ГОСТ 3634-2019',
      inStock: 160,
      wholesaleNote: 'Высокопрочный композитный люк под грузовой транспорт',
      image: '/images/products/zhbi.jpg',
      badge: 'ПОЛИМЕР 25Т'
    }
  ];

  // Merge: hardcoded products + full catalog from data file
  const allProducts = [...products, ...MARKETPLACE_PRODUCTS];

  // Filtered and Sorted Products
  const filteredProducts = useMemo(() => {
    return allProducts.filter(p => {
      const matchCat = selectedCategory === 'all' || p.category === selectedCategory;
      const matchSearch = p.title.toLowerCase().includes(searchQuery.toLowerCase()) || p.supplier.toLowerCase().includes(searchQuery.toLowerCase());
      const matchCity = selectedCity === 'all' || p.city.toLowerCase() === selectedCity.toLowerCase();
      const matchPrice = priceMax >= 250000 || p.price <= priceMax;
      const matchInStock = !inStockOnly || p.inStock > 0;
      const matchGost = !gostOnly || (p.gost && p.gost.length > 0);
      const matchWholesale = !wholesaleOnly || (p.wholesaleNote && p.wholesaleNote.length > 0);

      return matchCat && matchSearch && matchCity && matchPrice && matchInStock && matchGost && matchWholesale;
    }).sort((a, b) => {
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      return 0; // default popular
    });
  }, [products, selectedCategory, searchQuery, selectedCity, sortBy, priceMax, inStockOnly, gostOnly, wholesaleOnly]);

  // Отображаемый список: каталог API (цена/сортировка на клиенте по загруженной выборке) или демо-товары
  const apiSorted = catalog.items; // уже отфильтровано и отсортировано сервером

  // Предложения поставщиков (реальные остатки и цены) — показываются выше справочного каталога
  const offersState = useMaterialOffers({ q: debouncedQuery, category: selectedCategory, city: selectedCity, reloadKey: offersReload });
  const offers = useMemo(() => {
    const list = offersState.items.filter(o =>
      (priceMax >= 250000 || o.price <= priceMax)
      && (!inStockOnly || o.inStock > 0)
      && (!gostOnly || o.gost)
      && (!wholesaleOnly || o.wholesalePrice > 0)
      && (deliveryType === 'all' || (deliveryType === 'delivery' ? o.delivery : o.pickup)));
    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [offersState.items, priceMax, inStockOnly, gostOnly, wholesaleOnly, deliveryType, sortBy]);
  // Фильтры «в наличии / ГОСТ / опт / доставка» есть только у предложений поставщиков
  const offerOnlyFilters = inStockOnly || gostOnly || wholesaleOnly || deliveryType !== 'all';

  const displayProducts = apiMode
    ? [...offers, ...(offerOnlyFilters ? [] : apiSorted.slice(0, visibleCount))]
    : filteredProducts;
  const foundCount = apiMode ? offers.length + (offerOnlyFilters ? 0 : catalog.filtered) : filteredProducts.length;
  const canLoadMore = apiMode && !offerOnlyFilters && catalog.status === 'ready'
    && (apiSorted.length > visibleCount || catalog.items.length < catalog.filtered);
  const sortPartial = false;

  const handleLoadMore = async () => {
    if (apiSorted.length > visibleCount) { setVisibleCount(v => v + PAGE_SIZE); return; }
    setLoadingMore(true);
    try {
      const data = await fetchCatalogPage(catalog.items.length, PAGE_SIZE);
      const region = selectedCity !== 'all' ? selectedCity : '';
      setCatalog(c => ({ ...c, items: [...c.items, ...data.items.map(it => mapApiItem(it, region))], filtered: Number(data.filtered) || c.filtered }));
      setVisibleCount(v => v + PAGE_SIZE);
    } catch (e) {
      showToast(`⚠️ Не удалось загрузить следующую страницу: ${e.message}`);
    } finally {
      setLoadingMore(false);
    }
  };

  const resetFilters = () => {
    setSelectedCategory('all'); setSelectedCity('all'); setSortBy('popular');
    setPriceMax(250000); setRadius(100); setInStockOnly(false); setGostOnly(false);
    setWholesaleOnly(false); setDeliveryType('all'); setSearchQuery('');
  };

  // Quantity helpers (количество: > 0, целое для штучных единиц)
  const handleQtyChange = (product, delta) => {
    const cur = Number(String(quantities[product.id] ?? 1).replace(',', '.')) || 1;
    const next = Math.max(1, Math.round((cur + delta) * 100) / 100);
    setQuantities({ ...quantities, [product.id]: isFractionalUnit(product.unit) ? next : Math.round(next) });
  };

  const handleQtyInput = (product, value) => {
    setQuantities({ ...quantities, [product.id]: value });
  };

  const handleAddToCart = (product) => {
    const parsed = parseQty(quantities[product.id] ?? 1, product.unit);
    if (!parsed.ok) { showToast(`⚠️ ${parsed.error}`); return; }
    if (!(product.price > 0)) { showToast('⚠️ У позиции нет цены — запросите цену у поставщика'); return; }
    const qty = parsed.value;
    const existing = cart.find(c => c.id === product.id);
    if (product.isOffer && product.inStock > 0 && qty + (existing?.count || 0) > product.inStock) {
      showToast(`⚠️ На складе поставщика только ${product.inStock.toLocaleString('ru-RU')} ${product.unit}`);
      return;
    }
    if (existing) {
      setCart(cart.map(c => c.id === product.id ? { ...c, count: Math.round((c.count + qty) * 100) / 100 } : c));
    } else {
      setCart([...cart, { ...product, count: qty }]);
    }
    setSelectedCartIds((prev) => (prev.includes(product.id) ? prev : [...prev, product.id]));
    showToast(`🛒 Добавлено в корзину: ${product.title} (${qty} ${product.unit})`);
  };

  const handleRemoveFromCart = (productId) => {
    setCart(cart.filter(c => c.id !== productId));
    setSelectedCartIds((prev) => prev.filter((id) => id !== productId));
  };

  const handleCartQtyChange = (productId, delta) => {
    setCart(cart.map(c => {
      if (c.id !== productId) return c;
      const newCount = Math.max(1, Math.round((c.count + delta) * 100) / 100);
      return { ...c, count: isFractionalUnit(c.unit) ? newCount : Math.round(newCount) };
    }));
  };

  const toggleCartSelect = (productId) => {
    setSelectedCartIds((prev) => (
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    ));
  };

  const allCartSelected = cart.length > 0 && cart.every((c) => selectedCartIds.includes(c.id));

  const toggleAllCartSelect = () => {
    if (allCartSelected) {
      setSelectedCartIds([]);
    } else {
      setSelectedCartIds(cart.map((c) => c.id));
    }
  };

  const handleRemoveSelectedCart = () => {
    const sel = new Set(selectedCartIds);
    const removed = cart.filter((c) => sel.has(c.id)).length;
    if (removed === 0) return;
    setCart(cart.filter((c) => !sel.has(c.id)));
    setSelectedCartIds([]);
    showToast(`🗑️ Удалено позиций: ${removed}`);
  };

  const handleClearCart = () => {
    setCart([]);
    setSelectedCartIds([]);
    showToast('🗑️ Корзина очищена');
  };

  // Только отмеченные чекбоксом товары участвуют в сумме, весе, транспорте и заказе
  const selectedCartItems = useMemo(() => {
    const sel = new Set(selectedCartIds);
    return cart.filter((item) => sel.has(item.id));
  }, [cart, selectedCartIds]);

  const cartSubtotal = useMemo(() => {
    return selectedCartItems.reduce((acc, item) => acc + (cartUnitPrice(item) * item.count), 0);
  }, [selectedCartItems]);

  const cartWeightKg = useMemo(() => {
    return selectedCartItems.reduce((acc, item) => acc + ((item.weightKg || 10) * item.count), 0);
  }, [selectedCartItems]);

  const recommendedVehicle = useMemo(() => {
    if (cartWeightKg <= 1500) return { name: 'Газель 1.5т (городская доставка)', cost: 12000, icon: '🚐' };
    if (cartWeightKg <= 5000) return { name: 'Валдай / Man 5т (среднетоннажный)', cost: 25000, icon: '🚚' };
    if (cartWeightKg <= 15000) return { name: 'Камаз / Самосвал 15т', cost: 45000, icon: '🚛' };
    return { name: 'Еврофура 20-25т (межгород / опт)', cost: 85000, icon: '🚜' };
  }, [cartWeightKg]);

  const cartTotalWithDelivery = cartSubtotal + (selectedCartItems.length > 0 ? recommendedVehicle.cost : 0);

  // AI BOM Calculator Trigger
  const handleRunAiBOMCalc = () => {
    const area = Math.max(1, parseFloat(calcArea) || 100);
    let baseItems = [];
    let tierAdvice = {};

    if (calcType === 'walls') {
      baseItems = [
        {
          id: 'bom-gasblock',
          category: 'blocks',
          image: '/images/products/blocks.jpg',
          weightKg: 18,
          name: 'Газоблок 600×300×200',
          count: Math.max(1, Math.round(area * 8.3)),
          unit: 'шт',
          basePrice: 980,
          specs: {
            econom: 'D400 (II сорт / прямая отгрузка с завода без поддонов)',
            standard: 'D500 ГОСТ (заводской блок ровной геометрии)',
            premium: 'Автоклавный Ytong / Экотон D500–D600 повышенной прочности',
          },
        },
        {
          id: 'bom-glue',
          category: 'cement',
          image: '/images/products/cement.jpg',
          weightKg: 25,
          name: 'Клей для газоблока (25 кг)',
          count: Math.max(1, Math.round(area * 0.4)),
          unit: 'мешков',
          basePrice: 2850,
          specs: {
            econom: 'Базовый цементно-песчаный клей (локальный завод РК)',
            standard: 'Клей AlinEX / Alina Pro тонкошовный морозостойкий',
            premium: 'Клей-пена + армированный полимерный клей Knauf / Weber',
          },
        },
        {
          id: 'bom-mesh',
          category: 'metal',
          image: '/images/products/metal.jpg',
          weightKg: 12,
          name: 'Арматурная сетка кладочная 50×50',
          count: Math.max(1, Math.round(area * 0.5)),
          unit: 'рулонов',
          basePrice: 6500,
          specs: {
            econom: 'Сетка Ø3 мм (чёрная проволока, локальный прокат)',
            standard: 'Сетка Ø4 мм ГОСТ (шаг 50×50 мм, карта/рулон)',
            premium: 'Оцинкованная сетка Ø4–5 мм или базальтовая сетка',
          },
        },
      ];
      tierAdvice = {
        econom: 'Берите газоблок напрямую со склада завода самовывозом или сборной машиной, клей — локального производства. Подходит для хозпостроек и перегородок.',
        standard: 'Оптимально для жилого дома: заводской D500 с паспортом + тонкошовный клей снижает мостики холода и экономит до 20% раствора.',
        premium: 'Максимальная теплоэффективность и геометрия ±1 мм: автоклавный блок премиум-серии, полимерный клей и оцинкованная/базальтовая кладочная сетка.',
      };
    } else if (calcType === 'foundation') {
      baseItems = [
        {
          id: 'bom-concrete',
          category: 'bulk',
          image: '/images/products/bulk.jpg',
          weightKg: 2400,
          name: 'Товарный бетон',
          count: Math.max(0.5, Math.round(area * 0.35 * 10) / 10),
          unit: 'м³',
          basePrice: 24500,
          specs: {
            econom: 'М-250 / М-300 (В22.5) прямой заказ с ближайшего РБУ',
            standard: 'Товарный бетон М-350 (В25) с паспортом качества и миксером',
            premium: 'М-400 (В30) П4 W8 F200 с гидрофобными присадками и бетононасосом',
          },
        },
        {
          id: 'bom-rebar',
          category: 'metal',
          image: '/images/products/metal.jpg',
          weightKg: 1000,
          name: 'Арматура А500С',
          count: Math.max(0.1, Math.round(area * 0.035 * 100) / 100),
          unit: 'тонн',
          basePrice: 365000,
          specs: {
            econom: 'Ø10–12 мм (мерная/немерная длина со скидкой металлобазы)',
            standard: 'Арматура А500С Ø12 мм ГОСТ 34028 (сертификат плавки)',
            premium: 'А500С Ø14 мм сертифицированная (Арселор / НЛМК) + усиление углов',
          },
        },
        {
          id: 'bom-wire',
          category: 'fasteners',
          image: '/images/products/fasteners.jpg',
          weightKg: 1,
          name: 'Вязальная проволока 1.2 мм',
          count: Math.max(1, Math.round(area * 0.2)),
          unit: 'кг',
          basePrice: 850,
          specs: {
            econom: 'Проволока ТО 1.2 мм в бухтах (без упаковки)',
            standard: 'Отожжённая проволока 1.2 мм ГОСТ 3282 в катушках',
            premium: 'Оцинкованная проволока 1.2 мм + фиксаторы защитного слоя',
          },
        },
      ];
      tierAdvice = {
        econom: 'Заказывайте бетон с ближайшего РБУ без бетононасоса (лоток) и берите немерную арматуру на перехлёст. Допустимо для лёгких пристроек и заборов.',
        standard: 'Надёжный фундамент по СНиП РК: бетон М-350 (В25) с обязательным вибрированием, сертифицированная арматура А500С Ø12 и проверка осадки конуса.',
        premium: 'Повышенная водонепроницаемость и запас прочности для многоэтажных или сложных грунтов: бетон W8 с пластификатором, Ø14 и фиксаторы арматуры.',
      };
    } else {
      baseItems = [
        {
          id: 'bom-cement',
          category: 'cement',
          image: '/images/products/cement.jpg',
          weightKg: 50,
          name: 'Цемент (мешок 50 кг)',
          count: Math.max(1, Math.round(area * 0.6)),
          unit: 'мешков',
          basePrice: 2450,
          specs: {
            econom: 'Цемент М400 Д20 (прямой паллетный закуп)',
            standard: 'Портландцемент М500 Д0 ГОСТ свежего помола',
            premium: 'М500 Д0 + готовый выравнивающий состав / наливной пол',
          },
        },
        {
          id: 'bom-sand',
          category: 'bulk',
          image: '/images/products/bulk.jpg',
          weightKg: 1500,
          name: 'Песок строительный',
          count: Math.max(0.5, Math.round(area * 0.1 * 10) / 10),
          unit: 'м³',
          basePrice: 5500,
          specs: {
            econom: 'Карьерный сеяный песок (без доп. промывки)',
            standard: 'Мытый речной песок фракции 1.5–2.5 мм (без глины)',
            premium: 'Кварцевый мытый песок фракционированный (в биг-бэгах)',
          },
        },
        {
          id: 'bom-fiber',
          category: 'insulation',
          image: '/images/products/insulation.jpg',
          weightKg: 1,
          name: 'Фиброволокно и пластификатор',
          count: Math.max(0.5, Math.round(area * 0.05 * 10) / 10),
          unit: 'кг',
          basePrice: 2200,
          specs: {
            econom: 'Полипропиленовая фибра 12 мм (базовый расход 0.6 кг/м³)',
            standard: 'Фиброволокно + пластификатор для тёплого пола',
            premium: 'Микрофибра + демпферная лента + праймер глубокого проникновения',
          },
        },
      ];
      tierAdvice = {
        econom: 'Цемент М400 + карьерный песок самосвалом минимизируют бюджет. Обязательно увлажняйте стяжку первые 3 дня от трещин.',
        standard: 'Мытый речной песок и М500 Д0 исключают усадку и пыление; фибра заменяет дорогостоящую сетку при толщине до 60 мм.',
        premium: 'Максимальная ровность под ламинат/кварцвинил и идеальная теплоотдача для тёплого пола за счёт пластификатора, кварцевого песка и грунтовки.',
      };
    }

    const mult = { econom: 0.85, standard: 1, premium: 1.25 };
    const resItems = baseItems.map((item) => {
      const prices = {
        econom: Math.round(item.basePrice * mult.econom),
        standard: Math.round(item.basePrice * mult.standard),
        premium: Math.round(item.basePrice * mult.premium),
      };
      const costs = {
        econom: Math.round(item.count * prices.econom),
        standard: Math.round(item.count * prices.standard),
        premium: Math.round(item.count * prices.premium),
      };
      return {
        ...item,
        prices,
        costs,
        cost: costs.standard,
      };
    });

    const totals = {
      econom: resItems.reduce((s, i) => s + i.costs.econom, 0),
      standard: resItems.reduce((s, i) => s + i.costs.standard, 0),
      premium: resItems.reduce((s, i) => s + i.costs.premium, 0),
    };

    const tiers = [
      {
        key: 'econom',
        badge: '−15% к рынку',
        title: 'Дешёвое (Эконом)',
        icon: '💸',
        subtitle: 'Минимум затрат на черновые этапы',
        advice: tierAdvice.econom,
        total: totals.econom,
      },
      {
        key: 'standard',
        badge: 'Оптимальный выбор',
        title: 'Среднее (Стандарт)',
        icon: '⚖️',
        subtitle: 'Баланс цены и качества по СНиП РК',
        advice: tierAdvice.standard,
        total: totals.standard,
      },
      {
        key: 'premium',
        badge: '+25% ресурс',
        title: 'Качественное (Премиум)',
        icon: '🏆',
        subtitle: 'Топ-бренды и максимальная прочность',
        advice: tierAdvice.premium,
        total: totals.premium,
      },
    ];

    setAiBOMResult({
      area,
      calcType,
      items: resItems,
      totalCost: totals.standard,
      totals,
      tiers,
      insights: [
        `✅ Расчёт произведен по нормам СНиП РК для объекта ${area} м².`,
        `📦 Резерв на подрезку и технологические потери: +5%.`,
        `🚚 Рекомендуемый транспорт для доставки всей партии: ${area > 80 ? 'Камаз 15т' : 'Валдай 5т'}.`
      ]
    });
    showToast('✨ AI-Спецификация и 3 стратегии закупа рассчитаны!');
  };

  const handleCheckoutSubmit = (e) => {
    e.preventDefault();
    if (selectedCartItems.length === 0) {
      showToast('⚠️ Отметьте галочкой хотя бы 1 товар для заказа');
      return;
    }
    const badLine = selectedCartItems.find(c => !parseQty(c.count, c.unit).ok || !(c.price > 0));
    if (badLine) { showToast(`⚠️ Проверьте количество и цену: «${badLine.title}»`); return; }
    if (!checkoutName.trim() || !checkoutPhone.trim() || !checkoutAddress.trim()) {
      showToast('⚠️ Укажите имя, телефон и адрес доставки');
      return;
    }

    const totalCost = cartTotalWithDelivery;

    // Онлайн-оплата не подключена: заказ без предоплаты, оплата поставщику после подтверждения

    // 2. Dispatch Platform Order to Manager CRM and Shared Orders
    const newOrder = createPlatformOrder({
      title: `Поставка стройматериалов (${selectedCartItems.length} наим., ${(cartWeightKg / 1000).toFixed(1)} т)`,
      category: 'Стройматериалы',
      amount: totalCost,
      budget: `${totalCost.toLocaleString()} ₸`,
      clientName: checkoutName || 'Заказчик',
      clientPhone: checkoutPhone || '+7 (707) 123-45-67',
      city: selectedCity === 'all' ? 'Алматы' : selectedCity,
      description: `Заказ стройматериалов на объект: ${checkoutAddress}. Состав: ${selectedCartItems.map(c => `${c.title} (${c.count} ${c.unit} × ${cartUnitPrice(c)} ₸${c.isOffer ? `, поставщик ${c.supplier}` : ', справочная цена'})`).join(', ')}. Транспорт: ${recommendedVehicle.name}. Оплата: ${noPrepaymentLabel(paymentMethod)}`,
      type: 'materials',
      status: 'new',
      paymentMethod: noPrepaymentLabel(paymentMethod),
      materials: selectedCartItems,
    });

    // Also persist in legacy materials list
    try {
      const savedOrders = JSON.parse(localStorage.getItem('qazgost_materials_orders') || '[]');
      localStorage.setItem('qazgost_materials_orders', JSON.stringify([newOrder, ...savedOrders]));
    } catch (err) {
      console.error(err);
    }

    // Удаляем из корзины только оформленные товары — неотмеченные остаются лежать
    const orderedIds = new Set(selectedCartItems.map((c) => c.id));
    setCart((prev) => prev.filter((c) => !orderedIds.has(c.id)));
    setSelectedCartIds((prev) => prev.filter((id) => !orderedIds.has(id)));
    setIsCheckoutModal(false);
    showToast(`🎉 Заказ ${newOrder.id} (${selectedCartItems.length} поз.) оформлен и отправлен Менеджеру! 🧱`);
  };

  const handleRfqSubmit = (e) => {
    e.preventDefault();
    showToast('📄 Оптовая тендерная заявка разослана поставщикам РК!');
    setRfqTitle('');
    setRfqVolume('');
    setRfqPhone('');
  };

  return (
    <div className="mmp-container mk-page">
      <MarketBackdrop variant="materials" />
      {toastMessage && <div className="mmp-toast">{toastMessage}</div>}

      {activeTab !== 'product' && activeTab !== 'cart' && (
        <>
      {/* Top Control Bar: Back + Search + Quick Filters in ONE single row */}
      <div className="mmp-top-toolbar">
        {!hideHeader && (
          <button className="mmp-back-btn" onClick={onBack} title="Назад к дашборду">
            <span>←</span>
            <span>Назад</span>
          </button>
        )}
        <div className="mmp-search-bar">
          <span className="search-icon">🔍</span>
          <input 
            type="text" 
            aria-label="Поиск материалов"
            placeholder="Поиск материалов: цемент, арматура, кирпич..." 
            value={searchQuery}
            onChange={e => {
              setSearchQuery(e.target.value);
              if (activeTab !== 'catalog') setActiveTab('catalog');
            }}
          />
          {searchQuery && (
            <button type="button" className="mmp-search-clear" onClick={() => setSearchQuery('')}>✕</button>
          )}
          {searchQuery.trim() && (
            <button
              type="button"
              className="mps-order-btn mps-order-btn--sm"
              style={{ marginTop: 0, whiteSpace: 'nowrap' }}
              onClick={() => openWorldSearch(searchQuery)}
            >
              🌍 {MARKETPLACES.length} площадок →
            </button>
          )}
          <span className="search-results-count" aria-live="polite">
            {catalog.status === 'loading' && apiMode ? 'Поиск…' : foundCount.toLocaleString('ru-RU')}
          </span>
        </div>

        {/* Inline Quick Filters */}
        <div className="wb-quick-filter-strip mmp-inline-filters">
          <button 
            className={`wb-filter-chip ${isFilterOpen ? 'active' : ''}`}
            onClick={() => {
              if (activeTab !== 'catalog') setActiveTab('catalog');
              setIsFilterOpen(!isFilterOpen);
            }}
          >
            <span>🎛️ Фильтры</span>
            {(() => {
              const count = [selectedCity !== 'all', inStockOnly, gostOnly, wholesaleOnly, deliveryType !== 'all', priceMax < 50000].filter(Boolean).length;
              return count > 0 ? <span className="wb-filter-count">{count}</span> : null;
            })()}
          </button>

          <MarketSelect
            ariaLabel="Регион цен"
            icon="📍"
            value={selectedCity}
            options={regionQuickOptions}
            searchable
            searchPlaceholder="Найти город…"
            onChange={(val) => { setSelectedCity(val); if (activeTab !== 'catalog') setActiveTab('catalog'); }}
          />

          <MarketSelect
            ariaLabel="Валюта"
            value={currency}
            options={CURRENCY_SELECT_OPTIONS}
            align="right"
            onChange={setCurrency}
          />

          <MarketSelect
            ariaLabel="Сортировка"
            value={sortBy}
            options={sortOptions}
            align="right"
            onChange={(val) => { setSortBy(val); if (activeTab !== 'catalog') setActiveTab('catalog'); }}
          />

          {!apiMode && (<>
          <button 
            className={`wb-filter-chip ${inStockOnly ? 'active' : ''}`}
            aria-pressed={inStockOnly}
            onClick={() => setInStockOnly(!inStockOnly)}
          >
            <span>📦 В наличии</span>
          </button>

          <button 
            className={`wb-filter-chip ${gostOnly ? 'active' : ''}`}
            aria-pressed={gostOnly}
            onClick={() => setGostOnly(!gostOnly)}
          >
            <span>📜 ГОСТ</span>
          </button>

          <button 
            className={`wb-filter-chip ${wholesaleOnly ? 'active' : ''}`}
            aria-pressed={wholesaleOnly}
            onClick={() => setWholesaleOnly(!wholesaleOnly)}
          >
            <span>⚡ Опт</span>
          </button>
          </>)}
        </div>
      </div>

      {/* Hero Banner */}
      <div className="mmp-hero-banner mk-hero mk-hero--materials">
        <div className="mmp-hero-left">
          <h2>
            <span>Маркетплейс строительных материалов</span>
          </h2>
          <p>
            Прямые поставки от заводов-производителей Казахстана. Оптовые и розничные цены, паспорта качества ГОСТ/СТ РК, калькулятор объёмов и быстрая доставка на объект.
          </p>
        </div>

        <div className="mmp-hero-stats">
          <div className="mmp-stat-pill">
            <strong>{apiMode && catalog.status === 'ready' && !debouncedQuery && selectedCategory === 'all' ? catalog.filtered.toLocaleString('ru-RU') : '10 000+'}</strong>
            <span>материалов в каталоге цен</span>
          </div>
          <div className="mmp-stat-pill">
            <strong>×{(apiMode ? catalog.coefficient : 1).toLocaleString('ru-RU')}</strong>
            <span>{selectedCity !== 'all' ? `коэффициент: ${selectedCity}` : 'региональный коэффициент'}</span>
          </div>
          <div className="mmp-stat-pill">
            <strong>Без предоплаты</strong>
            <span>оплата поставщику после подтверждения</span>
          </div>
        </div>
      </div>

      {/* Navigation Cards (без горизонтального скролла) */}
      <div className="mmp-mode-grid" role="tablist" aria-label="Разделы маркетплейса">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'catalog'}
          className={`mmp-mode-card is-gold ${activeTab === 'catalog' ? 'active' : ''}`}
          onClick={() => setActiveTab('catalog')}
        >
          <span className="mmp-mode-icon" aria-hidden="true"><img src="/material-icons/all.webp" alt="" className="mmp-mode-icon3d" draggable="false" /></span>
          <span className="mmp-mode-body">
            <strong>Каталог материалов</strong>
            <small>10 000+ позиций РК</small>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'world'}
          className={`mmp-mode-card is-cyan ${activeTab === 'world' ? 'active' : ''}`}
          onClick={() => setActiveTab('world')}
        >
          <span className="mmp-mode-icon" aria-hidden="true"><img src="/vip-icons/inspect.webp" alt="" className="mmp-mode-icon3d" draggable="false" /></span>
          <span className="mmp-mode-body">
            <strong>Площадки мира</strong>
            <small>Kaspi, Ali, Temu · {MARKETPLACES.length}</small>
          </span>
          <span className="mmp-mode-pill">{MARKETPLACES.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ai_calc'}
          className={`mmp-mode-card is-violet ${activeTab === 'ai_calc' ? 'active' : ''}`}
          onClick={() => setActiveTab('ai_calc')}
        >
          <span className="mmp-mode-icon" aria-hidden="true"><img src="/vip-icons/ruler.webp" alt="" className="mmp-mode-icon3d" draggable="false" /></span>
          <span className="mmp-mode-body">
            <strong>AI-Калькулятор BOM</strong>
            <small>Расчёт расхода с ИИ</small>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rfq'}
          className={`mmp-mode-card is-amber ${activeTab === 'rfq' ? 'active' : ''}`}
          onClick={() => setActiveTab('rfq')}
        >
          <span className="mmp-mode-icon" aria-hidden="true"><img src="/vip-icons/lots.webp" alt="" className="mmp-mode-icon3d" draggable="false" /></span>
          <span className="mmp-mode-body">
            <strong>Оптовый тендер</strong>
            <small>Запрос цен у баз</small>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'supplier'}
          className={`mmp-mode-card is-rose ${activeTab === 'supplier' ? 'active' : ''}`}
          onClick={() => setActiveTab('supplier')}
        >
          <span className="mmp-mode-icon" aria-hidden="true"><img src="/vip-icons/building.webp" alt="" className="mmp-mode-icon3d" draggable="false" /></span>
          <span className="mmp-mode-body">
            <strong>Я поставщик</strong>
            <small>Добавить свои товары</small>
          </span>
        </button>

        <button
          type="button"
          className={`mmp-mode-card is-emerald ${cart.length > 0 ? 'has-items' : ''}`}
          onClick={openCartPage}
        >
          <span className="mmp-mode-icon" aria-hidden="true"><img src="/vip-icons/docs.webp" alt="" className="mmp-mode-icon3d" draggable="false" /></span>
          <span className="mmp-mode-body">
            <strong>Корзина</strong>
            <small>{cart.length > 0 ? `${cart.length} поз. к заказу` : 'Оформление заказа'}</small>
          </span>
          {cart.length > 0 && <span className="mmp-mode-pill is-emerald">{cart.length}</span>}
        </button>
      </div>
        </>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* TAB 1: CATALOG                                              */}
      {/* ─────────────────────────────────────────────────────────── */}
      {activeTab === 'catalog' && (
        <div className="mmp-content">
          {!apiMode && (
            <div className="mkt-notice mkt-notice--warn" role="status">
              <span>Каталог цен недоступен ({catalog.error}). Показаны демо-товары: цены и наличие условные.</span>
              <button type="button" className="mkt-notice-btn" onClick={() => setReloadKey(k => k + 1)}>Повторить</button>
            </div>
          )}

          {/* Mobile Bottom-Sheet Backdrop (outside CSS grid so it never shifts columns) */}
          {isFilterOpen && (
            <div className="mmp-filter-backdrop" onClick={() => setIsFilterOpen(false)} />
          )}

          <div className={`mmp-main-layout ${isFilterOpen ? 'mmp-filters-hidden' : ''}`}>
            {/* Left Sidebar Filters */}
            <aside className={`mmp-sidebar ${isFilterOpen ? 'open-mobile' : ''}`}>
              <div className="mmp-sidebar-mobile-header">
                <h3>🎛️ Фильтры каталога</h3>
                <button className="mmp-sidebar-close-btn" onClick={() => setIsFilterOpen(false)}>✕</button>
              </div>
              <div className="mmp-sidebar-drag-handle" />
              <div className="mmp-filter-group">
                <label>🏷️ Категория</label>
                <MarketSelect
                  variant="field"
                  ariaLabel="Категория материалов"
                  value={selectedCategory}
                  options={categorySelectOptions}
                  searchable
                  searchPlaceholder="Найти категорию…"
                  onChange={setSelectedCategory}
                />
              </div>

              <div className="mmp-filter-group">
                <label>📍 Регион цен</label>
                <MarketSelect
                  variant="field"
                  icon="📍"
                  ariaLabel="Регион цен"
                  value={selectedCity}
                  options={regionSidebarOptions}
                  searchable
                  searchPlaceholder="Найти город…"
                  onChange={setSelectedCity}
                />
              </div>

              {!apiMode && (<>
              <div className="mmp-filter-group">
                <label>📏 Радиус поставки: {radius} км</label>
                <input 
                  type="range" 
                  aria-label="Радиус поставки, км"
                  min="10" 
                  max="200" 
                  step="10"
                  value={radius} 
                  onChange={e => setRadius(Number(e.target.value))}
                  className="mmp-slider"
                />
                <div className="mmp-slider-labels">
                  <span>10 км</span>
                  <span>200 км</span>
                </div>
              </div>

              <div className="mmp-filter-group">
                <label>📋 Сертификация и Наличие</label>
                <div className="mmp-checkbox-group">
                  <label className="mmp-check-label">
                    <input 
                      type="checkbox" 
                      checked={inStockOnly} 
                      onChange={e => setInStockOnly(e.target.checked)} 
                    />
                    <span>📦 Только в наличии</span>
                  </label>
                  <label className="mmp-check-label">
                    <input 
                      type="checkbox" 
                      checked={gostOnly} 
                      onChange={e => setGostOnly(e.target.checked)} 
                    />
                    <span>📜 Сертификат ГОСТ / СТ РК</span>
                  </label>
                  <label className="mmp-check-label">
                    <input 
                      type="checkbox" 
                      checked={wholesaleOnly} 
                      onChange={e => setWholesaleOnly(e.target.checked)} 
                    />
                    <span>⚡ Есть оптовые скидки</span>
                  </label>
                </div>
              </div>
              </>)}

              <div className="mmp-filter-group">
                <label>💰 Макс. цена (за ед.)</label>
                <div className="mmp-slider-labels">
                  <span>{priceMax >= 250000 ? "Без ограничения" : `до ${fmtPrice(priceMax)}`}</span>
                </div>
                <input 
                  type="range" 
                  aria-label="Максимальная цена, ₸"
                  min="500" 
                  max="250000" 
                  step="1000"
                  value={priceMax} 
                  onChange={e => setPriceMax(Number(e.target.value))}
                  className="mmp-slider"
                />
              </div>

              <div className="mmp-filter-group">
                <label>🚚 Варианты поставки</label>
                <div className="mmp-radio-group">
                  <label className="mmp-radio-label">
                    <input 
                      type="radio" 
                      name="mmp_delivery" 
                      checked={deliveryType === 'all'} 
                      onChange={() => setDeliveryType('all')} 
                    />
                    <span>Все варианты</span>
                  </label>
                  <label className="mmp-radio-label">
                    <input 
                      type="radio" 
                      name="mmp_delivery" 
                      checked={deliveryType === 'delivery'} 
                      onChange={() => setDeliveryType('delivery')} 
                    />
                    <span>С доставкой на объект</span>
                  </label>
                  <label className="mmp-radio-label">
                    <input 
                      type="radio" 
                      name="mmp_delivery" 
                      checked={deliveryType === 'pickup'} 
                      onChange={() => setDeliveryType('pickup')} 
                    />
                    <span>Самовывоз со склада</span>
                  </label>
                </div>
              </div>

              <div className="mmp-sidebar-actions">
                <button className="mmp-sidebar-submit-btn" onClick={() => setIsFilterOpen(false)}>
                  Показать {foundCount.toLocaleString('ru-RU')} товаров
                </button>
                <button 
                  className="mmp-sidebar-reset-btn" 
                  onClick={() => { resetFilters(); showToast('🔄 Фильтры сброшены'); }}
                >
                  🔄 Сбросить фильтры
                </button>
              </div>
            </aside>

            {/* Right Results Column */}
            <div className="mmp-results">
              {/* Visual Category Cards (без скроллбара) */}
              <div className="mmp-cat-panel">
                <div className="mmp-cat-panel-head">
                  <span>Категории материалов</span>
                  <button
                    type="button"
                    className="mmp-cat-toggle"
                    onClick={() => setShowAllCats((v) => !v)}
                  >
                    {showAllCats ? 'Свернуть ▴' : `Показать все ${categories.length} категорий ▾`}
                  </button>
                </div>
                <div className="mmp-cat-grid" role="group" aria-label="Категории материалов">
                  {(showAllCats ? categories : categories.slice(0, 12)).map(cat => (
                    <button
                      type="button"
                      key={cat.id}
                      className={`mmp-cat-card ${selectedCategory === cat.id ? 'active' : ''}`}
                      aria-pressed={selectedCategory === cat.id}
                      onClick={() => setSelectedCategory(cat.id)}
                    >
                      <img src={cat.img} alt="" className="mmp-cat-icon3d" loading="lazy" draggable="false" />
                      <span className="mmp-cat-name">{cat.name}</span>
                      {cat.sub && <span className="mmp-cat-sub">{cat.sub}</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sort selector bar inside results */}
              <div className="mmp-sort-bar">
                <span>Сортировка:</span>
                <MarketSelect
                  ariaLabel="Сортировка результатов"
                  value={sortBy}
                  options={sortOptions}
                  align="right"
                  onChange={setSortBy}
                />
              </div>

              {sortPartial && (
                <div className="mkt-notice" role="status">
                  Сортировка по цене применена к {catalog.items.length.toLocaleString('ru-RU')} загруженным позициям из {catalog.filtered.toLocaleString('ru-RU')}. Уточните поиск или категорию, чтобы отсортировать всю выборку.
                </div>
              )}

              {/* Products Grid */}
              {apiMode && catalog.status === 'loading' ? (
                <div className="mmp-products-grid" aria-busy="true" aria-label="Загрузка каталога">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="mkt-skeleton-card" aria-hidden="true">
                      <div className="mkt-skel mkt-skel-img" />
                      <div className="mkt-skel mkt-skel-line" />
                      <div className="mkt-skel mkt-skel-line short" />
                      <div className="mkt-skel mkt-skel-price" />
                    </div>
                  ))}
                </div>
              ) : displayProducts.length === 0 ? (
                <div className="mkt-empty" role="status">
                  <h3>Ничего не найдено</h3>
                  <p>{searchQuery ? `По запросу «${searchQuery}» нет материалов` : 'В этой категории нет позиций'}{selectedCity !== 'all' ? ` для региона ${selectedCity}` : ''}. Измените запрос или найдите напрямую на мировых площадках.</p>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                    {searchQuery && (
                      <button type="button" className="mmp-btn-add-cart" onClick={() => openWorldSearch(searchQuery)}>
                        🌍 Найти «{searchQuery}» на Kaspi, AliExpress, Temu и {MARKETPLACES.length} площадках →
                      </button>
                    )}
                    <button type="button" className="mkt-btn-secondary" onClick={resetFilters}>Сбросить фильтры</button>
                  </div>
                </div>
              ) : (
              <div className="mmp-products-grid">
                {displayProducts.map(p => {
                  const currentQty = quantities[p.id] ?? 1;
                  const fractional = isFractionalUnit(p.unit);
                  return (
                    <article key={p.id} className={`mmp-product-card ${p.isOffer ? 'is-offer' : p.isApi ? 'is-api' : 'is-demo'}`}>
                      <a
                        href={productUrl(p)}
                        className={`mmp-card-img-wrap mmp-card-img-link ${p.image ? '' : `no-image ${hatchClass(p.category)}`}`}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
                            e.preventDefault();
                            openProductDetail(p);
                          } else {
                            try { localStorage.setItem(`mmp_product_${p.id}`, JSON.stringify(p)); } catch { /* ignore */ }
                          }
                        }}
                      >
                        {p.image
                          ? <img src={p.image} alt={p.isApi ? `Иллюстрация категории: ${p.title}` : p.title} loading="lazy" />
                          : <span className="mkt-img-placeholder">Фото нет · {p.unit}</span>}
                        {!p.isApi && !p.isOffer && <span className="mkt-badge mkt-badge--demo">Демо</span>}
                        {!p.isApi && !p.isOffer && p.badge && <span className="mmp-card-badge">{p.badge}</span>}
                        {p.isOffer && <span className="mkt-badge mkt-badge--offer">Поставщик</span>}
                        {p.isApi && <span className="mkt-badge mkt-badge--ref" title="Ориентир рынка из прайс-базы QazGost; закупку выполняет менеджер платформы">Справочная цена</span>}
                        {p.gost && <span className="mmp-card-gost">{p.gost}</span>}
                      </a>

                      <div className="mmp-card-body">
                        <h4 className="mmp-card-title" title={p.title}>
                          <a
                            href={productUrl(p)}
                            className="mmp-card-title-link"
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
                                e.preventDefault();
                                openProductDetail(p);
                              } else {
                                try { localStorage.setItem(`mmp_product_${p.id}`, JSON.stringify(p)); } catch { /* ignore */ }
                              }
                            }}
                          >
                            {p.title}
                          </a>
                        </h4>
                        <div className="mmp-card-supplier">
                          <span aria-hidden="true">🏭</span>
                          <span>{p.supplier}</span>
                        </div>

                        <div className="mmp-card-specs">
                          {p.isApi ? (
                            <>
                              <span className="mmp-spec-tag">Код: {p.code}</span>
                              {catalog.coefficient !== 1 && <span className="mmp-spec-tag">{p.city} ×{catalog.coefficient}</span>}
                            </>
                          ) : (
                            <>
                              <span className="mmp-spec-tag">📍 {p.city}</span>
                              {p.inStock !== undefined && <span className="mmp-spec-tag">📦 {Number(p.inStock).toLocaleString('ru-RU')} {p.unit}</span>}
                            </>
                          )}
                        </div>

                        <div className="mmp-card-price-row">
                          <div className="mkt-price-tag">
                            {p.price > 0
                              ? <><span className="mmp-price-val">{fmtKzt(p.price)}</span><span className="mmp-price-unit">за {p.unit}</span></>
                              : <span className="mmp-price-unit">Цена по запросу</span>}
                            {p.wholesaleNote && <span className="mmp-wholesale-note">{p.wholesaleNote}</span>}
                            {p.isOffer && p.referencePrice > 0 && (
                              <span className="mmp-wholesale-note">Справочно: {fmtKzt(p.referencePrice)} ({p.price <= p.referencePrice ? 'ниже' : 'выше'} рынка на {Math.abs(Math.round((p.price / p.referencePrice - 1) * 100))}%)</span>
                            )}
                          </div>
                        </div>

                        <div className="mmp-card-actions">
                          <div className="mmp-qty-control">
                            <button type="button" className="mmp-qty-btn" aria-label="Уменьшить количество" onClick={() => handleQtyChange(p, -1)}>−</button>
                            <input
                              className="mmp-qty-val mkt-qty-input"
                              type="number"
                              inputMode={fractional ? 'decimal' : 'numeric'}
                              min={fractional ? 0.01 : 1}
                              step={fractional ? 0.1 : 1}
                              value={currentQty}
                              aria-label={`Количество, ${p.unit}`}
                              onChange={e => handleQtyInput(p, e.target.value)}
                            />
                            <button type="button" className="mmp-qty-btn" aria-label="Увеличить количество" onClick={() => handleQtyChange(p, 1)}>+</button>
                          </div>

                          <button type="button" className="mmp-btn-add-cart" disabled={!(p.price > 0)} onClick={() => handleAddToCart(p)}>
                            <span aria-hidden="true">🛒</span>
                            <span>В корзину</span>
                          </button>
                        </div>

                        <div className="mmp-card-more-row">
                          <button type="button" className="mmp-card-more-btn" onClick={() => openProductDetail(p)}>
                            <span>Подробнее</span>
                            <span aria-hidden="true">→</span>
                          </button>
                          <a
                            href={productUrl(p)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mmp-card-newtab-btn"
                            title="Открыть карточку товара в новой вкладке"
                            aria-label={`Открыть «${p.title}» в новой вкладке`}
                            onClick={() => { try { localStorage.setItem(`mmp_product_${p.id}`, JSON.stringify(p)); } catch { /* ignore */ } }}
                          >
                            ↗
                          </a>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              )}

              {canLoadMore && (
                <div className="mkt-load-more">
                  <button type="button" className="mkt-btn-secondary" onClick={handleLoadMore} disabled={loadingMore}>
                    {loadingMore ? 'Загрузка…' : `Показать ещё (показано ${displayProducts.length.toLocaleString('ru-RU')} из ${catalog.filtered.toLocaleString('ru-RU')})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'product' && (
        <div className="mmp-content mmp-detail-page">
          {productLoading && !selectedProduct ? (
            <div className="mkt-empty" role="status">
              <h3>Загрузка карточки товара…</h3>
            </div>
          ) : !selectedProduct ? (
            <div className="mkt-empty" role="status">
              <h3>Товар не выбран</h3>
              <button type="button" className="mkt-btn-secondary" onClick={closeProductDetail}>← Вернуться в каталог</button>
            </div>
          ) : (() => {
            const p = selectedProduct;
            const currentQty = quantities[p.id] ?? 1;
            const fractional = isFractionalUnit(p.unit);
            const totalSum = Math.round((Number(p.price) || 0) * (Number(currentQty) || 1));
            const cityForEta = selectedCity !== 'all' ? selectedCity : 'almaty';
            const related = displayProducts.filter((x) => x.id !== p.id).slice(0, 4);

            // Описание и рекомендации на основе данных товара
            const descriptionText = p.description || `${p.title} — строительный материал из каталога QazGost (единица учёта: ${p.unit}${p.code ? `, код ЭСН РК: ${p.code}` : ''}). Подходит для частного и коммерческого строительства по нормам СНиП РК и ГОСТ/СТ РК. Доступен заказ напрямую через платформу без предоплаты или покупка с доставкой через проверенные площадки.`;
            const recommendations = [
              `Закладывайте технологический запас 7–10% к расчётному объёму (${p.unit}) на подрезку и бой при монтаже.`,
              `При приёмке на объекте проверяйте паспорт качества, маркировку партии и соответствие ${p.gost || 'ГОСТ / СТ РК'}.`,
              `Для крупных объёмов оформляйте заявку без предоплаты — менеджер QazGost согласует оптовую скидку и логистику в ${p.city || 'ваш регион'}.`,
              `Храните материал на ровной сухой площадке, защищённой от осадков и прямого контакта с грунтом.`,
            ];

            // Отзывы (только реальные пользовательские, без фейковых)
            void reviewsTick;
            const reviewKey = `mmp_reviews_${p.id}`;
            let allReviews = [];
            try {
              const raw = localStorage.getItem(reviewKey);
              if (raw) allReviews = JSON.parse(raw);
            } catch { /* ignore */ }
            const avgRating = allReviews.length > 0
              ? (allReviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / allReviews.length).toFixed(1)
              : null;

            const handleAddReview = (e) => {
              e.preventDefault();
              if (!reviewText.trim()) return;
              const next = [
                {
                  id: `rev-${Date.now()}`,
                  author: reviewAuthor.trim() || 'Покупатель QazGost',
                  rating: reviewRating,
                  date: new Date().toLocaleDateString('ru-RU'),
                  text: reviewText.trim(),
                },
                ...allReviews,
              ];
              try { localStorage.setItem(reviewKey, JSON.stringify(next)); } catch { /* ignore */ }
              setReviewAuthor('');
              setReviewText('');
              setReviewRating(5);
              setReviewsTick((t) => t + 1);
              showToast('★ Спасибо! Ваш отзыв опубликован');
            };

            return (
              <>
                <div className="mmp-detail-topbar">
                  <div className="mmp-detail-nav-left">
                    <button type="button" className="mmp-detail-back-btn" onClick={closeProductDetail}>
                      ← Назад к каталогу
                    </button>
                    <nav className="mmp-detail-crumbs" aria-label="Навигация">
                      <span>Каталог</span>
                      <span>/</span>
                      {p.category && <><span>{p.category}</span><span>/</span></>}
                      <strong>{p.title}</strong>
                    </nav>
                  </div>
                  <div className="mmp-detail-topbar-actions">
                    <MarketSelect
                      ariaLabel="Валюта"
                      value={currency}
                      options={CURRENCY_SELECT_OPTIONS}
                      align="right"
                      onChange={setCurrency}
                    />
                    <button
                      type="button"
                      className="mmp-detail-util-btn"
                      onClick={() => {
                        const fullUrl = `${window.location.origin}${productUrl(p)}`;
                        navigator.clipboard?.writeText(fullUrl).then(() => showToast('🔗 Ссылка на товар скопирована')).catch(() => showToast(fullUrl));
                      }}
                    >
                      🔗 Ссылка
                    </button>
                    <a
                      href={productUrl(p)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mmp-detail-util-btn"
                      onClick={() => { try { localStorage.setItem(`mmp_product_${p.id}`, JSON.stringify(p)); } catch { /* ignore */ } }}
                    >
                      ↗ Новая вкладка
                    </a>
                    <button
                      type="button"
                      className="mmp-detail-util-btn mmp-detail-cart-btn"
                      onClick={openCartPage}
                    >
                      🛒 Корзина{cart.length > 0 ? ` (${cart.length})` : ''}
                    </button>
                  </div>
                </div>

                <div className="mmp-detail-grid">
                  <div className="mmp-detail-left">
                    <div className={`mmp-detail-media ${p.image ? '' : `no-image ${hatchClass(p.category)}`}`}>
                      {p.image
                        ? <img src={p.image} alt={p.title} />
                        : <span className="mkt-img-placeholder">Фото нет · {p.unit}</span>}
                      <div className="mmp-detail-badges">
                        {p.isApi && <span className="mkt-badge mkt-badge--ref">Справочная цена</span>}
                        {p.isOffer && <span className="mkt-badge mkt-badge--offer">Поставщик</span>}
                        {!p.isApi && !p.isOffer && <span className="mkt-badge mkt-badge--demo">Демо</span>}
                        {p.gost && <span className="mmp-card-gost">{p.gost}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="mmp-detail-right">
                    <h1 className="mmp-detail-title">{p.title}</h1>
                    <div className="mmp-detail-meta-bar">
                      {avgRating && <span className="mmp-detail-rating-pill">★ {avgRating} · {allReviews.length} отз.</span>}
                      <span>🏭 {p.supplier}</span>
                      {p.code && <span className="mmp-spec-tag">Код: {p.code}</span>}
                    </div>

                    <div className="mmp-detail-buy-box">
                      <div className="mmp-detail-price-line">
                        {p.price > 0 ? (
                          <>
                            <strong className="mmp-detail-price">{fmtKzt(p.price)}</strong>
                            <span className="mmp-detail-unit">за {p.unit}</span>
                          </>
                        ) : (
                          <strong className="mmp-detail-price">Цена по запросу</strong>
                        )}
                      </div>
                      {p.wholesaleNote && <p className="mmp-detail-note">{p.wholesaleNote}</p>}
                      {p.isOffer && p.referencePrice > 0 && (
                        <p className="mmp-detail-note">
                          Справочно по рынку: {fmtKzt(p.referencePrice)} ({p.price <= p.referencePrice ? 'ниже' : 'выше'} на {Math.abs(Math.round((p.price / p.referencePrice - 1) * 100))}%)
                        </p>
                      )}

                      <div className="mmp-detail-buy-controls">
                        <div className="mmp-qty-control">
                          <button type="button" className="mmp-qty-btn" aria-label="Уменьшить количество" onClick={() => handleQtyChange(p, -1)}>−</button>
                          <input
                            className="mmp-qty-val mkt-qty-input"
                            type="number"
                            inputMode={fractional ? 'decimal' : 'numeric'}
                            min={fractional ? 0.01 : 1}
                            step={fractional ? 0.1 : 1}
                            value={currentQty}
                            aria-label={`Количество, ${p.unit}`}
                            onChange={(e) => handleQtyInput(p, e.target.value)}
                          />
                          <button type="button" className="mmp-qty-btn" aria-label="Увеличить количество" onClick={() => handleQtyChange(p, 1)}>+</button>
                        </div>

                        <button type="button" className="mmp-btn-add-cart mmp-detail-add-btn" disabled={!(p.price > 0)} onClick={() => handleAddToCart(p)}>
                          <span>🛒 Добавить в корзину</span>
                          {p.price > 0 && <span>· {fmtKzt(totalSum)}</span>}
                        </button>
                      </div>
                    </div>

                    <div className="mmp-detail-stores">
                      <div className="mmp-detail-stores-head">
                        <h4>🌍 Заказать напрямую на площадках мира</h4>
                        <span>Доставка: {selectedCity !== 'all' ? selectedCity : 'Алматы / РК'}</span>
                      </div>
                      <div className="mmp-detail-stores-grid">
                        {CARD_QUICK_STORES.map((m) => {
                          const eta = estimateDelivery(m, cityForEta);
                          return (
                            <a
                              key={m.id}
                              className="mmp-detail-store-card"
                              href={searchUrl(m, p.title)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <div className="mmp-detail-store-name">{m.flag} {m.name}</div>
                              <div className="mmp-detail-store-eta">{eta.label} · {eta.method}</div>
                              <span className="mmp-detail-store-go">Перейти ↗</span>
                            </a>
                          );
                        })}
                      </div>
                      <button type="button" className="mmp-detail-all-stores-btn" onClick={() => openWorldSearch(p.title)}>
                        🌍 Сравнить цены и сроки доставки на всех {MARKETPLACES.length} площадках мира →
                      </button>
                    </div>
                  </div>
                </div>

                {/* Информация о товаре — на всю ширину, три равные колонки */}
                <div className="mmp-detail-info-grid">
                  <div className="mmp-detail-specs-card">
                    <h4>📝 Описание товара</h4>
                    <p className="mmp-detail-desc-text">{descriptionText}</p>
                  </div>

                  <div className="mmp-detail-specs-card">
                    <h4>💡 Рекомендации</h4>
                    <ul className="mmp-detail-rec-list">
                      {recommendations.map((rec, idx) => (
                        <li key={idx}>{rec}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="mmp-detail-specs-card">
                    <h4>📋 Характеристики</h4>
                    <dl className="mmp-detail-specs">
                      <div><dt>Наименование</dt><dd>{p.title}</dd></div>
                      {p.code && <div><dt>Код (ЭСН РК)</dt><dd>{p.code}</dd></div>}
                      <div><dt>Источник</dt><dd>{p.supplier}</dd></div>
                      <div><dt>Регион цен</dt><dd>{p.city || 'Вся РК'}{catalog.coefficient !== 1 && p.isApi ? ` (×${catalog.coefficient})` : ''}</dd></div>
                      <div><dt>Единица</dt><dd>{p.unit}</dd></div>
                      {p.category && <div><dt>Категория</dt><dd>{p.category}</dd></div>}
                      {p.gost && <div><dt>Стандарт</dt><dd>{p.gost}</dd></div>}
                      {p.inStock !== undefined && <div><dt>На складе</dt><dd>{Number(p.inStock).toLocaleString('ru-RU')} {p.unit}</dd></div>}
                      {p.weightKg ? <div><dt>Вес единицы</dt><dd>{p.weightKg} кг</dd></div> : null}
                      {p.isOffer && (
                        <div>
                          <dt>Получение</dt>
                          <dd>{p.delivery && p.pickup ? 'Доставка или самовывоз' : p.delivery ? 'Доставка на объект' : 'Самовывоз'}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>

                {related.length > 0 && (
                  <div className="mmp-detail-related">
                    <h4>Рекомендуемые и похожие материалы</h4>
                    <div className="mmp-detail-related-grid">
                      {related.map((r) => (
                        <button key={r.id} type="button" className="mmp-detail-related-card" onClick={() => openProductDetail(r)}>
                          <div className="mmp-detail-related-img">
                            {r.image ? <img src={r.image} alt={r.title} loading="lazy" /> : <span>📦</span>}
                          </div>
                          <div className="mmp-detail-related-body">
                            <strong>{r.title}</strong>
                            <span>{r.price > 0 ? `${fmtKzt(r.price)} / ${r.unit}` : 'Цена по запросу'}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Отзывы о товаре — после рекомендаций */}
                <div className="mmp-detail-reviews">
                  <div className="mmp-detail-reviews-head">
                    <h4>⭐ Отзывы ({allReviews.length})</h4>
                    {avgRating && <span className="mmp-detail-rating-pill">★ {avgRating} / 5.0</span>}
                  </div>

                  {allReviews.length === 0 ? (
                    <p className="mmp-detail-desc-text" style={{ color: '#9e96bd' }}>
                      Отзывов пока нет — станьте первым, кто поделится впечатлением об этом материале.
                    </p>
                  ) : (
                    <div className="mmp-detail-reviews-list">
                      {allReviews.map((rev) => (
                        <div key={rev.id} className="mmp-review-item">
                          <div className="mmp-review-top">
                            <strong>{rev.author}</strong>
                            <span className="mmp-review-stars">{'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)}</span>
                          </div>
                          <p>{rev.text}</p>
                          <small>{rev.date}</small>
                        </div>
                      ))}
                    </div>
                  )}

                  <form className="mmp-review-form" onSubmit={handleAddReview}>
                    <h5>Оставить отзыв</h5>
                    <div className="mmp-review-form-row">
                      <input
                        type="text"
                        placeholder="Ваше имя"
                        value={reviewAuthor}
                        onChange={(e) => setReviewAuthor(e.target.value)}
                      />
                      <div className="mmp-review-star-picker" role="radiogroup" aria-label="Оценка">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            className={star <= reviewRating ? 'active' : ''}
                            onClick={() => setReviewRating(star)}
                            aria-label={`${star} звёзд`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      placeholder="Поделитесь опытом: качество материала, точность цены, доставка..."
                      value={reviewText}
                      onChange={(e) => setReviewText(e.target.value)}
                      required
                    />
                    <button type="submit" className="mmp-review-submit">Опубликовать отзыв</button>
                  </form>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {activeTab === 'world' && (
        <div className="mmp-content"><MarketplaceSearchPanel initialQuery={worldQuery} initialCity={selectedCity} /></div>
      )}

      {activeTab === 'supplier' && (
        <SupplierPanel showToast={showToast} onChanged={() => setOffersReload(k => k + 1)} />
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* TAB 2: AI BOM CALCULATOR                                    */}
      {/* ─────────────────────────────────────────────────────────── */}
      {activeTab === 'ai_calc' && (
        <div className="mmp-ai-box">
          <div className="mmp-ai-head">
            <span style={{ fontSize: '1.5rem' }}>🤖</span>
            <div>
              <h3>AI-Калькулятор потребности стройматериалов (BOM)</h3>
              <p style={{ color: '#cbc5e3', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                Введите базовые размеры объекта — нейросеть рассчитает точную спецификацию материалов по нормам расхода СНиП РК.
              </p>
            </div>
          </div>

          <div className="mmp-ai-grid">
            <div className="mmp-ai-input-group">
              <label>Тип конструкции:</label>
              <MarketSelect
                variant="field"
                ariaLabel="Тип конструкции"
                value={calcType}
                options={[
                  { value: 'walls', label: 'Возведение стен (газоблок + клей)', icon: '🧱' },
                  { value: 'foundation', label: 'Заливка монолитного фундамента', icon: '🏗️' },
                  { value: 'screed', label: 'Стяжка пола и выравнивание', icon: '📐' },
                ]}
                onChange={setCalcType}
              />
            </div>

            <div className="mmp-ai-input-group">
              <label>Площадь / Объём конструкции (м²):</label>
              <input 
                type="number" 
                value={calcArea} 
                onChange={e => setCalcArea(e.target.value)} 
                min="1" 
              />
            </div>
          </div>

          <button className="mmp-ai-btn-calc" onClick={handleRunAiBOMCalc}>
            ⚡ Рассчитать спецификацию и рекомендации
          </button>

          {aiBOMResult && (
            <div className="mmp-ai-result-wrap">
              {/* 3 категории рекомендаций по закупу */}
              <div className="mmp-ai-tiers-head">
                <h4>💡 Рекомендации AI по закупу — выберите категорию:</h4>
                <span>Нажмите на вариант, чтобы пересчитать ведомость</span>
              </div>

              <div className="mmp-ai-tiers-grid" role="radiogroup" aria-label="Категория закупа">
                {(aiBOMResult.tiers || []).map((t) => {
                  const active = bomTier === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`mmp-ai-tier-card is-${t.key} ${active ? 'active' : ''}`}
                      onClick={() => setBomTier(t.key)}
                    >
                      <div className="mmp-ai-tier-top">
                        <span className="mmp-ai-tier-icon" aria-hidden="true">{t.icon}</span>
                        <span className="mmp-ai-tier-badge">{t.badge}</span>
                      </div>
                      <strong className="mmp-ai-tier-title">{t.title}</strong>
                      <span className="mmp-ai-tier-sub">{t.subtitle}</span>
                      <div className="mmp-ai-tier-price">{fmtPrice(t.total)}</div>
                      <p className="mmp-ai-tier-advice">{t.advice}</p>
                    </button>
                  );
                })}
              </div>

              <h4 style={{ margin: '0.5rem 0 0.85rem 0', color: '#10b981' }}>
                📦 Рекомендуемая ведомость материалов на {aiBOMResult.area} м² ({(aiBOMResult.tiers || []).find(t => t.key === bomTier)?.title || 'Среднее'}):
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
                {aiBOMResult.items.map((it, idx) => {
                  const rowCost = it.costs?.[bomTier] ?? it.cost;
                  const unitPrice = it.prices?.[bomTier];
                  const specText = it.specs?.[bomTier];
                  return (
                    <div key={idx} className="mmp-ai-bom-row">
                      <div>
                        <strong>{it.name}</strong>
                        <div className="mmp-ai-bom-qty">
                          Количество: {it.count} {it.unit}
                          {unitPrice ? ` · ~${fmtPrice(unitPrice)} / ${it.unit}` : ''}
                        </div>
                        {specText && <div className="mmp-ai-bom-spec">✓ {specText}</div>}
                      </div>
                      <strong className="mmp-ai-bom-cost">{fmtPrice(rowCost)}</strong>
                    </div>
                  );
                })}
              </div>

              {Array.isArray(aiBOMResult.insights) && (
                <ul className="mmp-ai-insights">
                  {aiBOMResult.insights.map((line, i) => <li key={i}>{line}</li>)}
                </ul>
              )}

              <div className="mmp-ai-footer">
                <div>
                  <span style={{ color: '#a39cc2' }}>Ориентировочный бюджет ({(aiBOMResult.tiers || []).find(t => t.key === bomTier)?.title}):</span>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#b9a4ff' }}>
                    {fmtPrice(aiBOMResult.totals?.[bomTier] ?? aiBOMResult.totalCost)}
                  </div>
                </div>

                <button 
                  className="mmp-btn-add-cart"
                  onClick={() => {
                    const tierLabel = (aiBOMResult.tiers || []).find((t) => t.key === bomTier)?.title || bomTier;
                    const newItems = aiBOMResult.items.map((it, idx) => {
                      const price = it.prices?.[bomTier] ?? Math.round((it.cost || 0) / Math.max(1, it.count));
                      return {
                        id: `${it.id || `bom-${idx}`}-${bomTier}`,
                        title: `${it.name} (${tierLabel})`,
                        supplier: `AI-Спецификация QazGost · ${tierLabel}`,
                        city: selectedCity === 'all' ? 'Вся РК' : selectedCity,
                        price,
                        unit: it.unit,
                        category: it.category || 'cement',
                        image: it.image || '/images/products/cement.jpg',
                        weightKg: it.weightKg || 20,
                        count: it.count,
                      };
                    });
                    setCart((prev) => {
                      const map = new Map(prev.map((c) => [c.id, { ...c }]));
                      for (const item of newItems) {
                        const cur = map.get(item.id);
                        if (cur) {
                          cur.count = Math.round((cur.count + item.count) * 100) / 100;
                        } else {
                          map.set(item.id, item);
                        }
                      }
                      return Array.from(map.values());
                    });
                    setSelectedCartIds((prev) => Array.from(new Set([...prev, ...newItems.map((x) => x.id)])));
                    showToast(`🛒 Спецификация (${tierLabel}) добавлена в корзину!`);
                    openCartPage();
                  }}
                  style={{ padding: '12px 22px' }}
                >
                  🛒 Добавить всю спецификацию в заказ
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* TAB 3: RFQ / WHOLESALE TENDER INQUIRY                        */}
      {/* ─────────────────────────────────────────────────────────── */}
      {activeTab === 'rfq' && (
        <div style={{ maxWidth: '680px', margin: '0 auto', background: 'rgba(21, 18, 42, 0.85)', padding: '2rem', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.1)', backdropFilter: 'blur(20px)' }}>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.35rem', color: '#fff' }}>
            📋 Запрос оптовой цены у всех заводов и поставщиков РК
          </h3>
          <p style={{ color: '#cbc5e3', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
            Укажите необходимый перечень стройматериалов. Система автоматически уведомит аккредитованные базы и заводы, и вы получите коммерческие предложения со скидкой до 20%.
          </p>

          <form onSubmit={handleRfqSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#a39cc2', marginBottom: '0.4rem' }}>Список или описание материалов:</label>
              <textarea 
                rows="4"
                placeholder="Например: Арматура А500С Ø12мм — 25 тонн, Бетон М350 — 120 м³, Кирпич керамический — 15 000 шт."
                value={rfqTitle}
                onChange={e => setRfqTitle(e.target.value)}
                style={{ width: '100%', background: 'rgba(10,14,28,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '10px', borderRadius: '8px' }}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', color: '#a39cc2', marginBottom: '0.4rem' }}>Город доставки:</label>
                <select 
                  value={rfqCity} 
                  onChange={e => setRfqCity(e.target.value)}
                  style={{ width: '100%', background: 'rgba(10,14,28,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '10px', borderRadius: '8px' }}
                >
                  <option value="Алматы">Алматы</option>
                  <option value="Астана">Астана</option>
                  <option value="Шымкент">Шымкент</option>
                  <option value="Караганда">Караганда</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', color: '#a39cc2', marginBottom: '0.4rem' }}>Контактный телефон:</label>
                <input 
                  type="text" 
                  placeholder="+7 (707) 000-00-00"
                  value={rfqPhone}
                  onChange={e => setRfqPhone(e.target.value)}
                  style={{ width: '100%', background: 'rgba(10,14,28,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '10px', borderRadius: '8px' }}
                  required
                />
              </div>
            </div>

            <button 
              type="submit"
              style={{ background: 'linear-gradient(90deg, #10b981, #059669)', border: 'none', color: '#fff', padding: '12px', borderRadius: '10px', fontWeight: 900, cursor: 'pointer', marginTop: '0.5rem' }}
            >
              📤 Разослать тендерный запрос поставщикам
            </button>
          </form>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* STANDALONE CART PAGE WITH SELECTABLE CHECKBOXES             */}
      {/* ─────────────────────────────────────────────────────────── */}
      {activeTab === 'cart' && (
        <div className="mmp-content mmp-cart-page">
          <div className="mmp-detail-topbar">
            <div className="mmp-detail-nav-left">
              <button type="button" className="mmp-detail-back-btn" onClick={closeCartPage}>
                ← Вернуться в каталог
              </button>
              <nav className="mmp-detail-crumbs" aria-label="Навигация">
                <span>Стройматериалы</span>
                <span>/</span>
                <strong>Корзина заказа</strong>
              </nav>
            </div>
            <div className="mmp-detail-topbar-actions">
              <MarketSelect
                ariaLabel="Валюта"
                value={currency}
                options={CURRENCY_SELECT_OPTIONS}
                align="right"
                onChange={setCurrency}
              />
              <span className="mmp-cart-count-pill">
                В корзине: {cart.length} · Выбрано: {selectedCartItems.length}
              </span>
            </div>
          </div>

          {cart.length === 0 ? (
            <div className="mmp-cart-empty-page">
              <img src="/vip-icons/docs.webp" alt="" className="mmp-cart-empty-icon" draggable="false" />
              <h2>Ваша корзина пока пуста</h2>
              <p>Добавьте нужные строительные материалы из каталога — вы сможете отметить галочками только те позиции, которые хотите заказать прямо сейчас.</p>
              <button type="button" className="mmp-btn-checkout" style={{ maxWidth: 280 }} onClick={closeCartPage}>
                🏪 Перейти в каталог →
              </button>
            </div>
          ) : (
            <div className="mmp-cart-page-grid">
              <div className="mmp-cart-items-col">
                <div className="mmp-cart-select-bar">
                  <label className="mmp-cart-checkbox-label">
                    <input
                      type="checkbox"
                      checked={allCartSelected}
                      onChange={toggleAllCartSelect}
                    />
                    <span className="mmp-cart-checkmark" aria-hidden="true">✓</span>
                    <span>
                      Выбрать все ({selectedCartItems.length} из {cart.length})
                    </span>
                  </label>

                  <div className="mmp-cart-bulk-actions">
                    {selectedCartItems.length > 0 && (
                      <button type="button" className="mmp-cart-del-sel" onClick={handleRemoveSelectedCart}>
                        🗑️ Удалить выбранные ({selectedCartItems.length})
                      </button>
                    )}
                    <button type="button" className="mmp-cart-clear-all" onClick={handleClearCart}>
                      Очистить корзину
                    </button>
                  </div>
                </div>

                <div className="mmp-cart-page-list">
                  {cart.map((item) => {
                    const isSelected = selectedCartIds.includes(item.id);
                    const unitPrice = cartUnitPrice(item);
                    const lineTotal = Math.round(unitPrice * item.count);
                    return (
                      <article key={item.id} className={`mmp-cart-page-card ${isSelected ? 'is-selected' : 'is-unselected'}`}>
                        <label className="mmp-cart-checkbox-label mmp-cart-item-check" title={isSelected ? 'Снять отметку с товара' : 'Выбрать товар для заказа'}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleCartSelect(item.id)}
                          />
                          <span className="mmp-cart-checkmark" aria-hidden="true">✓</span>
                        </label>

                        <button type="button" className="mmp-cart-page-thumb" onClick={() => openProductDetail(item)}>
                          {item.image ? <img src={item.image} alt={item.title} /> : <span>📦</span>}
                        </button>

                        <div className="mmp-cart-page-info">
                          <button type="button" className="mmp-cart-page-title" onClick={() => openProductDetail(item)}>
                            {item.title}
                          </button>
                          <div className="mmp-cart-page-meta">
                            <span>🏭 {item.supplier}</span>
                            {item.city && <span>📍 {item.city}</span>}
                            {item.code && <span className="mmp-spec-tag">Код: {item.code}</span>}
                          </div>
                          <div className="mmp-cart-page-unit">
                            {fmtPrice(unitPrice)} / {item.unit}
                            {unitPrice < item.price && <span className="mmp-cart-wholesale-tag">Оптовая цена</span>}
                            <span> · {((item.weightKg || 10) * item.count).toLocaleString('ru-RU')} кг</span>
                          </div>
                        </div>

                        <div className="mmp-cart-page-right">
                          <div className="mmp-qty-control">
                            <button type="button" className="mmp-qty-btn" aria-label="Уменьшить количество" onClick={() => handleCartQtyChange(item.id, -1)}>−</button>
                            <span className="mmp-cart-qty-num">{item.count}</span>
                            <button type="button" className="mmp-qty-btn" aria-label="Увеличить количество" onClick={() => handleCartQtyChange(item.id, 1)}>+</button>
                          </div>

                          <strong className="mmp-cart-page-sum">{fmtPrice(lineTotal)}</strong>

                          <button
                            type="button"
                            className="mmp-cart-item-del"
                            onClick={() => handleRemoveFromCart(item.id)}
                            title="Удалить из корзины"
                            aria-label={`Удалить ${item.title}`}
                          >
                            ✕
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>

              <aside className="mmp-cart-summary-col">
                <div className="mmp-cart-summary-card">
                  <h3>📦 Ваш заказ</h3>

                  <div className="mmp-cart-total-row">
                    <span>Выбрано позиций:</span>
                    <strong>{selectedCartItems.length} из {cart.length}</strong>
                  </div>

                  <div className="mmp-cart-total-row">
                    <span>Объём (ед.):</span>
                    <strong>{selectedCartItems.reduce((s, c) => s + c.count, 0).toLocaleString('ru-RU')} ед.</strong>
                  </div>

                  <div className="mmp-cart-total-row">
                    <span>Стоимость материалов:</span>
                    <strong>{fmtPrice(cartSubtotal)}</strong>
                  </div>

                  <div className="mmp-cart-total-row">
                    <span>Общая масса груза:</span>
                    <strong>{cartWeightKg >= 1000 ? `${(cartWeightKg / 1000).toFixed(2)} т` : `${cartWeightKg.toLocaleString('ru-RU')} кг`}</strong>
                  </div>

                  <div className="mmp-cart-total-row">
                    <span>Транспорт:</span>
                    <strong>{selectedCartItems.length > 0 ? `${recommendedVehicle.icon} ${recommendedVehicle.name}` : '—'}</strong>
                  </div>

                  <div className="mmp-cart-total-row">
                    <span>Доставка транспортом:</span>
                    <strong>{selectedCartItems.length > 0 ? fmtPrice(recommendedVehicle.cost) : fmtPrice(0)}</strong>
                  </div>

                  <div className="mmp-cart-total-row main">
                    <span>Итого к оплате:</span>
                    <strong>{fmtPrice(cartTotalWithDelivery)}</strong>
                  </div>

                  <p className="mmp-cart-summary-note">
                    {selectedCartItems.length === 0
                      ? 'Отметьте галочками товары слева, чтобы оформить заказ на нужные позиции.'
                      : 'Остальные (неотмеченные) товары останутся лежать в корзине для следующего заказа.'}
                  </p>

                  <button
                    type="button"
                    className="mmp-btn-checkout"
                    disabled={selectedCartItems.length === 0}
                    onClick={() => setIsCheckoutModal(true)}
                  >
                    ⚡ Оформить выбранные ({selectedCartItems.length})
                  </button>

                  <button type="button" className="mmp-sidebar-reset-btn" onClick={closeCartPage}>
                    ← Добавить ещё товары
                  </button>
                </div>
              </aside>
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* CHECKOUT MODAL                                              */}
      {/* ─────────────────────────────────────────────────────────── */}
      {isCheckoutModal && createPortal(
        <div className="mmp-modal-backdrop" style={{ alignItems: 'center', justifyContent: 'center', zIndex: 100001 }} onClick={() => setIsCheckoutModal(false)}>
          <div style={{ background: '#15122a', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '20px', width: '100%', maxWidth: '520px', padding: '2rem', boxShadow: '0 20px 50px rgba(0,0,0,0.8)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.3rem', color: '#fff' }}>📦 Оформление заказа стройматериалов</h3>
              <button onClick={() => setIsCheckoutModal(false)} style={{ background: 'transparent', border: 'none', color: '#a39cc2', fontSize: '1.4rem', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleCheckoutSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '0.3rem' }}>Имя получателя / Название компании:</label>
                <input 
                  type="text" 
                  placeholder="Иван Иванов / ТОО «СтройГрупп»" 
                  value={checkoutName}
                  onChange={e => setCheckoutName(e.target.value)}
                  style={{ width: '100%', background: 'rgba(10,14,28,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '10px', borderRadius: '8px' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '0.3rem' }}>Телефон:</label>
                <input 
                  type="text" 
                  placeholder="+7 (707) 123-45-67" 
                  value={checkoutPhone}
                  onChange={e => setCheckoutPhone(e.target.value)}
                  style={{ width: '100%', background: 'rgba(10,14,28,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '10px', borderRadius: '8px' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '0.3rem' }}>Адрес доставки объекта:</label>
                <input 
                  type="text" 
                  placeholder="г. Алматы, мкр. Самал-2, д. 45" 
                  value={checkoutAddress}
                  onChange={e => setCheckoutAddress(e.target.value)}
                  style={{ width: '100%', background: 'rgba(10,14,28,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '10px', borderRadius: '8px' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '0.3rem' }}>Способ оплаты:</label>
                <MarketSelect
                  variant="field"
                  ariaLabel="Способ оплаты"
                  value={paymentMethod}
                  options={[
                    { value: 'kaspi', label: 'Kaspi или перевод поставщику после подтверждения' },
                    { value: 'invoice', label: 'Безналичный расчёт по счёту с НДС (для юрлиц)' },
                  ]}
                  onChange={setPaymentMethod}
                />
              </div>

              <div style={{ background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(167, 139, 250, 0.08))', border: '1px solid rgba(16, 185, 129, 0.35)', padding: '12px 16px', borderRadius: '12px', marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '0.9rem', color: '#cbc5e3' }}>Итого к оплате с доставкой:</span>
                  <strong style={{ fontSize: '1.25rem', color: '#10b981' }}>{fmtPrice(cartTotalWithDelivery)}</strong>
                </div>
                <p style={{ margin: 0, paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: '0.8rem', color: '#cbc5e3', lineHeight: 1.45 }}>
                  {PAYMENTS_NOTE}
                </p>
              </div>

              <button 
                type="submit" 
                style={{ width: '100%', background: 'linear-gradient(90deg, #10b981, #059669)', border: 'none', color: '#fff', padding: '14px', borderRadius: '10px', fontWeight: 900, fontSize: '1rem', cursor: 'pointer', marginTop: '0.5rem' }}
              >
                ✓ Подтвердить и отправить заявку
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
