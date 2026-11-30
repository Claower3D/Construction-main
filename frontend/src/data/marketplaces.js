// Площадки, где можно купить стройматериалы. Для каждой — шаблон ссылки на её поиск.
// Собственной базы товаров площадок у нас нет и быть не может: AliExpress прямо запрещает
// собирать свой каталог в чужую базу, у Temu и Kaspi публичного API на чужие товары нет.
// Поэтому мы ведём покупателя прямо на поиск площадки — это законно и всегда свежие цены.
//
// Ссылки проверены 30.11.2026. Если площадка сменит адрес поиска, правится только строка здесь.

const enc = encodeURIComponent;

export const REGIONS = [
  ['kz', 'Казахстан', '🇰🇿'],
  ['cn', 'Китай', '🇨🇳'],
  ['ru', 'Россия', '🇷🇺'],
  ['eu', 'Европа', '🇪🇺'],
  ['us', 'США', '🇺🇸'],
  ['other', 'Другие страны', '🌍'],
];

// lang — на каком языке площадка ищет лучше всего: ей уходит перевод запроса, если он есть
export const MARKETPLACES = [
  // ── Казахстан ──
  { id: 'kaspi', name: 'Kaspi.kz', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, note: 'Доставка по Казахстану, рассрочка', url: (q) => `https://kaspi.kz/shop/search/?text=${enc(q)}` },
  { id: 'satu', name: 'Satu.kz', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, note: 'Поставщики по всем городам РК', url: (q) => `https://satu.kz/search?search_term=${enc(q)}` },
  { id: 'technodom', name: 'Технодом', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, note: 'Инструмент, техника, сантехника', url: (q) => `https://www.technodom.kz/search?text=${enc(q)}` },
  { id: 'mechta', name: 'Мечта', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, note: 'Сеть магазинов по РК', url: (q) => `https://www.mechta.kz/search/?q=${enc(q)}` },
  { id: 'wb_kz', name: 'Wildberries KZ', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, note: 'Пункты выдачи по всему Казахстану', url: (q) => `https://www.wildberries.kz/catalog/0/search.aspx?search=${enc(q)}` },
  { id: 'ozon_kz', name: 'Ozon KZ', region: 'kz', flag: '🇰🇿', lang: 'ru', local: true, note: 'Доставка в города РК', url: (q) => `https://www.ozon.kz/search/?text=${enc(q)}` },

  // ── Китай ──
  { id: 'ali', name: 'AliExpress', region: 'cn', flag: '🇨🇳', lang: 'en', note: 'Доставка в РК, сроки видны в карточке', url: (q) => `https://www.aliexpress.com/w/wholesale-${enc(q)}.html` },
  { id: 'temu', name: 'Temu', region: 'cn', flag: '🇨🇳', lang: 'en', note: 'Мелкие партии, долгая доставка', url: (q) => `https://www.temu.com/search_result.html?search_key=${enc(q)}` },
  { id: 'alibaba', name: 'Alibaba', region: 'cn', flag: '🇨🇳', lang: 'en', note: 'Опт от производителя, контейнеры', url: (q) => `https://www.alibaba.com/trade/search?SearchText=${enc(q)}` },
  { id: 'mic', name: 'Made-in-China', region: 'cn', flag: '🇨🇳', lang: 'en', note: 'Заводы напрямую, опт', url: (q) => `https://www.made-in-china.com/multi-search/${enc(q)}/F1/1.html` },
  { id: 'c1688', name: '1688', region: 'cn', flag: '🇨🇳', lang: 'zh', note: 'Внутренний опт Китая, только по-китайски', url: (q) => `https://s.1688.com/selloffer/offer_search.htm?keywords=${enc(q)}` },
  { id: 'dhgate', name: 'DHgate', region: 'cn', flag: '🇨🇳', lang: 'en', note: 'Опт и розница с доставкой', url: (q) => `https://www.dhgate.com/wholesale/search.do?act=search&searchkey=${enc(q)}` },

  // ── Россия ──
  { id: 'wb_ru', name: 'Wildberries', region: 'ru', flag: '🇷🇺', lang: 'ru', note: 'Доставка в РК через границу', url: (q) => `https://www.wildberries.ru/catalog/0/search.aspx?search=${enc(q)}` },
  { id: 'ozon_ru', name: 'Ozon', region: 'ru', flag: '🇷🇺', lang: 'ru', note: 'Часть товаров везут в РК', url: (q) => `https://www.ozon.ru/search/?text=${enc(q)}` },
  { id: 'ya_market', name: 'Яндекс Маркет', region: 'ru', flag: '🇷🇺', lang: 'ru', note: 'Сравнение цен по магазинам', url: (q) => `https://market.yandex.ru/search?text=${enc(q)}` },
  { id: 'lemana', name: 'Лемана ПРО', region: 'ru', flag: '🇷🇺', lang: 'ru', note: 'Бывший Леруа Мерлен: всё для стройки', url: (q) => `https://lemanapro.ru/search/?q=${enc(q)}` },
  { id: 'petrovich', name: 'Петрович', region: 'ru', flag: '🇷🇺', lang: 'ru', note: 'Стройбаза: смеси, металл, пиломатериал', url: (q) => `https://petrovich.ru/search/?q=${enc(q)}` },
  { id: 'vseinstr', name: 'ВсеИнструменты', region: 'ru', flag: '🇷🇺', lang: 'ru', note: 'Инструмент и оснастка', url: (q) => `https://www.vseinstrumenti.ru/search/?what=${enc(q)}` },

  // ── Европа ──
  { id: 'obi', name: 'OBI', region: 'eu', flag: '🇩🇪', lang: 'de', note: 'Германия, строительный гипермаркет', url: (q) => `https://www.obi.de/search/${enc(q)}/` },
  { id: 'bauhaus', name: 'Bauhaus', region: 'eu', flag: '🇩🇪', lang: 'de', note: 'Германия, профессиональный инструмент', url: (q) => `https://www.bauhaus.info/suche/produkte?text=${enc(q)}` },
  { id: 'amazon_de', name: 'Amazon DE', region: 'eu', flag: '🇩🇪', lang: 'de', note: 'Доставка в РК не на все товары', url: (q) => `https://www.amazon.de/s?k=${enc(q)}` },
  { id: 'leroy_fr', name: 'Leroy Merlin FR', region: 'eu', flag: '🇫🇷', lang: 'fr', note: 'Франция, отделка и сантехника', url: (q) => `https://www.leroymerlin.fr/produits/recherche.html?q=${enc(q)}` },
  { id: 'manomano', name: 'ManoMano', region: 'eu', flag: '🇫🇷', lang: 'fr', note: 'Франция, стройка и сад', url: (q) => `https://www.manomano.fr/recherche/${enc(q)}` },

  // ── США ──
  { id: 'amazon', name: 'Amazon', region: 'us', flag: '🇺🇸', lang: 'en', note: 'Крупнейший выбор, доставка платная', url: (q) => `https://www.amazon.com/s?k=${enc(q)}` },
  { id: 'homedepot', name: 'Home Depot', region: 'us', flag: '🇺🇸', lang: 'en', note: 'Стройматериалы и инструмент', url: (q) => `https://www.homedepot.com/s/${enc(q)}` },
  { id: 'lowes', name: "Lowe's", region: 'us', flag: '🇺🇸', lang: 'en', note: 'Отделка, сантехника, двери', url: (q) => `https://www.lowes.com/search?searchTerm=${enc(q)}` },
  { id: 'ebay', name: 'eBay', region: 'us', flag: '🇺🇸', lang: 'en', note: 'Новое и бывшее в употреблении', url: (q) => `https://www.ebay.com/sch/i.html?_nkw=${enc(q)}` },

  // ── Другие страны ──
  { id: 'hd_ca', name: 'Home Depot CA', region: 'other', flag: '🇨🇦', lang: 'en', note: 'Канада', url: (q) => `https://www.homedepot.ca/search?q=${enc(q)}` },
  { id: 'amazon_ca', name: 'Amazon CA', region: 'other', flag: '🇨🇦', lang: 'en', note: 'Канада', url: (q) => `https://www.amazon.ca/s?k=${enc(q)}` },
  { id: 'rakuten', name: 'Rakuten', region: 'other', flag: '🇯🇵', lang: 'ja', note: 'Япония, нужен посредник', url: (q) => `https://search.rakuten.co.jp/search/mall/${enc(q)}/` },
  { id: 'amazon_jp', name: 'Amazon JP', region: 'other', flag: '🇯🇵', lang: 'ja', note: 'Япония, инструмент и сантехника', url: (q) => `https://www.amazon.co.jp/s?k=${enc(q)}` },
  { id: 'onliner', name: 'Onliner', region: 'other', flag: '🇧🇾', lang: 'ru', note: 'Беларусь, каталог с ценами', url: (q) => `https://catalog.onliner.by/search?query=${enc(q)}` },
  { id: 'wb_by', name: 'Wildberries BY', region: 'other', flag: '🇧🇾', lang: 'ru', note: 'Беларусь', url: (q) => `https://www.wildberries.by/catalog/0/search.aspx?search=${enc(q)}` },
  { id: 'uzum', name: 'Uzum', region: 'other', flag: '🇺🇿', lang: 'ru', note: 'Узбекистан', url: (q) => `https://uzum.uz/ru/search?query=${enc(q)}` },
  { id: 'trendyol', name: 'Trendyol', region: 'other', flag: '🇹🇷', lang: 'tr', note: 'Турция, доставка в РК', url: (q) => `https://www.trendyol.com/sr?q=${enc(q)}` },
  { id: 'hepsiburada', name: 'Hepsiburada', region: 'other', flag: '🇹🇷', lang: 'tr', note: 'Турция', url: (q) => `https://www.hepsiburada.com/ara?q=${enc(q)}` },
];

// Частые материалы. Перевод нужен, чтобы на зарубежной площадке искалось по-человечески:
// «дверная ручка» на Home Depot не найдётся, «door handle» найдётся.
export const MATERIAL_QUERIES = [
  { id: 'door_handle', ru: 'дверная ручка', en: 'door handle', de: 'türgriff', fr: 'poignée de porte', tr: 'kapı kolu', ja: 'ドアハンドル', zh: '门把手' },
  { id: 'faucet', ru: 'смеситель для кухни', en: 'kitchen faucet', de: 'küchenarmatur', fr: 'robinet de cuisine', tr: 'mutfak bataryası', ja: 'キッチン水栓', zh: '厨房龙头' },
  { id: 'tile', ru: 'плитка керамическая', en: 'ceramic tile', de: 'fliesen', fr: 'carrelage', tr: 'seramik karo', ja: 'タイル', zh: '瓷砖' },
  { id: 'cement', ru: 'цемент', en: 'cement', de: 'zement', fr: 'ciment', tr: 'çimento', ja: 'セメント', zh: '水泥' },
  { id: 'paint', ru: 'краска для стен', en: 'wall paint', de: 'wandfarbe', fr: 'peinture murale', tr: 'duvar boyası', ja: '壁用塗料', zh: '墙面漆' },
  { id: 'laminate', ru: 'ламинат', en: 'laminate flooring', de: 'laminat', fr: 'sol stratifié', tr: 'laminat parke', ja: 'フローリング', zh: '强化地板' },
  { id: 'drywall', ru: 'гипсокартон', en: 'drywall sheet', de: 'gipskarton', fr: 'plaque de plâtre', tr: 'alçıpan', ja: '石膏ボード', zh: '石膏板' },
  { id: 'cable', ru: 'кабель ВВГ', en: 'electrical cable', de: 'elektrokabel', fr: 'câble électrique', tr: 'elektrik kablosu', ja: '電線', zh: '电缆' },
  { id: 'socket', ru: 'розетка', en: 'wall socket', de: 'steckdose', fr: 'prise électrique', tr: 'priz', ja: 'コンセント', zh: '插座' },
  { id: 'insulation', ru: 'утеплитель минвата', en: 'mineral wool insulation', de: 'mineralwolle', fr: 'laine minérale', tr: 'taş yünü', ja: '断熱材', zh: '岩棉' },
  { id: 'door', ru: 'дверь межкомнатная', en: 'interior door', de: 'innentür', fr: 'porte intérieure', tr: 'iç kapı', ja: '室内ドア', zh: '室内门' },
  { id: 'toilet', ru: 'унитаз', en: 'toilet', de: 'wc', fr: 'wc', tr: 'klozet', ja: 'トイレ', zh: '马桶' },
  { id: 'radiator', ru: 'радиатор отопления', en: 'heating radiator', de: 'heizkörper', fr: 'radiateur', tr: 'radyatör', ja: 'ラジエーター', zh: '暖气片' },
  { id: 'screws', ru: 'саморезы', en: 'screws', de: 'schrauben', fr: 'vis', tr: 'vida', ja: 'ネジ', zh: '螺丝' },
  { id: 'drill', ru: 'перфоратор', en: 'rotary hammer', de: 'bohrhammer', fr: 'perforateur', tr: 'kırıcı delici', ja: 'ハンマードリル', zh: '电锤' },
  { id: 'profile', ru: 'профиль для гипсокартона', en: 'drywall metal stud', de: 'trockenbauprofil', fr: 'rail placo', tr: 'alçıpan profili', ja: '軽量鉄骨', zh: '轻钢龙骨' },
];

/** Запрос на языке площадки: для частого материала берём перевод, иначе отдаём как есть */
export function queryFor(marketplace, text) {
  const t = String(text || '').trim();
  if (!t) return '';
  const lang = (marketplace && marketplace.lang) || 'ru';
  if (lang === 'ru') return t;
  const low = t.toLowerCase();
  const hit = MATERIAL_QUERIES.find((m) => m.ru === low || m.en === low || m.id === low);
  return (hit && hit[lang]) || t;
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
