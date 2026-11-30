// Площадки мира для покупки любых строительных материалов, фурнитуры, сантехники и инструмента.
// Для каждой площадки: шаблон прямой ссылки на поиск товара, язык поиска, регион и базовые сроки доставки.
// Своей копии чужих каталогов не держим — покупатель переходит по прямой ссылке на площадку
// и оформляет заказ напрямую по актуальной на сегодня цене и наличию.

const enc = encodeURIComponent;

export const REGIONS = [
  ['kz', 'Казахстан', '🇰🇿'],
  ['cn', 'Китай', '🇨🇳'],
  ['ru', 'Россия', '🇷🇺'],
  ['tr', 'Турция', '🇹🇷'],
  ['eu', 'Европа', '🇪🇺'],
  ['us', 'США', '🇺🇸'],
  ['other', 'Другие страны', '🌍'],
];

// Города доставки по странам (hub: 'main' — крупный логистический узел, 'regional' — областной центр, 'remote' — удалённый)
export const DELIVERY_CITIES = [
  // Казахстан (20 городов)
  { id: 'almaty', name: 'Алматы', country: 'kz', flag: '🇰🇿', hub: 'main' },
  { id: 'astana', name: 'Астана', country: 'kz', flag: '🇰🇿', hub: 'main' },
  { id: 'shymkent', name: 'Шымкент', country: 'kz', flag: '🇰🇿', hub: 'main' },
  { id: 'karaganda', name: 'Караганда', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'aktobe', name: 'Актобе', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'atyrau', name: 'Атырау', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'aktau', name: 'Актау', country: 'kz', flag: '🇰🇿', hub: 'remote' },
  { id: 'pavlodar', name: 'Павлодар', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'oskemen', name: 'Усть-Каменогорск', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'semey', name: 'Семей', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'kostanay', name: 'Костанай', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'taraz', name: 'Тараз', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'kyzylorda', name: 'Кызылорда', country: 'kz', flag: '🇰🇿', hub: 'remote' },
  { id: 'uralsk', name: 'Уральск', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'petropavl', name: 'Петропавловск', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'turkestan', name: 'Туркестан', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'taldykorgan', name: 'Талдыкорган', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'kokshetau', name: 'Кокшетау', country: 'kz', flag: '🇰🇿', hub: 'regional' },
  { id: 'zhezkazgan', name: 'Жезказган', country: 'kz', flag: '🇰🇿', hub: 'remote' },
  { id: 'ekibastuz', name: 'Экибастуз', country: 'kz', flag: '🇰🇿', hub: 'remote' },
  // Другие страны
  { id: 'moscow', name: 'Москва', country: 'ru', flag: '🇷🇺', hub: 'main' },
  { id: 'spb', name: 'Санкт-Петербург', country: 'ru', flag: '🇷🇺', hub: 'main' },
  { id: 'novosibirsk', name: 'Новосибирск', country: 'ru', flag: '🇷🇺', hub: 'regional' },
  { id: 'ekb', name: 'Екатеринбург', country: 'ru', flag: '🇷🇺', hub: 'regional' },
  { id: 'tashkent', name: 'Ташкент', country: 'other', flag: '🇺🇿', hub: 'main' },
  { id: 'bishkek', name: 'Бишкек', country: 'other', flag: '🇰🇬', hub: 'main' },
  { id: 'minsk', name: 'Минск', country: 'other', flag: '🇧🇾', hub: 'main' },
  { id: 'istanbul', name: 'Стамбул', country: 'tr', flag: '🇹🇷', hub: 'main' },
  { id: 'berlin', name: 'Берлин', country: 'eu', flag: '🇩🇪', hub: 'main' },
  { id: 'paris', name: 'Париж', country: 'eu', flag: '🇫🇷', hub: 'main' },
  { id: 'newyork', name: 'Нью-Йорк', country: 'us', flag: '🇺🇸', hub: 'main' },
  { id: 'toronto', name: 'Торонто', country: 'other', flag: '🇨🇦', hub: 'main' },
];

// lang — на каком языке площадка ищет лучше всего: ей уходит перевод запроса, если он есть
// deliveryBase — [мин, макс] дней доставки в базовый город РК (для локальных) или из-за рубежа в РК
// deliveryMethod — способ доставки
export const MARKETPLACES = [
  // ── Казахстан (12 площадок) ──
  { id: 'kaspi', name: 'Kaspi.kz', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, popular: true, deliveryBase: [1, 3], deliveryMethod: 'Kaspi Доставка / Postomat', note: 'Доставка по всему РК, рассрочка 0-0-12', url: (q) => `https://kaspi.kz/shop/search/?text=${enc(q)}` },
  { id: 'satu', name: 'Satu.kz', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, popular: true, deliveryBase: [1, 4], deliveryMethod: 'Курьер / ТК по РК', note: 'Поставщики и стройбазы по всем городам РК', url: (q) => `https://satu.kz/search?search_term=${enc(q)}` },
  { id: 'm12', name: '12 Месяцев', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, popular: true, deliveryBase: [1, 3], deliveryMethod: 'Доставка со склада / самовывоз', note: 'Строительный гипермаркет РК: плитка, цемент, двери', url: (q) => `https://12m.kz/search/?q=${enc(q)}` },
  { id: 'komfort', name: 'Комфорт', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [1, 3], deliveryMethod: 'Курьер / самовывоз в городах РК', note: 'Стройматериалы, сантехника, краски, декор', url: (q) => `https://komfort.kz/search/?q=${enc(q)}` },
  { id: 'leroy_kz', name: 'Леруа Мерлен KZ', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [1, 3], deliveryMethod: 'Доставка / самовывоз', note: 'Всё для ремонта, стройки и дома в РК', url: (q) => `https://leroymerlin.kz/search/?q=${enc(q)}` },
  { id: 'wb_kz', name: 'Wildberries KZ', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, popular: true, deliveryBase: [2, 5], deliveryMethod: 'Пункты выдачи WB по всему РК', note: 'Фурнитура, инструмент, сантехника, декор', url: (q) => `https://www.wildberries.kz/catalog/0/search.aspx?search=${enc(q)}` },
  { id: 'ozon_kz', name: 'Ozon KZ', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, popular: true, deliveryBase: [3, 7], deliveryMethod: 'ПВЗ Ozon / курьер в РК', note: 'Большой выбор стройтоваров и фурнитуры', url: (q) => `https://www.ozon.kz/search/?text=${enc(q)}` },
  { id: 'technodom', name: 'Технодом', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [1, 3], deliveryMethod: 'Курьер / самовывоз', note: 'Электроинструмент, техника, сантехника', url: (q) => `https://www.technodom.kz/search?text=${enc(q)}` },
  { id: 'mechta', name: 'Мечта', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [1, 3], deliveryMethod: 'Сеть магазинов по РК', note: 'Инструмент, климатическая техника, освещение', url: (q) => `https://www.mechta.kz/search/?q=${enc(q)}` },
  { id: 'sulpak', name: 'Sulpak', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [1, 3], deliveryMethod: 'Курьер / магазины РК', note: 'Инструмент, бойлеры, сантехника', url: (q) => `https://www.sulpak.kz/Search?q=${enc(q)}` },
  { id: 'flip_kz', name: 'Flip.kz', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [2, 5], deliveryMethod: 'ПВЗ Flip / курьер', note: 'Товары для дома, ремонта и сада по РК', url: (q) => `https://www.flip.kz/search?search=${enc(q)}` },
  { id: 'olx_kz', name: 'OLX.kz Стройка', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, deliveryBase: [1, 2], deliveryMethod: 'Самовывоз / доставка продавца', note: 'Объявления стройбаз и частных поставщиков РК', url: (q) => `https://www.olx.kz/list/q-${enc(q)}/` },

  // ── Китай (7 площадок) ──
  { id: 'ali', name: 'AliExpress', region: 'cn', flag: '🇨🇳', lang: 'en', popular: true, deliveryBase: [12, 25], deliveryMethod: 'Авиапочта / Cainiao / Казпочта', note: 'Фурнитура, краны, LED, инструмент с доставкой в РК', url: (q) => `https://www.aliexpress.com/w/wholesale-${enc(q)}.html` },
  { id: 'temu', name: 'Temu', region: 'cn', flag: '🇨🇳', lang: 'en', popular: true, deliveryBase: [10, 18], deliveryMethod: 'Авиадоставка в ПВЗ / курьер', note: 'Низкие цены на ручки, крепёж, сантехнику, инструмент', url: (q) => `https://www.temu.com/search_result.html?search_key=${enc(q)}` },
  { id: 'alibaba', name: 'Alibaba', region: 'cn', flag: '🇨🇳', lang: 'en', deliveryBase: [18, 35], deliveryMethod: 'Карго / ЖД / авто через Хоргос', note: 'Опт напрямую с заводов Китая, контейнеры', url: (q) => `https://www.alibaba.com/trade/search?SearchText=${enc(q)}` },
  { id: 'mic', name: 'Made-in-China', region: 'cn', flag: '🇨🇳', lang: 'en', deliveryBase: [20, 38], deliveryMethod: 'Карго / контейнерная доставка', note: 'Производители стройматериалов и оборудования', url: (q) => `https://www.made-in-china.com/multi-search/${enc(q)}/F1/1.html` },
  { id: 'c1688', name: '1688', region: 'cn', flag: '🇨🇳', lang: 'zh', deliveryBase: [12, 22], deliveryMethod: 'Карго через Хоргос / Алматы', note: 'Внутренний опт Китая (поиск переводится на китайский)', url: (q) => `https://s.1688.com/selloffer/offer_search.htm?keywords=${enc(q)}` },
  { id: 'dhgate', name: 'DHgate', region: 'cn', flag: '🇨🇳', lang: 'en', deliveryBase: [14, 28], deliveryMethod: 'Авиа / экспресс-почта', note: 'Мелкий опт и розница с доставкой', url: (q) => `https://www.dhgate.com/wholesale/search.do?act=search&searchkey=${enc(q)}` },
  { id: 'banggood', name: 'Banggood', region: 'cn', flag: '🇨🇳', lang: 'en', deliveryBase: [14, 26], deliveryMethod: 'Авиапочта в РК', note: 'Электроинструмент, лазерные уровни, умный дом', url: (q) => `https://www.banggood.com/search/${enc(q)}.html` },

  // ── Россия (8 площадок) ──
  { id: 'wb_ru', name: 'Wildberries RU', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [4, 8], deliveryMethod: 'Трансграничная доставка WB', note: 'Широкий каталог товаров с доставкой в РК', url: (q) => `https://www.wildberries.ru/catalog/0/search.aspx?search=${enc(q)}` },
  { id: 'ozon_ru', name: 'Ozon RU', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [5, 10], deliveryMethod: 'Ozon Global / ПВЗ', note: 'Стройматериалы, сантехника, инструмент', url: (q) => `https://www.ozon.ru/search/?text=${enc(q)}` },
  { id: 'ya_market', name: 'Яндекс Маркет', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [5, 10], deliveryMethod: 'ТК / сравнение магазинов РФ', note: 'Сравнение цен и отзывов по магазинам', url: (q) => `https://market.yandex.ru/search?text=${enc(q)}` },
  { id: 'lemana', name: 'Лемана ПРО', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [5, 12], deliveryMethod: 'ТК (СДЭК / КИТ / ПЭК)', note: 'Бывший Леруа Мерлен: всё для стройки', url: (q) => `https://lemanapro.ru/search/?q=${enc(q)}` },
  { id: 'petrovich', name: 'Петрович', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [5, 12], deliveryMethod: 'Транспортная компания', note: 'Крупная стройбаза: смеси, металл, пиломатериал', url: (q) => `https://petrovich.ru/search/?q=${enc(q)}` },
  { id: 'vseinstr', name: 'ВсеИнструменты', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [4, 9], deliveryMethod: 'СДЭК / ТК в РК', note: 'Профессиональный инструмент, крепёж, оснастка', url: (q) => `https://www.vseinstrumenti.ru/search/?what=${enc(q)}` },
  { id: 'maxidom', name: 'Максидом', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [6, 12], deliveryMethod: 'Транспортная компания', note: 'Отделка, плитка, двери, электрика', url: (q) => `https://www.maxidom.ru/search/catalog/?q=${enc(q)}` },
  { id: 'sdvor', name: 'Строительный Двор', region: 'ru', flag: '🇷🇺', lang: 'ru', deliveryBase: [4, 9], deliveryMethod: 'Автодоставка / ТК', note: 'Общестрой, цемент, утеплитель, кровля', url: (q) => `https://www.sdvor.com/search/?text=${enc(q)}` },

  // ── Турция (3 площадки) ──
  { id: 'trendyol', name: 'Trendyol', region: 'tr', flag: '🇹🇷', lang: 'tr', deliveryBase: [7, 14], deliveryMethod: 'Авиадоставка в РК', note: 'Турция: сантехника, декор, фурнитура (прямая доставка в РК)', url: (q) => `https://www.trendyol.com/sr?q=${enc(q)}` },
  { id: 'hepsiburada', name: 'Hepsiburada', region: 'tr', flag: '🇹🇷', lang: 'tr', deliveryBase: [8, 16], deliveryMethod: 'Карго / авиа из Турции', note: 'Крупнейший маркетплейс Турции', url: (q) => `https://www.hepsiburada.com/ara?q=${enc(q)}` },
  { id: 'koctas', name: 'Koçtaş', region: 'tr', flag: '🇹🇷', lang: 'tr', deliveryBase: [10, 18], deliveryMethod: 'Карго из Турции', note: 'Турецкий строительный гипермаркет: плитка, краны, двери', url: (q) => `https://www.koctas.com.tr/search/?text=${enc(q)}` },

  // ── Европа (7 площадок) ──
  { id: 'obi', name: 'OBI', region: 'eu', flag: '🇩🇪', lang: 'de', deliveryBase: [12, 22], deliveryMethod: 'Сборный груз / форвардер EU', note: 'Германия, строительный гипермаркет', url: (q) => `https://www.obi.de/search/${enc(q)}/` },
  { id: 'bauhaus', name: 'Bauhaus', region: 'eu', flag: '🇩🇪', lang: 'de', deliveryBase: [12, 22], deliveryMethod: 'Сборный груз / форвардер EU', note: 'Германия, профессиональный инструмент и материалы', url: (q) => `https://www.bauhaus.info/suche/produkte?text=${enc(q)}` },
  { id: 'hornbach', name: 'Hornbach', region: 'eu', flag: '🇩🇪', lang: 'de', deliveryBase: [12, 24], deliveryMethod: 'Сборный груз / форвардер EU', note: 'Германия, стройматериалы и сантехника', url: (q) => `https://www.hornbach.de/s/${enc(q)}` },
  { id: 'amazon_de', name: 'Amazon DE', region: 'eu', flag: '🇩🇪', lang: 'de', deliveryBase: [10, 20], deliveryMethod: 'DHL / форвардер в РК', note: 'Европейские бренды: Grohe, Bosch, Knauf', url: (q) => `https://www.amazon.de/s?k=${enc(q)}` },
  { id: 'leroy_fr', name: 'Leroy Merlin FR', region: 'eu', flag: '🇫🇷', lang: 'fr', deliveryBase: [14, 25], deliveryMethod: 'Форвардер из Франции', note: 'Франция, отделка, плитка и сантехника', url: (q) => `https://www.leroymerlin.fr/produits/recherche.html?q=${enc(q)}` },
  { id: 'manomano', name: 'ManoMano', region: 'eu', flag: '🇫🇷', lang: 'fr', deliveryBase: [14, 24], deliveryMethod: 'Форвардер из Европы', note: 'Европейский маркетплейс стройки и ремонта', url: (q) => `https://www.manomano.fr/recherche/${enc(q)}` },
  { id: 'diy_uk', name: 'B&Q (UK)', region: 'eu', flag: '🇬🇧', lang: 'en', deliveryBase: [14, 26], deliveryMethod: 'Форвардер из Великобритании', note: 'Великобритания, стройка, двери и фурнитура', url: (q) => `https://www.diy.com/search?term=${enc(q)}` },

  // ── США (5 площадок) ──
  { id: 'amazon', name: 'Amazon US', region: 'us', flag: '🇺🇸', lang: 'en', deliveryBase: [12, 24], deliveryMethod: 'Авиа / форвардер из США', note: 'Крупнейший выбор в мире, брендовый инструмент', url: (q) => `https://www.amazon.com/s?k=${enc(q)}` },
  { id: 'homedepot', name: 'Home Depot', region: 'us', flag: '🇺🇸', lang: 'en', deliveryBase: [14, 28], deliveryMethod: 'Форвардер из США', note: 'Стройматериалы, двери, краны, инструмент №1 в США', url: (q) => `https://www.homedepot.com/s/${enc(q)}` },
  { id: 'lowes', name: "Lowe's", region: 'us', flag: '🇺🇸', lang: 'en', deliveryBase: [14, 28], deliveryMethod: 'Форвардер из США', note: 'Отделка, сантехника, фурнитура, двери', url: (q) => `https://www.lowes.com/search?searchTerm=${enc(q)}` },
  { id: 'ebay', name: 'eBay', region: 'us', flag: '🇺🇸', lang: 'en', deliveryBase: [14, 30], deliveryMethod: 'Международная почта / форвардер', note: 'Редкие комплектующие, новое и б/у', url: (q) => `https://www.ebay.com/sch/i.html?_nkw=${enc(q)}` },
  { id: 'wayfair', name: 'Wayfair', region: 'us', flag: '🇺🇸', lang: 'en', deliveryBase: [16, 30], deliveryMethod: 'Форвардер из США', note: 'Освещение, сантехника, интерьер и фурнитура', url: (q) => `https://www.wayfair.com/keyword.php?keyword=${enc(q)}` },

  // ── Другие страны (7 площадок) ──
  { id: 'hd_ca', name: 'Home Depot CA', region: 'other', flag: '🇨🇦', lang: 'en', deliveryBase: [15, 28], deliveryMethod: 'Авиа / форвардер из Канады', note: 'Канада, стройматериалы и инструмент', url: (q) => `https://www.homedepot.ca/search?q=${enc(q)}` },
  { id: 'amazon_ca', name: 'Amazon CA', region: 'other', flag: '🇨🇦', lang: 'en', deliveryBase: [14, 26], deliveryMethod: 'Авиа / форвардер из Канады', note: 'Канада, широкий ассортимент', url: (q) => `https://www.amazon.ca/s?k=${enc(q)}` },
  { id: 'rakuten', name: 'Rakuten', region: 'other', flag: '🇯🇵', lang: 'ja', deliveryBase: [14, 26], deliveryMethod: 'EMS / форвардер из Японии', note: 'Япония, премиум-инструмент и сантехника', url: (q) => `https://search.rakuten.co.jp/search/mall/${enc(q)}/` },
  { id: 'amazon_jp', name: 'Amazon JP', region: 'other', flag: '🇯🇵', lang: 'ja', deliveryBase: [12, 24], deliveryMethod: 'DHL / форвардер из Японии', note: 'Япония, Makita, TOTO, инструмент', url: (q) => `https://www.amazon.co.jp/s?k=${enc(q)}` },
  { id: 'onliner', name: 'Onliner', region: 'other', flag: '🇧🇾', lang: 'ru', deliveryBase: [6, 12], deliveryMethod: 'ТК из Беларуси в РК', note: 'Беларусь, каталог стройтоваров с ценами', url: (q) => `https://catalog.onliner.by/search?query=${enc(q)}` },
  { id: 'wb_by', name: 'Wildberries BY', region: 'other', flag: '🇧🇾', lang: 'ru', deliveryBase: [5, 10], deliveryMethod: 'Трансграничная доставка WB', note: 'Беларусь, товары для ремонта', url: (q) => `https://www.wildberries.by/catalog/0/search.aspx?search=${enc(q)}` },
  { id: 'uzum', name: 'Uzum Market', region: 'other', flag: '🇺🇿', lang: 'ru', deliveryBase: [4, 9], deliveryMethod: 'Доставка из Узбекистана / ТК', note: 'Узбекистан, стройтовары и хозтовары', url: (q) => `https://uzum.uz/ru/search?query=${enc(q)}` },
];

// Категории для быстрого отбора карточек материалов
export const WORLD_CATEGORIES = [
  { id: 'all', label: 'Все материалы', icon: '📦' },
  { id: 'hardware', label: 'Двери и фурнитура', icon: '🚪' },
  { id: 'plumbing', label: 'Сантехника и краны', icon: '🚰' },
  { id: 'flooring', label: 'Плитка и полы', icon: '🧱' },
  { id: 'cement', label: 'Цемент и смеси', icon: '🏗️' },
  { id: 'electric', label: 'Электрика и свет', icon: '⚡' },
  { id: 'tools', label: 'Инструмент', icon: '🔧' },
  { id: 'paint', label: 'Краски и отделка', icon: '🎨' },
  { id: 'heating', label: 'Отопление и трубы', icon: '🔥' },
  { id: 'metal', label: 'Металл и крепёж', icon: '🔩' },
  { id: 'insulation', label: 'Кровля и изоляция', icon: '🏠' },
];

// Частые материалы + переводы на языки всех площадок (ru, en, de, fr, tr, ja, zh)
// Также используется для готовых карточек быстрого заказа, когда поиск ещё пустой.
export const MATERIAL_QUERIES = [
  { id: 'door_handle', cat: 'hardware', img: '/images/products/fasteners.jpg', priceKzt: 6500, unit: 'компл.', ru: 'дверная ручка', en: 'door handle', de: 'türgriff', fr: 'poignée de porte', tr: 'kapı kolu', ja: 'ドアハンドル', zh: '门把手' },
  { id: 'door_lock', cat: 'hardware', img: '/images/products/fasteners.jpg', priceKzt: 8900, unit: 'шт', ru: 'замок дверной врезной', en: 'mortise door lock', de: 'einsteckschloss', fr: 'serrure à mortaiser', tr: 'gömme kapı kilidi', ja: '彫込錠', zh: '插芯门锁' },
  { id: 'door', cat: 'hardware', img: '/images/products/flooring.jpg', priceKzt: 48000, unit: 'шт', ru: 'дверь межкомнатная', en: 'interior door', de: 'innentür', fr: 'porte intérieure', tr: 'iç kapı', ja: '室内ドア', zh: '室内门' },
  { id: 'faucet', cat: 'plumbing', img: '/images/products/plumbing.jpg', priceKzt: 18500, unit: 'шт', ru: 'смеситель для кухни', en: 'kitchen faucet', de: 'küchenarmatur', fr: 'robinet de cuisine', tr: 'mutfak bataryası', ja: 'キッチン水栓', zh: '厨房龙头' },
  { id: 'ball_valve', cat: 'plumbing', img: '/images/products/water.jpg', priceKzt: 2800, unit: 'шт', ru: 'кран шаровой', en: 'ball valve', de: 'kugelhahn', fr: 'vanne à boisseau', tr: 'küresel vana', ja: 'ボールバルブ', zh: '球阀' },
  { id: 'shower', cat: 'plumbing', img: '/images/products/plumbing.jpg', priceKzt: 36000, unit: 'компл.', ru: 'душевая система', en: 'shower system', de: 'duschsystem', fr: 'colonne de douche', tr: 'duş sistemi', ja: 'シャワーシステム', zh: '花洒套装' },
  { id: 'toilet', cat: 'plumbing', img: '/images/products/plumbing.jpg', priceKzt: 54000, unit: 'шт', ru: 'унитаз', en: 'toilet', de: 'wc', fr: 'wc', tr: 'klozet', ja: 'トイレ', zh: '马桶' },
  { id: 'tile', cat: 'flooring', img: '/images/products/flooring.jpg', priceKzt: 6800, unit: 'м²', ru: 'плитка керамическая', en: 'ceramic tile', de: 'fliesen', fr: 'carrelage', tr: 'seramik karo', ja: 'タイル', zh: '瓷砖' },
  { id: 'porcelain', cat: 'flooring', img: '/images/products/flooring.jpg', priceKzt: 9500, unit: 'м²', ru: 'керамогранит', en: 'porcelain tile', de: 'feinsteinzeug', fr: 'grès cérame', tr: 'porselen seramik', ja: '磁器タイル', zh: '抛釉砖' },
  { id: 'laminate', cat: 'flooring', img: '/images/products/flooring.jpg', priceKzt: 5200, unit: 'м²', ru: 'ламинат', en: 'laminate flooring', de: 'laminat', fr: 'sol stratifié', tr: 'laminat parke', ja: 'フローリング', zh: '强化地板' },
  { id: 'cement', cat: 'cement', img: '/images/products/cement.jpg', priceKzt: 2450, unit: 'мешок 50 кг', ru: 'цемент', en: 'cement', de: 'zement', fr: 'ciment', tr: 'çimento', ja: 'セメント', zh: '水泥' },
  { id: 'tile_glue', cat: 'cement', img: '/images/products/cement.jpg', priceKzt: 2800, unit: 'мешок 25 кг', ru: 'клей для плитки', en: 'tile adhesive', de: 'fliesenkleber', fr: 'colle carrelage', tr: 'fayans yapıştırıcı', ja: 'タイル接着剤', zh: '瓷砖胶' },
  { id: 'plaster', cat: 'cement', img: '/images/products/cement.jpg', priceKzt: 2650, unit: 'мешок 30 кг', ru: 'штукатурка гипсовая', en: 'gypsum plaster', de: 'gipsputz', fr: 'plâtre', tr: 'alçı sıva', ja: '石膏プラスター', zh: '石膏粉刷' },
  { id: 'drywall', cat: 'paint', img: '/images/products/drywall.jpg', priceKzt: 2950, unit: 'лист', ru: 'гипсокартон', en: 'drywall sheet', de: 'gipskarton', fr: 'plaque de plâtre', tr: 'alçıpan', ja: '石膏ボード', zh: '石膏板' },
  { id: 'paint', cat: 'paint', img: '/images/products/paint.jpg', priceKzt: 14500, unit: 'ведро 10 л', ru: 'краска для стен', en: 'wall paint', de: 'wandfarbe', fr: 'peinture murale', tr: 'duvar boyası', ja: '壁用塗料', zh: '墙面漆' },
  { id: 'cable', cat: 'electric', img: '/images/products/electric_cables.jpg', priceKzt: 490, unit: 'м.п.', ru: 'кабель ВВГ', en: 'electrical cable', de: 'elektrokabel', fr: 'câble électrique', tr: 'elektrik kablosu', ja: '電線', zh: '电缆' },
  { id: 'socket', cat: 'electric', img: '/images/products/electric_switches.jpg', priceKzt: 1650, unit: 'шт', ru: 'розетка', en: 'wall socket', de: 'steckdose', fr: 'prise électrique', tr: 'priz', ja: 'コンセント', zh: '插座' },
  { id: 'led_panel', cat: 'electric', img: '/images/products/electric_switches.jpg', priceKzt: 3900, unit: 'шт', ru: 'светильник светодиодный', en: 'led ceiling light', de: 'led deckenleuchte', fr: 'plafonnier led', tr: 'led tavan lambası', ja: 'LEDシーリングライト', zh: 'LED吸顶灯' },
  { id: 'drill', cat: 'tools', img: '/images/products/tools.jpg', priceKzt: 42000, unit: 'шт', ru: 'перфоратор', en: 'rotary hammer', de: 'bohrhammer', fr: 'perforateur', tr: 'kırıcı delici', ja: 'ハンマードリル', zh: '电锤' },
  { id: 'screwdriver', cat: 'tools', img: '/images/products/tools.jpg', priceKzt: 29500, unit: 'шт', ru: 'шуруповёрт аккумуляторный', en: 'cordless drill driver', de: 'akkuschrauber', fr: 'perceuse visseuse', tr: 'akülü matkap', ja: '充電式ドリルドライバー', zh: '锂电钻' },
  { id: 'laser_level', cat: 'tools', img: '/images/products/tools.jpg', priceKzt: 24000, unit: 'шт', ru: 'лазерный уровень', en: 'laser level', de: 'linienlaser', fr: 'niveau laser', tr: 'lazer hizalama', ja: 'レーザー墨出し器', zh: '激光水平仪' },
  { id: 'radiator', cat: 'heating', img: '/images/products/heating.jpg', priceKzt: 38000, unit: 'шт', ru: 'радиатор отопления', en: 'heating radiator', de: 'heizkörper', fr: 'radiateur', tr: 'radyatör', ja: 'ラジエーター', zh: '暖气片' },
  { id: 'ppr_pipe', cat: 'heating', img: '/images/products/water.jpg', priceKzt: 650, unit: 'м.п.', ru: 'труба полипропиленовая', en: 'ppr water pipe', de: 'ppr rohr', fr: 'tuyau ppr', tr: 'ppr boru', ja: 'PPRパイプ', zh: 'PPR水管' },
  { id: 'screws', cat: 'metal', img: '/images/products/fasteners.jpg', priceKzt: 2200, unit: 'уп.', ru: 'саморезы', en: 'screws', de: 'schrauben', fr: 'vis', tr: 'vida', ja: 'ネジ', zh: '螺丝' },
  { id: 'profile', cat: 'metal', img: '/images/products/metal.jpg', priceKzt: 1450, unit: 'шт 3м', ru: 'профиль для гипсокартона', en: 'drywall metal stud', de: 'trockenbauprofil', fr: 'rail placo', tr: 'alçıpan profili', ja: '軽量鉄骨', zh: '轻钢龙骨' },
  { id: 'rebar', cat: 'metal', img: '/images/products/metal.jpg', priceKzt: 365000, unit: 'т', ru: 'арматура строительная', en: 'steel rebar', de: 'betonstahl', fr: 'fer à béton', tr: 'inşaat demiri', ja: '鉄筋', zh: '螺纹钢' },
  { id: 'insulation', cat: 'insulation', img: '/images/products/insulation.jpg', priceKzt: 11500, unit: 'уп.', ru: 'утеплитель минвата', en: 'mineral wool insulation', de: 'mineralwolle', fr: 'laine minérale', tr: 'taş yünü', ja: '断熱材', zh: '岩棉' },
  { id: 'roofing', cat: 'insulation', img: '/images/products/roofing.jpg', priceKzt: 3800, unit: 'м²', ru: 'профнастил кровельный', en: 'corrugated metal roof sheet', de: 'trapezblech dach', fr: 'tôle bac acier', tr: 'trapez sac', ja: '波板屋根', zh: '彩钢瓦' },
];

/** Запрос на языке площадки: точное или частичное совпадение материала переводится, иначе отдаём как есть */
export function queryFor(marketplace, text) {
  const t = String(text || '').trim();
  if (!t) return '';
  const lang = (marketplace && marketplace.lang) || 'ru';
  if (lang === 'ru') return t;
  const low = t.toLowerCase();
  const exact = MATERIAL_QUERIES.find((m) => m.ru === low || m.en === low || m.id === low);
  if (exact && exact[lang]) return exact[lang];
  // Частичное совпадение по ключевому слову (например «дверная ручка чёрная» → «door handle»)
  const partial = MATERIAL_QUERIES.find((m) => m.ru.length >= 4 && low.includes(m.ru));
  if (partial && partial[lang]) return partial[lang];
  if (low.includes('кран')) {
    const f = MATERIAL_QUERIES.find((m) => m.id === 'faucet');
    if (f && f[lang]) return f[lang];
  }
  if (low.includes('плитк')) {
    const f = MATERIAL_QUERIES.find((m) => m.id === 'tile');
    if (f && f[lang]) return f[lang];
  }
  return t;
}

/** Готовая ссылка на поиск площадки. Пустой запрос ссылки не даёт. */
export function searchUrl(marketplace, text) {
  const q = queryFor(marketplace, text);
  return q ? marketplace.url(q) : '';
}

/** Площадки выбранных стран; пустой список стран — все площадки */
export function marketplacesFor(regions) {
  const set = new Set(regions || []);
  return set.size ? MARKETPLACES.filter((m) => set.has(m.region)) : MARKETPLACES;
}

/** Склонение «день / дня / дней» */
function daysWord(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'день';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'дня';
  return 'дней';
}

/**
 * Расчёт ориентировочного срока доставки с площадки в выбранный город.
 * Учитывает совпадение страны площадки и города + удалённость города (main / regional / remote).
 */
export function estimateDelivery(marketplace, cityIdOrName) {
  const base = (marketplace && marketplace.deliveryBase) || [5, 14];
  const city = DELIVERY_CITIES.find((c) => c.id === cityIdOrName || c.name === cityIdOrName) || DELIVERY_CITIES[0];
  let [min, max] = base;

  const sameCountry = marketplace && marketplace.region === city.country;
  if (sameCountry) {
    // Локальная доставка внутри страны площадки
    if (marketplace.region !== 'kz') {
      min = 1;
      max = 3;
    }
    if (city.hub === 'regional') {
      min += 1;
      max += 2;
    } else if (city.hub === 'remote') {
      min += 2;
      max += 4;
    }
  } else {
    // Международная доставка
    if (marketplace && marketplace.region === 'kz' && city.country !== 'kz') {
      min = 5;
      max = 12;
    }
    if (city.hub === 'regional') {
      min += 1;
      max += 3;
    } else if (city.hub === 'remote') {
      min += 3;
      max += 5;
    }
  }

  const speed = max <= 4 ? 'fast' : max <= 10 ? 'medium' : 'slow';
  const icon = speed === 'fast' ? '⚡' : speed === 'medium' ? '🚚' : '✈️';
  return {
    min,
    max,
    speed,
    icon,
    label: `${min}–${max} ${daysWord(max)}`,
    method: (marketplace && marketplace.deliveryMethod) || 'Доставка площадки',
    cityName: city.name,
  };
}

/** Топ-площадки для быстрых кнопок «Заказать» прямо внутри карточки товара */
export function quickMarketplaces(regions) {
  const pool = marketplacesFor(regions);
  const preferred = pool.filter((m) => m.popular);
  return (preferred.length >= 4 ? preferred : pool).slice(0, 6);
}
