import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { PAYMENTS_NOTE, noPrepaymentLabel } from '../services/walletEngine';
import { createPlatformOrder } from '../services/orderSyncService';
import { localDateKey, authHeaders, jsonAuthHeaders, getAuthToken, responseError, getStoredCurrentUser } from '../services/platformUtils';
import './EquipmentMarketplace.css';
import './marketplace-refresh.css';
import MarketBackdrop from './MarketBackdrop';
import MarketSelect from './MarketSelect';
import { FleetPanel, BookingsPanel, equipmentPlaceholder } from './EquipmentAccountPanels';
import { CURRENCY_SELECT_OPTIONS, useMarketplaceCurrency } from '../utils/currency';
import { stripCityPrefix, withCityUrl } from '../utils/cityUrl';
import './marketplace-lux.css';

// ── Спецтехника с сервера: GET /api/v1/equipment?category=&city=&q= ──
const EQ_CATEGORY_API = { earth: 'землерой', lift: 'грузоподъ', loader: 'погруз', road: 'дорож', concrete: 'бетон', transport: 'самосвал', drill: 'буров', power: 'энерг' };
const EQ_CITIES = ['Алматы', 'Астана', 'Шымкент', 'Караганда', 'Актобе', 'Атырау', 'Актау', 'Павлодар', 'Усть-Каменогорск', 'Семей', 'Костанай', 'Тараз', 'Кызылорда', 'Уральск', 'Петропавловск', 'Туркестан', 'Талдыкорган', 'Кокшетау'];
const EQ_CATEGORY_OPTIONS = [
  'Землеройная техника', 'Грузоподъемная техника', 'Погрузчики', 'Дорожная техника',
  'Бетонное оборудование', 'Самосвалы и тягачи', 'Буровое оборудование', 'Энергетика и генераторы',
];
const EQ_PLACEHOLDER_IMG = '/assets/machinery/hitachi_excavator.jpg';
const BOOKING_MAX_SHIFTS = 90;
function eqCategoryKey(name) {
  const c = String(name || '').toLowerCase();
  if (c.includes('грузо') || c.includes('кран')) return 'lift';
  if (c.includes('погруз')) return 'loader';
  if (c.includes('бетон')) return 'concrete';
  if (c.includes('самосвал') || c.includes('транспорт') || c.includes('тягач')) return 'transport';
  if (c.includes('бур')) return 'drill';
  if (c.includes('дорож')) return 'road';
  if (c.includes('энерг') || c.includes('генератор')) return 'power';
  return 'earth';
}
const EQ_CATEGORY_LABEL = { earth: 'Землеройная', lift: 'Подъёмная', loader: 'Погрузчик', road: 'Дорожная', concrete: 'Бетон и раствор', transport: 'Транспорт', drill: 'Буровая', power: 'Энергетика' };
function mapServerEquipment(e) {
  const price = Math.round(Number(e.pricePerDay) || 0);
  const city = e.city || '';
  const available = !e.status || /доступ|свобод/i.test(e.status);
  const bookable = !/ремонт|снят/i.test(e.status || '');
  const placeholder = equipmentPlaceholder(e.category);
  const tags = [];
  if (Number(e.pricePerHour) > 0) tags.push({ type: 'hourly', label: `${Math.round(e.pricePerHour).toLocaleString('ru-RU')} ₸ / час`, icon: '⏱️' });
  if (e.capacity) tags.push({ type: 'capacity', label: e.capacity, icon: '⚖️' });
  if (e.plateNumber) tags.push({ type: 'plate', label: e.plateNumber, icon: '🔖' });
  if (e.withOperator !== false) tags.push({ type: 'operator', label: 'С оператором', icon: '👷' });
  if (city) tags.push({ type: 'location', label: city });
  return {
    id: e.id,
    category: e.category ? eqCategoryKey(e.category) : 'other',
    categoryName: e.category || 'Без категории',
    image: e.image || placeholder,
    backupImage: placeholder,
    title: e.name,
    rawPrice: price,
    price: price ? price.toLocaleString('ru-RU') : '',
    unit: 'смена',
    tariffType: 'shift',
    city: city.toLowerCase(),
    cityName: city,
    status: e.status || '',
    availableToday: available,
    bookable,
    hasOperator: e.withOperator !== false,
    hasDelivery: e.delivery !== false,
    description: e.description || '',
    ownerName: e.ownerName || '',
    ownerPhone: e.ownerPhone || '',
    plateNumber: e.plateNumber || '',
    rating: Number(e.rating) > 0 ? Number(e.rating) : null,
    reviewsCount: Number(e.reviewsCount) || 0,
    distanceKm: typeof e.distanceKm === 'number' && e.distanceKm > 0 ? e.distanceKm : null,
    isServer: true,
    tags,
  };
}

export default function EquipmentMarketplace({ onBack, hideHeader = false }) {
  const { currency, setCurrency, fmt: fmtPrice } = useMarketplaceCurrency();
  const [activeTab, setActiveTab] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('item') ? 'detail' : 'marketplace';
    } catch { return 'marketplace'; }
  });
  const [selectedItem, setSelectedItem] = useState(null);
  const [itemLoading, setItemLoading] = useState(false);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewsTick, setReviewsTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [tariff, setTariff] = useState('all'); // 'all' | 'hourly' | 'shift' | 'trip'
  const [location, setLocation] = useState('all');
  const [radius, setRadius] = useState(100);
  const [freeToday, setFreeToday] = useState(false);
  const [withOperator, setWithOperator] = useState(false);
  const [delivery, setDelivery] = useState('all'); // 'all' | 'yes' | 'no'
  const [priceMax, setPriceMax] = useState(100000);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  
  // Interactive Modal state
  const [bookingItem, setBookingItem] = useState(null);
  const [bookingDays, setBookingDays] = useState(1);
  const [bookingError, setBookingError] = useState(null);
  const [bookingSending, setBookingSending] = useState(false);
  const [bookingDate, setBookingDate] = useState(() => localDateKey());
  const [bookingPaymentMethod, setBookingPaymentMethod] = useState('kaspi'); // 'kaspi' | 'invoice' — онлайн-оплата не подключена
  // Контакты арендатора — из профиля; раньше подставлялись вымышленные «+7 (707) 888-99-00» и адрес
  const [bookingClientName, setBookingClientName] = useState(() => getStoredCurrentUser()?.name || '');
  const [bookingClientPhone, setBookingClientPhone] = useState(() => getStoredCurrentUser()?.phone || '');
  const [bookingAddress, setBookingAddress] = useState('');
  const [sortBy, setSortBy] = useState('popular'); // 'popular' | 'price_asc' | 'price_desc' | 'rating_desc'
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [eqApi, setEqApi] = useState({ status: 'loading', items: [], error: null });
  const [eqReload, setEqReload] = useState(0);
  // Размещение техники (POST /api/v1/equipment, нужен серверный JWT)
  const [showPlaceModal, setShowPlaceModal] = useState(false);
  const [placeForm, setPlaceForm] = useState({ name: '', category: EQ_CATEGORY_OPTIONS[0], pricePerDay: '', pricePerHour: '', city: 'Алматы', plateNumber: '', capacity: '', ownerPhone: '', description: '', withOperator: true, delivery: true });
  const [placeError, setPlaceError] = useState(null);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);
  
  const [toastMessage, setToastMessage] = useState(null);
  const [showAllCats, setShowAllCats] = useState(true);

  const equipmentCategories = useMemo(() => ([
    { id: 'all', name: 'Вся техника', sub: 'Экскаваторы, краны, катки', img: '/equipment-icons/all.webp' },
    { id: 'earth', name: 'Землеройная', sub: 'Экскаваторы, бульдозеры', img: '/equipment-icons/earth.webp' },
    { id: 'lift', name: 'Краны и подъём', sub: 'Автокраны, вышки, КМУ', img: '/equipment-icons/lift.webp' },
    { id: 'loader', name: 'Погрузчики', sub: 'Фронтальные, мини, телескопы', img: '/equipment-icons/loader.webp' },
    { id: 'road', name: 'Дорожная', sub: 'Катки, грейдеры, фрезы', img: '/equipment-icons/road.webp' },
    { id: 'concrete', name: 'Бетон и раствор', sub: 'Бетононасосы, миксеры', img: '/equipment-icons/concrete.webp' },
    { id: 'transport', name: 'Самосвалы', sub: 'Самосвалы, тягачи, тралы', img: '/equipment-icons/transport.webp' },
    { id: 'drill', name: 'Буровая', sub: 'Ямобуры, сваебойные', img: '/equipment-icons/drill.webp' },
    { id: 'power', name: 'Энергетика', sub: 'ДГУ, генераторы, компрессоры', img: '/equipment-icons/power.webp' },
  ]), []);

  const categorySelectOptions = useMemo(() => (
    equipmentCategories.map((c) => ({
      value: c.id,
      label: c.name,
      img: c.img,
    }))
  ), [equipmentCategories]);

  const sortOptions = useMemo(() => ([
    { value: 'popular', label: 'Сначала новые', icon: '⚡' },
    { value: 'price_asc', label: 'Сначала дешевле', icon: '📉' },
    { value: 'price_desc', label: 'Сначала дороже', icon: '📈' },
    { value: 'rating_desc', label: 'По рейтингу', icon: '★' },
  ]), []);

  const itemUrl = useCallback((it) => {
    if (!it) return withCityUrl('/equipment');
    const params = new URLSearchParams();
    params.set('item', String(it.id));
    if (it.title) params.set('q', String(it.title));
    return withCityUrl(`/equipment?${params.toString()}`);
  }, []);

  const openEquipmentDetail = useCallback((it) => {
    if (!it) return;
    try { localStorage.setItem(`em_item_${it.id}`, JSON.stringify(it)); } catch { /* ignore */ }
    setSelectedItem(it);
    setActiveTab('detail');
    try {
      const nextUrl = itemUrl(it);
      if (stripCityPrefix(window.location.pathname) === '/equipment') {
        window.history.replaceState({}, '', nextUrl);
      }
    } catch { /* ignore */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [itemUrl]);

  const closeEquipmentDetail = useCallback(() => {
    setSelectedItem(null);
    setActiveTab('marketplace');
    try {
      if (stripCityPrefix(window.location.pathname) === '/equipment') {
        window.history.replaceState({}, '', withCityUrl('/equipment'));
      }
    } catch { /* ignore */ }
  }, []);

  const fullEquipmentList = [
    // Землеройная (earth)
    {
      id: 1,
      category: 'earth',
      image: '/assets/machinery/hitachi_excavator.jpg',
      backupImage: 'https://images.unsplash.com/photo-1579829366248-204fe8413f31?auto=format&fit=crop&w=800&q=80',
      distanceKm: 1.6,
      title: 'Гусеничный экскаватор Hitachi ZX240, 24 т, 1 м³, 6.7 м',
      rawPrice: 25000,
      price: '25 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Платная доставка', icon: '🚚' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 2,
      category: 'earth',
      image: '/assets/machinery/jcb_wheeled_excavator.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80',
      distanceKm: 2.0,
      title: 'Колёсный экскаватор JCB JS160W, 17 т, 0.9 м³',
      rawPrice: 22000,
      price: '22 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Платная доставка', icon: '🚚' },
        { type: 'location', label: 'Астана' }
      ]
    },
    {
      id: 3,
      category: 'earth',
      image: '/assets/machinery/kubota_mini_excavator.jpg',
      backupImage: EQ_PLACEHOLDER_IMG /* прежнее запасное фото удалено с Unsplash */,
      distanceKm: 2.4,
      title: 'Мини-экскаватор Kubota U-35, 3.5 т, ковш 0.15 м³',
      rawPrice: 12000,
      price: '12 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'shymkent',
      hasOperator: false,
      hasDelivery: false,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'delivery', label: 'Самовывоз', icon: '📦' },
        { type: 'location', label: 'Шымкент' }
      ]
    },
    {
      id: 4,
      category: 'earth',
      image: '/assets/machinery/cat_bulldozer.jpg',
      backupImage: EQ_PLACEHOLDER_IMG /* прежнее запасное фото удалено с Unsplash */,
      distanceKm: 2.8,
      title: 'Тяжелый бульдозер CAT D6R, 20 т, отвал 3.8 м',
      rawPrice: 32000,
      price: '32 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'karaganda',
      hasOperator: true,
      hasDelivery: true,
      availableToday: false,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Платная доставка', icon: '🚚' },
        { type: 'location', label: 'Караганда' }
      ]
    },

    // Подъёмная (lift)
    {
      id: 5,
      category: 'lift',
      image: '/assets/machinery/xcmg_mobile_crane.jpg',
      backupImage: 'https://images.unsplash.com/photo-1584467735815-f778f274e296?auto=format&fit=crop&w=800&q=80',
      distanceKm: 3.2,
      title: 'Автокран XCMG QY25K5, 25 т, стрела 39.5 м + гусек',
      rawPrice: 28000,
      price: '28 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Бесплатная доставка', icon: '🚚' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 6,
      category: 'lift',
      image: '/assets/machinery/hyundai_cherry_picker.jpg',
      backupImage: 'https://images.unsplash.com/photo-1590486803833-1c5dc8ddd4c8?auto=format&fit=crop&w=800&q=80',
      distanceKm: 3.6,
      title: 'Автовышка телескопическая Hyundai HD78, 28 м, 300 кг',
      rawPrice: 18000,
      price: '18 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'location', label: 'Астана' }
      ]
    },
    {
      id: 7,
      category: 'lift',
      image: '/assets/machinery/liebherr_tower_crane.jpg',
      backupImage: 'https://images.unsplash.com/photo-1541971875076-8f970d573be6?auto=format&fit=crop&w=800&q=80',
      distanceKm: 4.0,
      title: 'Башенный кран Liebherr 130 EC-B, 8 т, стрела 60 м',
      rawPrice: 55000,
      price: '55 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: false,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С крановщиком', icon: '👷' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 8,
      category: 'lift',
      image: '/assets/machinery/kamaz_manipulator.jpg',
      backupImage: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=800&q=80',
      distanceKm: 4.4,
      title: 'Кран-манипулятор КАМАЗ 65117 (КМУ 7 т, борт 12 т)',
      rawPrice: 20000,
      price: '20 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'shymkent',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С водитель-оператором', icon: '👷' },
        { type: 'location', label: 'Шымкент' }
      ]
    },

    // Погрузчики (loader)
    {
      id: 9,
      category: 'loader',
      image: '/assets/machinery/xcmg_wheel_loader.jpg',
      backupImage: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=800&q=80',
      distanceKm: 4.8,
      title: 'Фронтальный погрузчик XCMG ZL50G, 5 т, 3.2 м³',
      rawPrice: 16000,
      price: '16 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Доставка', icon: '🚚' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 10,
      category: 'loader',
      image: '/assets/machinery/jcb_backhoe_loader.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=800&q=80',
      distanceKm: 5.2,
      title: 'Экскаватор-погрузчик JCB 3CX Super, равноколёсный',
      rawPrice: 18000,
      price: '18 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'location', label: 'Астана' }
      ]
    },
    {
      id: 11,
      category: 'loader',
      image: '/assets/machinery/bobcat_skid_steer.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
      distanceKm: 5.6,
      title: 'Мини-погрузчик Bobcat S530 + гидромолот / щётка',
      rawPrice: 14000,
      price: '14 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: false,
      hasDelivery: false,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'delivery', label: 'Самовывоз', icon: '📦' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 12,
      category: 'loader',
      image: '/assets/machinery/manitou_telehandler.jpg',
      backupImage: EQ_PLACEHOLDER_IMG /* прежнее запасное фото удалено с Unsplash */,
      distanceKm: 1.2,
      title: 'Телескопический погрузчик Manitou MT 1840 (18 м, 4 т)',
      rawPrice: 24000,
      price: '24 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'karaganda',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'location', label: 'Караганда' }
      ]
    },

    // Дорожная (road)
    {
      id: 13,
      category: 'road',
      image: '/assets/machinery/road_roller_bomag.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092162384-8987c1d64718?auto=format&fit=crop&w=800&q=80',
      distanceKm: 1.6,
      title: 'Каток дорожный XCMG XS143J, 14 т, 2.1 м',
      rawPrice: 18000,
      price: '18 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'karaganda',
      hasOperator: true,
      hasDelivery: true,
      availableToday: false,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Платная доставка', icon: '🚚' },
        { type: 'location', label: 'Караганда' }
      ]
    },
    {
      id: 14,
      category: 'road',
      image: '/assets/machinery/motor_grader_xcmg.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?auto=format&fit=crop&w=800&q=80',
      distanceKm: 2.0,
      title: 'Грейдер XCMG GR215, 4.3 м, рыхлитель',
      rawPrice: 22000,
      price: '22 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'delivery', label: 'Платная доставка', icon: '🚚' },
        { type: 'location', label: 'Астана' }
      ]
    },
    {
      id: 15,
      category: 'road',
      image: '/assets/machinery/asphalt_paver_vogele.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092795360-fd1ca04f0952?auto=format&fit=crop&w=800&q=80',
      distanceKm: 2.4,
      title: 'Асфальтоукладчик Vogele Super 1800-3 (ширина 9 м)',
      rawPrice: 48000,
      price: '48 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С бригадой', icon: '👷' },
        { type: 'location', label: 'Алматы' }
      ]
    },

    // Бетон/раствор (concrete)
    {
      id: 16,
      category: 'concrete',
      image: '/assets/machinery/concrete_pump.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092918056-0c4c3acd3789?auto=format&fit=crop&w=800&q=80',
      distanceKm: 2.8,
      title: 'Автобетононасос Putzmeister 38m, подача 160 м³/ч',
      rawPrice: 40000,
      price: '40 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С оператором', icon: '👷' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 17,
      category: 'concrete',
      image: '/assets/machinery/kamaz_concrete_mixer.jpg',
      backupImage: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=800&q=80',
      distanceKm: 3.2,
      title: 'Автобетоносмеситель КАМАЗ 6520 (миксер 10 м³)',
      rawPrice: 15000,
      price: '15 000',
      unit: 'рейс',
      tariffType: 'trip',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: 'Рейс', icon: '🚚' },
        { type: 'location', label: 'Астана' }
      ]
    },

    // Транспорт (transport)
    {
      id: 18,
      category: 'transport',
      image: '/assets/machinery/shacman_dump_truck.jpg',
      backupImage: 'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=800&q=80',
      distanceKm: 3.6,
      title: 'Самосвал Shacman F3000, 25 т, объём 20 м³',
      rawPrice: 18000,
      price: '18 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С водителем', icon: '👷' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 19,
      category: 'transport',
      image: '/assets/machinery/heavy_lowbed_trailer.jpg',
      backupImage: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=800&q=80',
      distanceKm: 4.0,
      title: 'Трал низкорамный FAYMONVILLE (60 т, аппарели)',
      rawPrice: 42000,
      price: '42 000',
      unit: 'рейс',
      tariffType: 'trip',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: 'Рейс', icon: '🚚' },
        { type: 'operator', label: 'С водителем', icon: '👷' },
        { type: 'location', label: 'Астана' }
      ]
    },

    // Буровая (drill)
    {
      id: 20,
      category: 'drill',
      image: '/assets/machinery/auger_drilling_truck.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092921461-eab62e97a780?auto=format&fit=crop&w=800&q=80',
      distanceKm: 4.4,
      title: 'Ямобур / АБКМ на базе КАМАЗ 43114 (бурение до 12 м)',
      rawPrice: 28000,
      price: '28 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: true,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С бурильщиком', icon: '👷' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 21,
      category: 'drill',
      image: '/assets/machinery/bauer_piling_rig.jpg',
      backupImage: EQ_PLACEHOLDER_IMG /* прежнее запасное фото удалено с Unsplash */,
      distanceKm: 4.8,
      title: 'Буровая сваебойная установка Bauer BG 28 (сваи до 40 м)',
      rawPrice: 95000,
      price: '95 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'astana',
      hasOperator: true,
      hasDelivery: true,
      availableToday: false,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'operator', label: 'С экипажем', icon: '👷' },
        { type: 'location', label: 'Астана' }
      ]
    },

    // Энергетика (power)
    {
      id: 22,
      category: 'power',
      image: '/assets/machinery/diesel_generator_sdmo.jpg',
      backupImage: 'https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&w=800&q=80',
      distanceKm: 5.2,
      title: 'Генератор дизельный SDMO 100 кВт, шумозащитный',
      rawPrice: 12000,
      price: '12 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'almaty',
      hasOperator: false,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'delivery', label: 'Платная доставка', icon: '🚚' },
        { type: 'location', label: 'Алматы' }
      ]
    },
    {
      id: 23,
      category: 'power',
      image: '/assets/machinery/air_compressor_atlas.jpg',
      backupImage: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
      distanceKm: 5.6,
      title: 'Компрессор дизельный Atlas Copco XAS 97 (5.3 м³/мин)',
      rawPrice: 14000,
      price: '14 000',
      unit: 'час',
      tariffType: 'hourly',
      city: 'astana',
      hasOperator: false,
      hasDelivery: true,
      availableToday: true,
      tags: [
        { type: 'hourly', label: '1 час', icon: '🔄' },
        { type: 'delivery', label: 'Доставка', icon: '🚚' },
        { type: 'location', label: 'Астана' }
      ]
    }
  ];

  // Load custom registered equipment from executor registrations
  const [customList, setCustomList] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('qazgost_custom_equipment') || '[]') || [];
    } catch(e) {
      return [];
    }
  });

  useEffect(() => {
    try {
      const items = JSON.parse(localStorage.getItem('qazgost_custom_equipment') || '[]');
      setCustomList(items);
    } catch (e) {}
  }, [activeTab]);

  // Загрузка каталога спецтехники с сервера (фильтры категории/города/поиска — на сервере)
  useEffect(() => {
    let cancelled = false;
    setEqApi(s => ({ ...s, status: 'loading', error: null }));
    const params = new URLSearchParams();
    if (EQ_CATEGORY_API[category]) params.set('category', EQ_CATEGORY_API[category]);
    if (location !== 'all') params.set('city', location);
    if (debouncedQuery) params.set('q', debouncedQuery);
    fetch(`/api/v1/equipment${params.toString() ? `?${params}` : ''}`, { headers: authHeaders() })
      .then(async (res) => {
        if (!res.ok) throw new Error(await responseError(res));
        const data = await res.json();
        const list = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : null);
        if (!list) throw new Error('Некорректный ответ сервера');
        if (!cancelled) setEqApi({ status: 'ready', items: list.filter(e => e && e.id && e.name).map(mapServerEquipment), error: null });
      })
      .catch((e) => { if (!cancelled) setEqApi({ status: 'error', items: [], error: e.message || 'Сеть недоступна' }); });
    return () => { cancelled = true; };
  }, [category, location, debouncedQuery, eqReload]);

  const eqApiMode = eqApi.status !== 'error';

  const combinedEquipment = useMemo(() => {
    // Сервер доступен → только реальные объявления; демо-список — лишь при недоступности API
    if (eqApiMode) return eqApi.items;
    const formattedCustom = customList.map(c => {
      let catKey = 'earth';
      const cCat = (c.category || '').toLowerCase();
      if (cCat.includes('грузо') || cCat.includes('кран')) catKey = 'lift';
      else if (cCat.includes('погруз')) catKey = 'loader';
      else if (cCat.includes('бетон')) catKey = 'concrete';
      else if (cCat.includes('самосвал') || cCat.includes('транспорт')) catKey = 'transport';
      else if (cCat.includes('бур')) catKey = 'drill';
      else if (cCat.includes('дорож')) catKey = 'road';

      return {
        id: c.id,
        category: catKey,
        image: c.image || '/assets/machinery/hitachi_excavator.jpg',
        backupImage: 'https://images.unsplash.com/photo-1579829366248-204fe8413f31?auto=format&fit=crop&w=800&q=80',
        distanceKm: null,
        isDemo: true,
        title: `${c.name} (${c.ownerName || 'Частный владелец'})`,
        rawPrice: c.pricePerDay || 95000,
        price: (c.pricePerDay || 95000).toLocaleString('ru-RU'),
        unit: 'смена',
        tariffType: 'shift',
        city: (c.city || 'almaty').toLowerCase(),
        hasOperator: true,
        hasDelivery: true,
        availableToday: true,
        isRegisteredExecutor: true,
        ownerPhone: c.ownerPhone,
        plateNumber: c.plateNumber,
        tags: [
          { type: 'shift', label: '1 смена', icon: '⏱️' },
          { type: 'operator', label: 'С водителем', icon: '👷' },
          { type: 'location', label: c.city || 'Алматы' }
        ]
      };
    });

    return [...formattedCustom, ...fullEquipmentList.map(e => ({ ...e, isDemo: true, distanceKm: null }))];
  }, [customList, eqApiMode, eqApi.items]);

  // Если открыли карточку спецтехники по URL /equipment?item=... (в т.ч. в новой вкладке)
  useEffect(() => {
    let params;
    try { params = new URLSearchParams(window.location.search); } catch { return; }
    const itemId = params.get('item');
    if (!itemId) return;
    // 1. Кэш из localStorage
    try {
      const cached = localStorage.getItem(`em_item_${itemId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.id) {
          setSelectedItem(parsed);
          setActiveTab('detail');
          return;
        }
      }
    } catch { /* ignore */ }
    // 2. Поиск среди уже загруженных (API или демо)
    const hit = combinedEquipment.find((x) => String(x.id) === String(itemId));
    if (hit) {
      setSelectedItem(hit);
      setActiveTab('detail');
      return;
    }
    if (eqApi.status === 'loading') {
      setItemLoading(true);
      setActiveTab('detail');
      return;
    }
    setItemLoading(false);
    setActiveTab('marketplace');
  }, [combinedEquipment, eqApi.status]);

  // Real-time Dynamic Filtering Engine
  const filteredEquipment = useMemo(() => {
    return combinedEquipment.filter(item => {
      // 1. Search Query Filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(query);
        const matchesCategory = item.category.toLowerCase().includes(query);
        if (!matchesTitle && !matchesCategory) return false;
      }

      // 2. Category Filter
      if (category !== 'all' && item.category !== category) {
        return false;
      }

      // 3. Tariff Filter
      if (tariff !== 'all' && item.tariffType !== tariff) {
        return false;
      }

      // 4. Location Filter
      if (location !== 'all' && (item.cityName || item.city || '').toLowerCase() !== location.toLowerCase()) {
        return false;
      }

      // 5. Available Today Checkbox
      if (freeToday && !item.availableToday) {
        return false;
      }

      // 6. With Operator Checkbox
      if (withOperator && !item.hasOperator) {
        return false;
      }

      // 7. Delivery Radio Option
      if (delivery === 'yes' && !item.hasDelivery) return false;
      if (delivery === 'no' && item.hasDelivery) return false;

      // 8. Price Slider Filter (100 000 = «без лимита»; позиции «цена по запросу» не скрываем)
      if (priceMax < 100000 && item.rawPrice > priceMax) {
        return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'price_asc') return (a.rawPrice || Infinity) - (b.rawPrice || Infinity);
      if (sortBy === 'price_desc') return (b.rawPrice || 0) - (a.rawPrice || 0);
      if (sortBy === 'rating_desc') return (b.rating || 0) - (a.rating || 0) || (b.reviewsCount || 0) - (a.reviewsCount || 0);
      return 0;
    });
  }, [combinedEquipment, searchQuery, category, tariff, location, freeToday, withOperator, delivery, priceMax, sortBy]);

  const handlePlaceSubmit = async (e) => {
    e.preventDefault();
    setPlaceError(null);
    const name = placeForm.name.trim();
    const pricePerDay = Number(String(placeForm.pricePerDay).replace(/\s/g, ''));
    const pricePerHour = Number(String(placeForm.pricePerHour || 0).replace(/\s/g, ''));
    if (!name) { setPlaceError('Укажите марку и модель техники'); return; }
    if (!Number.isFinite(pricePerDay) || pricePerDay <= 0) { setPlaceError('Укажите цену за смену больше 0'); return; }
    if (!Number.isFinite(pricePerHour) || pricePerHour < 0) { setPlaceError('Цена за час не может быть отрицательной'); return; }
    if (!getAuthToken()) {
      setPlaceError('Размещение доступно только с серверной учётной записью: войдите под серверной учёткой и повторите. Объявление не сохранено.');
      return;
    }
    setPlacing(true);
    try {
      const res = await fetch('/api/v1/equipment', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({
          name,
          category: placeForm.category,
          pricePerDay: Math.round(pricePerDay),
          pricePerHour: Math.round(pricePerHour) || undefined,
          city: placeForm.city.trim(),
          plateNumber: placeForm.plateNumber.trim() || undefined,
          capacity: placeForm.capacity.trim() || undefined,
          ownerPhone: placeForm.ownerPhone.trim() || undefined,
          description: placeForm.description.trim() || undefined,
          withOperator: placeForm.withOperator,
          delivery: placeForm.delivery,
          status: 'Доступен',
        }),
      });
      if (!res.ok) {
        const msg = await responseError(res);
        setPlaceError(res.status === 401 ? 'Сессия недействительна: войдите под серверной учёткой и повторите.' : `Сервер не принял объявление: ${msg}`);
        return;
      }
      setShowPlaceModal(false);
      setPlaceForm(f => ({ ...f, name: '', pricePerDay: '', pricePerHour: '', plateNumber: '', capacity: '', description: '' }));
      setEqReload(k => k + 1);
      setActiveTab(t => (t === 'fleet' ? 'fleet' : 'marketplace'));
      showToast('✅ Объявление опубликовано в маркетплейсе');
    } catch (err) {
      setPlaceError(`Сервер недоступен: ${err.message}`);
    } finally {
      setPlacing(false);
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  return (
    <div className="equipment-marketplace-container mk-page">
      <MarketBackdrop variant="equipment" />
      {/* Toast */}
      {toastMessage && (
        <div className="em-toast">
          {toastMessage}
        </div>
      )}

      {activeTab !== 'detail' && (
        <>
          {/* Top Control Bar: Back + Search + Quick Filters in ONE row */}
          <div className="em-top-toolbar">
            {!hideHeader && onBack && (
              <button className="em-back-btn" onClick={onBack} title="Назад к дашборду">
                <span>←</span>
                <span>Назад</span>
              </button>
            )}
            <div className="em-search-bar">
              <span className="search-icon">🔍</span>
              <input
                type="text"
                aria-label="Поиск спецтехники"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab !== 'marketplace') setActiveTab('marketplace');
                }}
                placeholder="Искать по спецтехнике, модели или характеристикам (Hitachi, 25т)..."
              />
              {searchQuery && (
                <button type="button" className="em-search-clear" onClick={() => setSearchQuery('')}>✕</button>
              )}
              <span className="search-results-count" aria-live="polite">
                {eqApi.status === 'loading' ? 'Поиск…' : filteredEquipment.length.toLocaleString('ru-RU')}
              </span>
            </div>

            <div className="wb-quick-filter-strip em-inline-filters">
              <button
                className={`wb-filter-chip ${isFilterOpen ? 'active' : ''}`}
                onClick={() => {
                  if (activeTab !== 'marketplace') setActiveTab('marketplace');
                  setIsFilterOpen(!isFilterOpen);
                }}
              >
                <span>🎛️ Фильтры</span>
                {(category !== 'all' || tariff !== 'all' || location !== 'all' || freeToday || withOperator) && (
                  <span className="wb-active-dot" style={{ color: '#b9a4ff' }}>●</span>
                )}
              </button>

              <MarketSelect
                ariaLabel="Город"
                icon="📍"
                value={location}
                options={[
                  { value: 'all', label: 'Все города' },
                  ...EQ_CITIES.map((c) => ({ value: c, label: c })),
                ]}
                searchable
                searchPlaceholder="Найти город…"
                onChange={(val) => { setLocation(val); if (activeTab !== 'marketplace') setActiveTab('marketplace'); }}
              />

              <MarketSelect
                ariaLabel="Тариф"
                icon="⏱️"
                value={tariff}
                options={[
                  { value: 'all', label: 'Все тарифы' },
                  { value: 'hourly', label: 'Почасовая' },
                  { value: 'shift', label: 'Посменная' },
                  { value: 'trip', label: 'За рейс' },
                ]}
                onChange={(val) => { setTariff(val); if (activeTab !== 'marketplace') setActiveTab('marketplace'); }}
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
                icon="⇅"
                value={sortBy}
                align="right"
                options={sortOptions}
                onChange={(val) => { setSortBy(val); if (activeTab !== 'marketplace') setActiveTab('marketplace'); }}
              />
            </div>
          </div>

          {!hideHeader && (
            <section className="mk-hero mk-hero--equipment" aria-labelledby="mk-eq-title">
              <div className="mk-hero-copy">
                <h2 id="mk-eq-title">Аренда спецтехники</h2>
                <p>Экскаваторы, краны, самосвалы и бетононасосы по сменам и часам. Бронь без предоплаты: дату резервирует владелец, оплату вы согласуете с ним напрямую.</p>
              </div>
              <dl className="mk-hero-stats">
                <div><dt>объявлений</dt><dd className="qg-num">{filteredEquipment.length}</dd></div>
                <div><dt>оплата</dt><dd>владельцу</dd></div>
                <div><dt>доставка</dt><dd>на объект</dd></div>
              </dl>
            </section>
          )}

          {/* Navigation Tickets with 3D Icons */}
          <div className="em-mode-grid" role="tablist" aria-label="Разделы аренды спецтехники">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'marketplace'}
              className={`em-mode-card is-gold ${activeTab === 'marketplace' ? 'active' : ''}`}
              onClick={() => setActiveTab('marketplace')}
            >
              <span className="em-mode-icon" aria-hidden="true"><img src="/equipment-icons/all.webp" alt="" className="em-mode-icon3d" draggable="false" /></span>
              <span className="em-mode-body">
                <strong>Маркетплейс</strong>
                <small>По сменам и часам</small>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fleet'}
              className={`em-mode-card is-cyan ${activeTab === 'fleet' ? 'active' : ''}`}
              onClick={() => setActiveTab('fleet')}
            >
              <span className="em-mode-icon" aria-hidden="true"><img src="/vip-icons/machines.webp" alt="" className="em-mode-icon3d" draggable="false" /></span>
              <span className="em-mode-body">
                <strong>Мой парк</strong>
                <small>Управление техникой</small>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ads'}
              className={`em-mode-card is-violet ${activeTab === 'ads' ? 'active' : ''}`}
              onClick={() => setActiveTab('ads')}
            >
              <span className="em-mode-icon" aria-hidden="true"><img src="/vip-icons/lots.webp" alt="" className="em-mode-icon3d" draggable="false" /></span>
              <span className="em-mode-body">
                <strong>Заявки на технику</strong>
                <small>Входящие брони</small>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rentals'}
              className={`em-mode-card is-amber ${activeTab === 'rentals' ? 'active' : ''}`}
              onClick={() => setActiveTab('rentals')}
            >
              <span className="em-mode-icon" aria-hidden="true"><img src="/vip-icons/docs.webp" alt="" className="em-mode-icon3d" draggable="false" /></span>
              <span className="em-mode-body">
                <strong>Мои аренды</strong>
                <small>История и статусы</small>
              </span>
            </button>

            <button
              type="button"
              className="em-mode-card is-emerald"
              onClick={() => { setPlaceError(null); setShowPlaceModal(true); }}
            >
              <span className="em-mode-icon" aria-hidden="true"><img src="/vip-icons/upload.webp" alt="" className="em-mode-icon3d" draggable="false" /></span>
              <span className="em-mode-body">
                <strong>Разместить технику</strong>
                <small>Сдать в аренду</small>
              </span>
            </button>
          </div>
        </>
      )}

      {activeTab === 'marketplace' && (
        <div className="em-content">
          {!eqApiMode && (
            <div className="mkt-notice mkt-notice--warn" role="status">
              <span>Каталог спецтехники недоступен ({eqApi.error}). Показаны демо-объявления: цены и статусы условные, бронирование недоступно.</span>
              <button type="button" className="mkt-notice-btn" onClick={() => setEqReload(k => k + 1)}>Повторить</button>
            </div>
          )}

          {/* Mobile Bottom-Sheet Backdrop (outside CSS grid so it never shifts columns) */}
          {isFilterOpen && (
            <div className="em-filter-backdrop" onClick={() => setIsFilterOpen(false)} />
          )}

          <div className={`em-main-layout ${isFilterOpen ? 'em-filters-hidden' : ''}`}>
            {/* Sidebar Controls */}
            <aside className={`em-sidebar ${isFilterOpen ? 'open-mobile' : ''}`}>
              <div className="mmp-sidebar-mobile-header">
                <h3>🎛️ Фильтры спецтехники</h3>
                <button className="mmp-sidebar-close-btn" onClick={() => setIsFilterOpen(false)}>✕</button>
              </div>
              <div className="filter-group">
                <label>📁 Категория</label>
                <MarketSelect
                  variant="field"
                  ariaLabel="Категория"
                  value={category}
                  options={categorySelectOptions}
                  searchable
                  searchPlaceholder="Найти категорию…"
                  onChange={setCategory}
                />
              </div>

              <div className="filter-group">
                <label>📊 Тариф</label>
                <div className="radio-group">
                  <label className="radio-label">
                    <input type="radio" name="tariff" checked={tariff === 'all'} onChange={() => setTariff('all')} />
                    <span className="custom-radio"></span> Все
                  </label>
                  <label className="radio-label">
                    <input type="radio" name="tariff" checked={tariff === 'hourly'} onChange={() => setTariff('hourly')} />
                    <span className="custom-radio"></span> Почасовая
                  </label>
                  <label className="radio-label">
                    <input type="radio" name="tariff" checked={tariff === 'shift'} onChange={() => setTariff('shift')} />
                    <span className="custom-radio"></span> Смена
                  </label>
                  <label className="radio-label">
                    <input type="radio" name="tariff" checked={tariff === 'trip'} onChange={() => setTariff('trip')} />
                    <span className="custom-radio"></span> Рейс
                  </label>
                </div>
              </div>

              <div className="filter-group">
                <label>📍 Локация</label>
                <MarketSelect
                  variant="field"
                  icon="📍"
                  ariaLabel="Локация"
                  value={location}
                  searchable
                  searchPlaceholder="Найти город…"
                  options={[
                    { value: 'all', label: 'Все города' },
                    ...EQ_CITIES.map((c) => ({ value: c, label: c })),
                  ]}
                  onChange={setLocation}
                />
                
                <div className="slider-group">
                  <div className="slider-labels">
                    <span>Радиус поиска</span>
                    <span>{radius} км</span>
                  </div>
                  <input type="range" aria-label="Радиус поиска, км" min="10" max="300" value={radius} onChange={e => setRadius(e.target.value)} className="em-slider" />
                </div>
              </div>

              <div className="filter-group checkbox-group">
                <label className="check-label">
                  <input type="checkbox" checked={freeToday} onChange={e => setFreeToday(e.target.checked)} />
                  <span className="custom-checkbox"></span> Только свободные сегодня
                </label>
                <label className="check-label">
                  <input type="checkbox" checked={withOperator} onChange={e => setWithOperator(e.target.checked)} />
                  <span className="custom-checkbox"></span> С оператором
                </label>
              </div>

              <div className="filter-group">
                <label>💰 Цена за смену</label>
                <div className="slider-group">
                  <div className="slider-labels">
                    <span>до</span>
                    <span>{priceMax >= 100000 ? 'Без лимита' : fmtPrice(priceMax)}</span>
                  </div>
                  <input type="range" aria-label="Максимальная цена за смену, ₸" min="10000" max="100000" step="5000" value={priceMax} onChange={e => setPriceMax(Number(e.target.value))} className="em-slider" />
                </div>
              </div>

              <div className="filter-group">
                <label>🚚 Доставка</label>
                <div className="radio-group">
                  <label className="radio-label">
                    <input type="radio" name="delivery" checked={delivery === 'all'} onChange={() => setDelivery('all')} />
                    <span className="custom-radio"></span> Все варианты
                  </label>
                  <label className="radio-label">
                    <input type="radio" name="delivery" checked={delivery === 'yes'} onChange={() => setDelivery('yes')} />
                    <span className="custom-radio"></span> С доставкой
                  </label>
                  <label className="radio-label">
                    <input type="radio" name="delivery" checked={delivery === 'no'} onChange={() => setDelivery('no')} />
                    <span className="custom-radio"></span> Самовывоз
                  </label>
                </div>
              </div>

              <button 
                className="em-submit-btn"
                onClick={() => { setIsFilterOpen(false); showToast(`🔍 Найдено объявлений: ${filteredEquipment.length}`); }}
              >
                Показать {filteredEquipment.length} объявлений
              </button>
              <button
                type="button"
                className="mmp-sidebar-reset-btn"
                onClick={() => {
                  setCategory('all');
                  setSearchQuery('');
                  setTariff('all');
                  setLocation('all');
                  setFreeToday(false);
                  setWithOperator(false);
                  setDelivery('all');
                  setPriceMax(100000);
                  setSortBy('popular');
                  showToast('🔄 Фильтры сброшены');
                }}
              >
                🔄 Сбросить фильтры
              </button>
            </aside>

            {/* Results Grid & 3D Category Tiles */}
            <div className="em-results">
              {/* Visual 3D Category Cards */}
              <div className="em-cat-panel">
                <div className="mmp-cat-panel-head">
                  <span>Категории спецтехники</span>
                  <button
                    type="button"
                    className="mmp-cat-toggle"
                    onClick={() => setShowAllCats((v) => !v)}
                  >
                    {showAllCats ? 'Свернуть ▴' : `Показать все ${equipmentCategories.length} категорий ▾`}
                  </button>
                </div>
                <div className="em-cat-grid" role="group" aria-label="Категории спецтехники">
                  {(showAllCats ? equipmentCategories : equipmentCategories.slice(0, 6)).map((cat) => (
                    <button
                      type="button"
                      key={cat.id}
                      className={`em-cat-card ${category === cat.id ? 'active' : ''}`}
                      aria-pressed={category === cat.id}
                      onClick={() => setCategory(cat.id)}
                    >
                      <img src={cat.img} alt="" className="em-cat-icon3d" loading="lazy" draggable="false" />
                      <span className="em-cat-name">{cat.name}</span>
                      <span className="em-cat-sub">{cat.sub}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="em-results-toolbar">
                <div className="em-quick-toggles">
                  <button
                    type="button"
                    className={`wb-filter-chip ${freeToday ? 'active' : ''}`}
                    aria-pressed={freeToday}
                    onClick={() => setFreeToday(!freeToday)}
                  >
                    <span>⚡ Свободны сегодня</span>
                  </button>
                  <button
                    type="button"
                    className={`wb-filter-chip ${withOperator ? 'active' : ''}`}
                    aria-pressed={withOperator}
                    onClick={() => setWithOperator(!withOperator)}
                  >
                    <span>👷 С оператором</span>
                  </button>
                </div>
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
              </div>

              {eqApi.status === 'loading' && eqApiMode ? (
                <div className="em-grid" aria-busy="true" aria-label="Загрузка спецтехники">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="mkt-skeleton-card" aria-hidden="true">
                      <div className="mkt-skel mkt-skel-img" />
                      <div className="mkt-skel mkt-skel-line" />
                      <div className="mkt-skel mkt-skel-line short" />
                      <div className="mkt-skel mkt-skel-price" />
                    </div>
                  ))}
                </div>
              ) : filteredEquipment.length === 0 ? (() => {
                const activeCatObj = equipmentCategories.find((c) => c.id === category) || equipmentCategories[0];
                const resetAllFilters = () => {
                  setCategory('all');
                  setSearchQuery('');
                  setTariff('all');
                  setLocation('all');
                  setFreeToday(false);
                  setWithOperator(false);
                  setDelivery('all');
                  setPriceMax(100000);
                  setSortBy('popular');
                };
                const activeFiltersList = [];
                if (category !== 'all') activeFiltersList.push({ k: 'cat', label: `Категория: ${activeCatObj.name}`, clear: () => setCategory('all') });
                if (searchQuery.trim()) activeFiltersList.push({ k: 'q', label: `Поиск: «${searchQuery.trim()}»`, clear: () => setSearchQuery('') });
                if (location !== 'all') activeFiltersList.push({ k: 'loc', label: `Город: ${location}`, clear: () => setLocation('all') });
                if (tariff !== 'all') activeFiltersList.push({ k: 'tar', label: `Тариф: ${tariff === 'hourly' ? 'Почасовая' : tariff === 'shift' ? 'Смена' : 'Рейс'}`, clear: () => setTariff('all') });
                if (freeToday) activeFiltersList.push({ k: 'free', label: 'Только свободные сегодня', clear: () => setFreeToday(false) });
                if (withOperator) activeFiltersList.push({ k: 'op', label: 'Только с оператором', clear: () => setWithOperator(false) });
                if (delivery !== 'all') activeFiltersList.push({ k: 'del', label: delivery === 'yes' ? 'С доставкой' : 'Самовывоз', clear: () => setDelivery('all') });
                if (priceMax < 100000) activeFiltersList.push({ k: 'price', label: `До ${fmtPrice(priceMax)}`, clear: () => setPriceMax(100000) });

                const availableCats = equipmentCategories
                  .map((c) => ({
                    ...c,
                    cnt: c.id === 'all' ? combinedEquipment.length : combinedEquipment.filter((it) => it.category === c.id).length,
                  }))
                  .filter((c) => c.cnt > 0 && c.id !== category);

                const suggestedItems = combinedEquipment.slice(0, 3);

                return (
                  <div className="em-empty-state em-empty-rich">
                    <div className="em-empty-stage" aria-hidden="true">
                      <span className="em-empty-pedestal" />
                      <img src={activeCatObj.img || '/equipment-icons/all.webp'} alt="" className="em-empty-icon3d" draggable="false" />
                    </div>

                    <h3>
                      {searchQuery.trim()
                        ? `По запросу «${searchQuery.trim()}» техника не найдена`
                        : category !== 'all'
                          ? `В разделе «${activeCatObj.name}» пока нет доступных машин`
                          : 'По выбранным фильтрам техника не найдена'}
                    </h3>
                    <p>
                      {activeFiltersList.length > 0
                        ? 'Снимите один из фильтров ниже или переключитесь на категорию, где уже есть техника в наличии.'
                        : 'Сейчас свободных объявлений нет — вы можете разместить свою технику первым.'}
                    </p>

                    {activeFiltersList.length > 0 && (
                      <div className="em-empty-chips" role="group" aria-label="Активные фильтры">
                        {activeFiltersList.map((f) => (
                          <button key={f.k} type="button" className="em-empty-chip" onClick={f.clear}>
                            <span>{f.label}</span>
                            <span aria-hidden="true">✕</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="em-empty-actions">
                      {activeFiltersList.length > 0 && (
                        <button type="button" className="em-empty-btn-primary" onClick={resetAllFilters}>
                          <img src="/equipment-icons/all.webp" alt="" className="em-empty-btn-ico" draggable="false" aria-hidden="true" />
                          <span>Показать всю технику ({combinedEquipment.length})</span>
                        </button>
                      )}
                      <button type="button" className="em-empty-btn-glass" onClick={() => { setPlaceError(null); setShowPlaceModal(true); }}>
                        <img src="/vip-icons/upload.webp" alt="" className="em-empty-btn-ico" draggable="false" aria-hidden="true" />
                        <span>Разместить свою технику</span>
                      </button>
                    </div>

                    {availableCats.length > 0 && (
                      <div className="em-empty-cats">
                        <div className="em-empty-subhead">Есть техника в разделах:</div>
                        <div className="em-empty-cats-row">
                          {availableCats.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className="em-empty-cat-pill"
                              onClick={() => setCategory(c.id)}
                            >
                              <img src={c.img} alt="" className="em-empty-cat-ico" draggable="false" aria-hidden="true" />
                              <span>{c.name}</span>
                              <strong>{c.cnt}</strong>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {suggestedItems.length > 0 && (
                      <div className="em-empty-suggest">
                        <div className="em-empty-subhead">Доступная техника сейчас:</div>
                        <div className="em-empty-suggest-grid">
                          {suggestedItems.map((it) => (
                            <button
                              key={it.id}
                              type="button"
                              className="em-empty-suggest-card"
                              onClick={() => openEquipmentDetail(it)}
                            >
                              <img
                                src={it.image || it.backupImage || EQ_PLACEHOLDER_IMG}
                                alt=""
                                className="em-empty-suggest-img"
                                loading="lazy"
                              />
                              <span className="em-empty-suggest-body">
                                <strong>{it.title}</strong>
                                <small>{[it.cityName || it.city, it.rawPrice > 0 ? `${fmtPrice(it.rawPrice)} / ${it.priceUnit || 'смена'}` : 'Цена по запросу'].filter(Boolean).join(' · ')}</small>
                              </span>
                              <span className="em-empty-suggest-go" aria-hidden="true">→</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })() : (
                <div className="em-grid">
                  {filteredEquipment.map((item) => (
                    <article className={`em-card luxury-em-card ${item.isDemo ? 'is-demo' : ''}`} key={item.id}>
                      <a
                        href={itemUrl(item)}
                        className="em-card-image luxury-image-container em-card-img-link"
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
                            e.preventDefault();
                            openEquipmentDetail(item);
                          } else {
                            try { localStorage.setItem(`em_item_${item.id}`, JSON.stringify(item)); } catch { /* ignore */ }
                          }
                        }}
                      >
                        <img
                          src={item.image || item.backupImage || EQ_PLACEHOLDER_IMG}
                          alt={item.title}
                          loading="lazy"
                          className="em-machine-photo"
                          onError={(e) => {
                            if (e.target.getAttribute('data-tried') !== 'true' && item.backupImage) {
                              e.target.setAttribute('data-tried', 'true');
                              e.target.src = item.backupImage;
                            }
                          }}
                        />
                        {item.isDemo && <span className="mkt-badge mkt-badge--demo mkt-badge--corner">Демо</span>}
                        <div className="em-telemetry-badge-top">
                          {item.availableToday ? (
                            <span className="em-status-pill available">
                              <span className="pulse-green-dot" aria-hidden="true"></span> {item.status || 'Доступен'}
                            </span>
                          ) : (
                            <span className="em-status-pill busy">
                              ● {item.status || 'Занят'}
                            </span>
                          )}
                          {(item.cityName || item.tags?.find(t => t.type === 'location')?.label) && (
                            <span className="em-rating-badge muted">
                              📍 {item.cityName || item.tags?.find(t => t.type === 'location')?.label}
                            </span>
                          )}
                        </div>
                      </a>

                      <div className="em-card-content luxury-content">
                        <h3 className="em-card-title" title={item.title}>
                          <a
                            href={itemUrl(item)}
                            className="mmp-card-title-link"
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
                                e.preventDefault();
                                openEquipmentDetail(item);
                              } else {
                                try { localStorage.setItem(`em_item_${item.id}`, JSON.stringify(item)); } catch { /* ignore */ }
                              }
                            }}
                          >
                            {item.title}
                          </a>
                        </h3>

                        <div className="em-price-cockpit">
                          <div className="em-main-price mkt-price-tag">
                            {item.rawPrice > 0 ? (
                              <>
                                <span className="kzt-value">{fmtPrice(item.rawPrice)}</span>
                                <span className="kzt-unit">за {item.unit}</span>
                              </>
                            ) : (
                              <span className="kzt-unit">Цена по запросу</span>
                            )}
                          </div>
                        </div>

                        <div className="em-card-actions">
                          <button
                            type="button"
                            className="em-btn-primary luxury-book-btn"
                            disabled={item.isDemo || !(item.rawPrice > 0) || item.bookable === false}
                            title={item.isDemo ? 'Демо-объявление: бронирование недоступно' : (!(item.rawPrice > 0) ? 'Цена не указана — свяжитесь с владельцем' : (item.bookable === false ? 'Техника на ремонте' : (!item.availableToday ? 'Сегодня занята — выберите другие даты' : '')))}
                            onClick={() => {
                              setBookingError(null);
                              if (!item.availableToday) {
                                const d = new Date(); d.setDate(d.getDate() + 1);
                                setBookingDate(localDateKey(d));
                              }
                              setBookingItem(item);
                            }}
                          >
                            <span>{item.bookable === false ? 'На ремонте' : item.availableToday ? '⚡ Забронировать' : '📅 Выбрать даты'}</span>
                          </button>
                          {item.ownerPhone ? (
                            <a className="em-btn-secondary luxury-compare-btn" href={`tel:${item.ownerPhone.replace(/[^\d+]/g, '')}`} title="Позвонить">📞</a>
                          ) : null}
                        </div>

                        <div className="mmp-card-more-row">
                          <button type="button" className="mmp-card-more-btn" onClick={() => openEquipmentDetail(item)}>
                            <span>Подробнее</span>
                            <span aria-hidden="true">→</span>
                          </button>
                          <a
                            href={itemUrl(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mmp-card-newtab-btn"
                            title="Открыть карточку техники в новой вкладке"
                            aria-label={`Открыть «${item.title}» в новой вкладке`}
                            onClick={() => { try { localStorage.setItem(`em_item_${item.id}`, JSON.stringify(item)); } catch { /* ignore */ } }}
                          >
                            ↗
                          </a>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Standalone Equipment Detail Page (no banner/tabs) */}
      {activeTab === 'detail' && (
        <div className="em-content mmp-detail-page">
          {itemLoading && !selectedItem ? (
            <div className="mkt-empty" role="status">
              <h3>Загрузка карточки спецтехники…</h3>
            </div>
          ) : !selectedItem ? (
            <div className="mkt-empty" role="status">
              <h3>Спецтехника не выбрана</h3>
              <button type="button" className="mkt-btn-secondary" onClick={closeEquipmentDetail}>← Вернуться в каталог</button>
            </div>
          ) : (() => {
            const item = selectedItem;
            const cityLabel = item.cityName || item.tags?.find((t) => t.type === 'location')?.label || 'Вся РК';
            const related = filteredEquipment.filter((x) => x.id !== item.id).slice(0, 4);
            const descriptionText = item.description || `${item.title} — доступная для аренды строительная спецтехника (${item.categoryName || EQ_CATEGORY_LABEL[item.category] || 'Спецтехника'}). ${item.hasOperator ? 'Подаётся с опытным аттестованным оператором/машинистом.' : 'Доступна в аренду без экипажа.'} ${item.hasDelivery ? 'Возможна оперативная подача тралом или своим ходом на объект по GPS.' : 'Условия подачи и самовывоза согласовываются с владельцем.'}`;
            const recommendations = [
              'Перед началом смены подготовьте подъездные пути и ровную площадку с достаточным запасом по габаритам и несущей способности грунта.',
              'При работе крановой и подъёмной техники убедитесь в отсутствии ЛЭП и воздушных коммуникаций в зоне вылета стрелы.',
              'Бронируйте технику без предоплаты заранее на 1–2 дня, чтобы гарантировать подачу к утренней смене (08:00).',
              'Сверяйте фактические моточасы и сменный рапорт в конце рабочего дня напрямую с машинистом.',
            ];

            // Отзывы: только реальные (без фейков)
            void reviewsTick;
            const reviewKey = `em_reviews_${item.id}`;
            let savedReviews = [];
            try {
              const raw = localStorage.getItem(reviewKey);
              if (raw) savedReviews = JSON.parse(raw);
            } catch { /* ignore */ }
            const totalReviewsCount = savedReviews.length + (item.reviewsCount || 0);
            const avgRating = savedReviews.length > 0
              ? (savedReviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / savedReviews.length).toFixed(1)
              : (item.rating ? item.rating.toFixed(1) : null);

            const handleAddReview = (e) => {
              e.preventDefault();
              if (!reviewText.trim()) return;
              const next = [
                {
                  id: `rev-${Date.now()}`,
                  author: reviewAuthor.trim() || 'Арендатор QazGost',
                  rating: reviewRating,
                  date: new Date().toLocaleDateString('ru-RU'),
                  text: reviewText.trim(),
                },
                ...savedReviews,
              ];
              try { localStorage.setItem(reviewKey, JSON.stringify(next)); } catch { /* ignore */ }
              setReviewAuthor('');
              setReviewText('');
              setReviewRating(5);
              setReviewsTick((t) => t + 1);
              showToast('★ Отзыв сохранён. Пока он виден только на этом устройстве');
            };

            return (
              <>
                <div className="mmp-detail-topbar">
                  <div className="mmp-detail-nav-left">
                    <button type="button" className="mmp-detail-back-btn" onClick={closeEquipmentDetail}>
                      ← Назад к каталогу
                    </button>
                    <nav className="mmp-detail-crumbs" aria-label="Навигация">
                      <span>Спецтехника</span>
                      <span>/</span>
                      <span>{item.categoryName || EQ_CATEGORY_LABEL[item.category] || 'Техника'}</span>
                      <span>/</span>
                      <strong>{item.title}</strong>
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
                        const fullUrl = `${window.location.origin}${itemUrl(item)}`;
                        navigator.clipboard?.writeText(fullUrl).then(() => showToast('🔗 Ссылка на технику скопирована')).catch(() => showToast(fullUrl));
                      }}
                    >
                      🔗 Ссылка
                    </button>
                    <a
                      href={itemUrl(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mmp-detail-util-btn"
                      onClick={() => { try { localStorage.setItem(`em_item_${item.id}`, JSON.stringify(item)); } catch { /* ignore */ } }}
                    >
                      ↗ Новая вкладка
                    </a>
                    <button
                      type="button"
                      className="mmp-detail-util-btn mmp-detail-cart-btn"
                      onClick={() => setActiveTab('rentals')}
                    >
                      📦 Мои аренды
                    </button>
                  </div>
                </div>

                <div className="mmp-detail-grid">
                  <div className="mmp-detail-left">
                    <div className="mmp-detail-media">
                      <img
                        src={item.image || item.backupImage || EQ_PLACEHOLDER_IMG}
                        alt={item.title}
                        onError={(e) => {
                          if (e.target.getAttribute('data-tried') !== 'true' && item.backupImage) {
                            e.target.setAttribute('data-tried', 'true');
                            e.target.src = item.backupImage;
                          }
                        }}
                      />
                      <div className="mmp-detail-badges">
                        {item.availableToday ? (
                          <span className="em-status-pill available">
                            <span className="pulse-green-dot" aria-hidden="true"></span> {item.status || 'Доступен'}
                          </span>
                        ) : (
                          <span className="em-status-pill busy">● {item.status || 'Занят'}</span>
                        )}
                        {item.isDemo && <span className="mkt-badge mkt-badge--demo">Демо</span>}
                      </div>
                    </div>
                  </div>

                  <div className="mmp-detail-right">
                    <h1 className="mmp-detail-title">{item.title}</h1>
                    <div className="mmp-detail-meta-bar">
                      {avgRating && <span className="mmp-detail-rating-pill">★ {avgRating} · {totalReviewsCount} отз.</span>}
                      <span>📍 {cityLabel}</span>
                      {item.ownerName && <span>🏭 {item.ownerName}</span>}
                      {item.plateNumber && <span className="mmp-spec-tag">🔖 {item.plateNumber}</span>}
                    </div>

                    <div className="mmp-detail-buy-box">
                      <div className="mmp-detail-price-line">
                        {item.rawPrice > 0 ? (
                          <>
                            <strong className="mmp-detail-price">{fmtPrice(item.rawPrice)}</strong>
                            <span className="mmp-detail-unit">за {item.unit}</span>
                          </>
                        ) : (
                          <strong className="mmp-detail-price">Цена по запросу</strong>
                        )}
                      </div>
                      <p className="mmp-detail-note">
                        Бронь без предоплаты · {item.hasOperator ? 'С оператором' : 'Без оператора'} · {item.hasDelivery ? 'Доставка на объект' : 'Самовывоз'}
                      </p>

                      <div className="mmp-detail-buy-controls">
                        <button
                          type="button"
                          className="mmp-btn-add-cart mmp-detail-add-btn"
                          disabled={item.isDemo || !(item.rawPrice > 0) || item.bookable === false}
                          onClick={() => {
                            setBookingError(null);
                            if (!item.availableToday) {
                              const d = new Date(); d.setDate(d.getDate() + 1);
                              setBookingDate(localDateKey(d));
                            }
                            setBookingItem(item);
                          }}
                        >
                          <span>{item.bookable === false ? 'На ремонте' : item.availableToday ? '⚡ Забронировать технику' : '📅 Выбрать свободные даты'}</span>
                        </button>

                        {item.ownerPhone ? (
                          <a className="em-btn-secondary luxury-compare-btn" style={{ padding: '11px 18px' }} href={`tel:${item.ownerPhone.replace(/[^\d+]/g, '')}`}>
                            📞 {item.ownerPhone}
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="em-btn-secondary luxury-compare-btn"
                            style={{ padding: '11px 18px' }}
                            onClick={() => showToast(getAuthToken() ? 'Телефон не указан — оформите бронь, владелец свяжется с вами' : '🔐 Телефон владельца виден после входа')}
                          >
                            📞 Контакты владельца
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mmp-detail-stores">
                      <div className="mmp-detail-stores-head">
                        <h4>🛡️ Условия подачи и оплаты</h4>
                        <span>{cityLabel}</span>
                      </div>
                      <div className="mmp-detail-stores-grid">
                        <div className="mmp-detail-store-card">
                          <div className="mmp-detail-store-name">⚡ Бронь без предоплаты</div>
                          <div className="mmp-detail-store-eta">Оплата владельцу напрямую (Kaspi / безнал с НДС)</div>
                        </div>
                        <div className="mmp-detail-store-card">
                          <div className="mmp-detail-store-name">👷 Экипаж и ГСМ</div>
                          <div className="mmp-detail-store-eta">{item.hasOperator ? 'Опытный оператор включён в смену' : 'Аренда без экипажа / по договорённости'}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Описание, Рекомендации и Характеристики — 3 колонки на всю ширину */}
                <div className="mmp-detail-info-grid">
                  <div className="mmp-detail-specs-card">
                    <h4>📝 Описание техники</h4>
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
                      <div><dt>Модель</dt><dd>{item.title}</dd></div>
                      <div><dt>Категория</dt><dd>{item.categoryName || EQ_CATEGORY_LABEL[item.category] || 'Спецтехника'}</dd></div>
                      <div><dt>Город</dt><dd>{cityLabel}</dd></div>
                      <div><dt>Статус</dt><dd>{item.status || (item.availableToday ? 'Доступен' : 'Занят')}</dd></div>
                      <div><dt>Тариф</dt><dd>{item.rawPrice > 0 ? `${fmtPrice(item.rawPrice)} / ${item.unit}` : 'По запросу'}</dd></div>
                      <div><dt>Экипаж</dt><dd>{item.hasOperator ? 'С оператором' : 'Без оператора'}</dd></div>
                      <div><dt>Доставка</dt><dd>{item.hasDelivery ? 'Доставка на объект' : 'Самовывоз'}</dd></div>
                      {item.plateNumber && <div><dt>Госномер</dt><dd>{item.plateNumber}</dd></div>}
                      {item.ownerName && <div><dt>Владелец</dt><dd>{item.ownerName}</dd></div>}
                    </dl>
                  </div>
                </div>

                {related.length > 0 && (
                  <div className="mmp-detail-related">
                    <h4>Рекомендуемая и похожая техника</h4>
                    <div className="mmp-detail-related-grid">
                      {related.map((r) => (
                        <button key={r.id} type="button" className="mmp-detail-related-card" onClick={() => openEquipmentDetail(r)}>
                          <div className="mmp-detail-related-img">
                            <img src={r.image || r.backupImage || EQ_PLACEHOLDER_IMG} alt={r.title} loading="lazy" />
                          </div>
                          <div className="mmp-detail-related-body">
                            <strong>{r.title}</strong>
                            <span>{r.rawPrice > 0 ? `${fmtPrice(r.rawPrice)} / ${r.unit}` : 'Цена по запросу'}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Отзывы — после рекомендаций, без фейков */}
                <div className="mmp-detail-reviews">
                  <div className="mmp-detail-reviews-head">
                    <h4>⭐ Отзывы ({totalReviewsCount})</h4>
                    {avgRating && <span className="mmp-detail-rating-pill">★ {avgRating} / 5.0</span>}
                  </div>

                  {savedReviews.length === 0 ? (
                    <p className="mmp-detail-desc-text" style={{ color: '#9e96bd' }}>
                      Отзывов пока нет — станьте первым, кто поделится опытом аренды этой техники.
                    </p>
                  ) : (
                    <div className="mmp-detail-reviews-list">
                      {savedReviews.map((rev) => (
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
                      placeholder="Поделитесь опытом: состояние техники, пунктуальность подачи, работа оператора..."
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

      {/* Кабинет владельца и арендатора — живые данные с сервера */}
      {activeTab === 'fleet' && (
        <FleetPanel reloadKey={eqReload} showToast={showToast} onAdd={() => { setPlaceError(null); setShowPlaceModal(true); }} />
      )}
      {activeTab === 'ads' && (
        <BookingsPanel role="owner" reloadKey={eqReload} showToast={showToast} onBrowse={() => setActiveTab('marketplace')} />
      )}
      {activeTab === 'rentals' && (
        <BookingsPanel role="renter" reloadKey={eqReload} showToast={showToast} onBrowse={() => setActiveTab('marketplace')} />
      )}

      {/* Booking Modal with Wallet & Escrow & Manager/Executor Dispatch (portaled above everything) */}
      {bookingItem && createPortal(
        <div className="em-modal-overlay" onClick={() => setBookingItem(null)}>
          <div className="em-modal-box" style={{ maxWidth: '560px', width: '100%', background: '#0b1329', border: '1px solid rgba(185, 164, 255, 0.4)', borderRadius: '20px', padding: '24px', boxShadow: '0 25px 60px rgba(0,0,0,0.85)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.5rem' }}>🚜</span>
                <h3 style={{ margin: 0, color: '#fff', fontSize: '1.25rem' }}>Аренда спецтехники с оператором</h3>
              </div>
              <button className="em-modal-close" onClick={() => setBookingItem(null)} style={{ background: 'transparent', border: 'none', color: '#a39cc2', fontSize: '1.4rem', cursor: 'pointer' }}>✕</button>
            </div>

            <h4 style={{ color: '#b9a4ff', margin: '0 0 1rem 0', fontSize: '1rem' }}>{bookingItem.title}</h4>
            
            <div style={{ background: 'rgba(255,255,255,0.04)', padding: '12px 16px', borderRadius: '12px', marginBottom: '1.2rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.85rem' }}>
              <div>Тариф: <strong style={{ color: '#fbbf24' }}>{fmtPrice(bookingItem.rawPrice || 0)} / {bookingItem.unit}</strong></div>
              <div>Город: <strong>{bookingItem.cityName || bookingItem.tags?.find(t => t.type === 'location')?.label || '—'}</strong></div>
              {bookingItem.distanceKm ? <div>📍 Расстояние: <strong style={{ color: '#34d399' }}>{bookingItem.distanceKm} км от вас</strong></div> : null}
              <div>Статус: <strong style={{ color: '#10b981' }}>{bookingItem.status || 'Доступен'}</strong></div>
              {bookingItem.ownerName ? <div>Владелец: <strong>{bookingItem.ownerName}</strong></div> : null}
              {bookingItem.ownerPhone ? <div>Телефон: <a href={`tel:${bookingItem.ownerPhone.replace(/[^\d+]/g, '')}`} style={{ color: '#d6caff' }}>{bookingItem.ownerPhone}</a></div> : null}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div className="em-form-group">
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '4px' }}>Дата подачи техники:</label>
                <input 
                  type="date" 
                  className="em-input" 
                  min={localDateKey()}
                  value={bookingDate} 
                  onChange={e => setBookingDate(e.target.value)}
                  style={{ width: '100%', background: 'rgba(21,18,42,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 12px', borderRadius: '8px' }}
                />
              </div>

              <div className="em-form-group">
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '4px' }}>Количество смен:</label>
                <input 
                  type="number" 
                  min="1" 
                  max={BOOKING_MAX_SHIFTS}
                  value={bookingDays} 
                  onChange={e => setBookingDays(Math.min(BOOKING_MAX_SHIFTS, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                  className="em-input"
                  style={{ width: '100%', background: 'rgba(21,18,42,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 12px', borderRadius: '8px' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '4px' }}>Имя заказчика:</label>
                <input 
                  type="text" 
                  value={bookingClientName} 
                  onChange={e => setBookingClientName(e.target.value)}
                  className="em-input"
                  style={{ width: '100%', background: 'rgba(21,18,42,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 12px', borderRadius: '8px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '4px' }}>Телефон:</label>
                <input 
                  type="text" 
                  value={bookingClientPhone} 
                  onChange={e => setBookingClientPhone(e.target.value)}
                  className="em-input"
                  style={{ width: '100%', background: 'rgba(21,18,42,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 12px', borderRadius: '8px' }}
                />
              </div>
            </div>

            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '4px' }}>Адрес строительного объекта (подача по GPS):</label>
              <input 
                type="text" 
                value={bookingAddress} 
                onChange={e => setBookingAddress(e.target.value)}
                className="em-input"
                style={{ width: '100%', background: 'rgba(21,18,42,0.8)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '8px 12px', borderRadius: '8px' }}
              />
            </div>

            {/* Financial / Wallet Escrow Box */}
            <div style={{ background: 'linear-gradient(135deg, rgba(16,185,129,0.12), rgba(167,139,250,0.08))', border: '1px solid rgba(16,185,129,0.3)', borderRadius: '12px', padding: '12px 16px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.85rem', color: '#cbc5e3' }}>Итоговая стоимость аренды:</span>
                <strong style={{ fontSize: '1.25rem', color: '#34d399' }}>
                  {fmtPrice((bookingItem.rawPrice || 0) * bookingDays)}
                </strong>
              </div>
              
              <p style={{ margin: 0, paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: '0.8rem', color: '#cbc5e3', lineHeight: 1.45 }}>
                {PAYMENTS_NOTE}
              </p>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#a39cc2', marginBottom: '4px' }}>Способ оплаты:</label>
              <MarketSelect
                variant="field"
                ariaLabel="Способ оплаты"
                value={bookingPaymentMethod}
                options={[
                  { value: 'kaspi', label: 'Kaspi или перевод владельцу после смены' },
                  { value: 'invoice', label: 'Безналичный расчёт по счёту с НДС (для юрлиц)' },
                ]}
                onChange={setBookingPaymentMethod}
              />
            </div>

            {bookingError && <p className="mkt-form-error" role="alert" style={{ marginBottom: '10px' }}>{bookingError}</p>}
            {bookingItem.isServer && !getAuthToken() && (
              <p className="mkt-notice mkt-notice--warn" style={{ marginBottom: '10px' }}>Без входа заявка уйдёт менеджеру платформы, а даты у владельца не будут зарезервированы.</p>
            )}
            <button 
              className="em-submit-btn w-100"
              disabled={bookingSending}
              style={{ background: 'linear-gradient(90deg, #7c3aed, #10b981)', border: 'none', color: '#fff', padding: '12px', borderRadius: '10px', fontWeight: 800, fontSize: '0.95rem', cursor: 'pointer', opacity: bookingSending ? 0.7 : 1 }}
              onClick={async () => {
                setBookingError(null);
                const shifts = Math.min(BOOKING_MAX_SHIFTS, Math.max(1, parseInt(bookingDays, 10) || 1));
                const totalCost = (bookingItem.rawPrice || 0) * shifts;
                if (!(totalCost > 0)) { setBookingError('У объявления не указана цена — свяжитесь с владельцем.'); return; }
                if (!bookingDate || bookingDate < localDateKey()) { setBookingError('Выберите дату подачи не раньше сегодняшней.'); return; }
                if (!bookingClientName.trim() || !bookingClientPhone.trim() || !bookingAddress.trim()) { setBookingError('Укажите имя, телефон и адрес объекта.'); return; }

                // 1. Резерв дат у владельца (сервер проверяет пересечения и сам считает сумму)
                let booking = null;
                if (bookingItem.isServer && getAuthToken()) {
                  setBookingSending(true);
                  try {
                    const res = await fetch(`/api/v1/equipment/${encodeURIComponent(bookingItem.id)}/book`, {
                      method: 'POST',
                      headers: jsonAuthHeaders(),
                      body: JSON.stringify({
                        dateFrom: bookingDate,
                        shifts,
                        renterName: bookingClientName.trim(),
                        renterPhone: bookingClientPhone.trim(),
                        address: bookingAddress.trim(),
                        paymentMethod: noPrepaymentLabel(bookingPaymentMethod),
                      }),
                    });
                    if (!res.ok) { setBookingError(await responseError(res)); return; }
                    booking = await res.json();
                  } catch (e) {
                    setBookingError(`Сервер недоступен: ${e.message}`);
                    return;
                  } finally {
                    setBookingSending(false);
                  }
                }
                const payable = booking ? Number(booking.total) || totalCost : totalCost;

                // 3. Заявка в CRM менеджера
                const newOrder = createPlatformOrder({
                  title: `Аренда спецтехники: ${bookingItem.title}`,
                  category: 'Аренда спецтехники',
                  amount: payable,
                  budget: `${payable.toLocaleString('ru-RU')} ₸`,
                  clientName: bookingClientName,
                  clientPhone: bookingClientPhone,
                  city: bookingItem.cityName || bookingItem.tags?.find(t => t.type === 'location')?.label || 'Алматы',
                  description: `Аренда ${bookingItem.title} на ${shifts} смен с ${bookingDate}${booking ? ` по ${booking.dateTo} (бронь ${booking.id})` : ''}. Объект: ${bookingAddress}. Оператор: ${bookingItem.hasOperator ? 'да' : 'нет'}. Оплата: ${noPrepaymentLabel(bookingPaymentMethod)}`,
                  type: 'machinery',
                  status: 'new',
                  paymentMethod: noPrepaymentLabel(bookingPaymentMethod),
                  machinery: [
                    {
                      id: bookingItem.id,
                      name: bookingItem.title,
                      photo: bookingItem.image,
                      rate: `${bookingItem.price} ₸ / ${bookingItem.unit}`,
                      dist: bookingItem.distanceKm ? `${bookingItem.distanceKm} км` : '',
                      status: booking ? '🕓 Ждёт подтверждения владельца' : '🕓 Заявка у менеджера',
                      assigned: false
                    }
                  ],
                });

                setBookingItem(null);
                setEqReload(k => k + 1);
                showToast(booking
                  ? `🎉 Бронь оформлена: ${shifts} см. с ${bookingDate}. Владелец подтвердит её во вкладке заявок.`
                  : `🎉 Заявка ${newOrder.id} передана менеджеру платформы`);
              }}
            >
              {bookingSending ? 'Оформляем…' : '🚀 Забронировать'}
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ── Размещение техники (POST /api/v1/equipment) ── */}
      {showPlaceModal && createPortal(
        <div className="em-modal-overlay mkt-modal-overlay" onClick={() => setShowPlaceModal(false)}>
          <form className="mkt-modal" role="dialog" aria-modal="true" aria-labelledby="place-eq-title" onClick={e => e.stopPropagation()} onSubmit={handlePlaceSubmit} noValidate>
            <div className="mkt-modal-head">
              <h3 id="place-eq-title">Разместить спецтехнику</h3>
              <button type="button" className="mkt-icon-btn" aria-label="Закрыть" onClick={() => setShowPlaceModal(false)}>✕</button>
            </div>
            {!getAuthToken() && (
              <p className="mkt-notice mkt-notice--warn">Для публикации нужна серверная учётная запись. Без неё объявление не будет сохранено.</p>
            )}
            <label className="mkt-field">
              <span>Марка и модель *</span>
              <input required value={placeForm.name} onChange={e => setPlaceForm(f => ({ ...f, name: e.target.value }))} placeholder="Например: CAT 320D, гусеничный" />
            </label>
            <label className="mkt-field">
              <span>Категория</span>
              <MarketSelect
                variant="field"
                ariaLabel="Категория"
                value={placeForm.category}
                options={EQ_CATEGORY_OPTIONS.map((c) => ({ value: c, label: c }))}
                onChange={(val) => setPlaceForm((f) => ({ ...f, category: val }))}
              />
            </label>
            <div className="mkt-field-row">
              <label className="mkt-field">
                <span>Цена за смену, ₸ *</span>
                <input required type="number" inputMode="numeric" min="1" step="1000" value={placeForm.pricePerDay} onChange={e => setPlaceForm(f => ({ ...f, pricePerDay: e.target.value }))} />
              </label>
              <label className="mkt-field">
                <span>Цена за час, ₸</span>
                <input type="number" inputMode="numeric" min="0" step="500" value={placeForm.pricePerHour} onChange={e => setPlaceForm(f => ({ ...f, pricePerHour: e.target.value }))} />
              </label>
            </div>
            <div className="mkt-field-row">
              <label className="mkt-field">
                <span>Город</span>
                <MarketSelect
                  variant="field"
                  icon="📍"
                  ariaLabel="Город"
                  value={placeForm.city}
                  searchable
                  searchPlaceholder="Найти город…"
                  options={EQ_CITIES.map((c) => ({ value: c, label: c }))}
                  onChange={(val) => setPlaceForm((f) => ({ ...f, city: val }))}
                />
              </label>
              <label className="mkt-field">
                <span>Госномер</span>
                <input value={placeForm.plateNumber} onChange={e => setPlaceForm(f => ({ ...f, plateNumber: e.target.value }))} placeholder="01 777 KZ 02" />
              </label>
            </div>
            <div className="mkt-field-row">
              <label className="mkt-field">
                <span>Грузоподъёмность / объём</span>
                <input value={placeForm.capacity} onChange={e => setPlaceForm(f => ({ ...f, capacity: e.target.value }))} placeholder="25 т, ковш 1 м³" />
              </label>
              <label className="mkt-field">
                <span>Телефон диспетчера</span>
                <input type="tel" value={placeForm.ownerPhone} onChange={e => setPlaceForm(f => ({ ...f, ownerPhone: e.target.value }))} placeholder="+7 7__ ___ __ __" />
              </label>
            </div>
            <div className="mkt-field-row">
              <label className="mkt-check">
                <input type="checkbox" checked={placeForm.withOperator} onChange={e => setPlaceForm(f => ({ ...f, withOperator: e.target.checked }))} />
                <span>С оператором (машинистом)</span>
              </label>
              <label className="mkt-check">
                <input type="checkbox" checked={placeForm.delivery} onChange={e => setPlaceForm(f => ({ ...f, delivery: e.target.checked }))} />
                <span>Доставка на объект</span>
              </label>
            </div>
            <label className="mkt-field">
              <span>Описание</span>
              <textarea rows={3} maxLength={2000} value={placeForm.description} onChange={e => setPlaceForm(f => ({ ...f, description: e.target.value }))} placeholder="Год выпуска, состояние, минимальный заказ, условия" />
            </label>
            {placeError && <p className="mkt-form-error" role="alert">{placeError}</p>}
            <div className="mkt-modal-actions">
              <button type="button" className="mkt-btn-secondary" onClick={() => setShowPlaceModal(false)}>Отмена</button>
              <button type="submit" className="mkt-btn-primary" disabled={placing}>{placing ? 'Публикация…' : 'Опубликовать'}</button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}
