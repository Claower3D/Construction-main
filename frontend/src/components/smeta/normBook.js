// Книга сметчика: нормы расхода по техкартам и все цены QazGost одной книгой Excel.
// Листы собираются чистой функцией (проверяется в normBook.test.js), файл пишет SheetJS.

const KIND = { work: 'работа', material: 'материал', equipment: 'техника' };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Разбор CSV с «;» и кавычками (как отдаёт сервер). Возвращает массив строк-массивов. */
export function parseCsv(text, sep = ';') {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Разделы маркетплейса материалов (как на витрине)
const MARKET_CATEGORY = {
  zhbi: 'Канализация, ЖБИ', cement: 'Цемент и смеси', blocks: 'Кирпич и блоки', metal: 'Арматура и металл', bulk: 'Песок, щебень, бетон',
  insulation: 'Утепление', roofing: 'Кровля и фасад', drywall: 'Гипсокартон', electric: 'Электрика', plumbing: 'Сантехника', sewer: 'Трубы и дренаж',
  water: 'Водоснабжение', heating: 'Отопление', tools: 'Инструменты', fasteners: 'Крепёж и метизы', paint: 'ЛКМ и краски', flooring: 'Напольные покрытия',
};

/**
 * Строки маркетплейса для книги. market = { goods: товары витрины, offers: предложения поставщиков
 * с сервера, equipment: техника в аренду }. Телефоны и госномера в книгу не идут.
 */
export function marketRows(market = {}) {
  const goods = [['Код', 'Наименование', 'Раздел', 'Ед.', 'Цена, ₸', 'Оптовая цена, ₸', 'Опт: условие', 'Город', 'Поставщик', 'ГОСТ', 'В наличии', 'Откуда', 'Код в базе цен', 'Новая цена', 'Комментарий']];
  const seen = new Set();
  (market.goods || []).forEach((g) => {
    if (!g || seen.has(String(g.id))) return; // одна позиция — одна строка
    seen.add(String(g.id));
    goods.push([String(g.id), g.title || '', MARKET_CATEGORY[g.category] || g.category || '', g.unit || '', num(g.price), '', g.wholesaleNote || '', g.city || '',
      g.supplier || '', g.gost || '', g.inStock === undefined ? '' : num(g.inStock), 'Каталог маркетплейса', '', '', '']);
  });
  (market.offers || []).forEach((o) => {
    if (!o) return;
    goods.push([String(o.id), o.name || '', o.category || '', o.unit || '', num(o.price), o.wholesalePrice > 0 ? num(o.wholesalePrice) : '',
      o.wholesaleFrom > 0 ? `от ${num(o.wholesaleFrom)} ${o.unit || ''}`.trim() : '', o.city || '', o.supplierName || '', o.gost || '', num(o.stock),
      'Предложение поставщика', o.priceCode || '', '', '']);
  });
  const equipment = [['Код', 'Техника', 'Раздел', 'Цена за смену, ₸', 'Цена за час, ₸', 'Город', 'Владелец', 'Характеристика', 'С оператором', 'Доставка', 'Новая цена', 'Комментарий']];
  (market.equipment || []).forEach((e) => {
    if (!e) return;
    equipment.push([String(e.id), e.name || '', e.category || '', num(e.pricePerDay), e.pricePerHour > 0 ? num(e.pricePerHour) : '', e.city || '', e.ownerName || '',
      e.capacity || '', e.withOperator ? 'да' : 'нет', e.delivery ? 'да' : 'нет', '', '']);
  });
  return { goods, equipment };
}

const paramText = (p) => {
  if (p.options?.length) return p.options.map((o) => `${o.label}${o.value === p.default ? ' (по умолчанию)' : ''}`).join(' / ');
  return `по умолчанию ${p.default}${p.unit ? ` ${p.unit}` : ''}, от ${p.min} до ${p.max}`;
};

/**
 * Листы книги сметчика. book — ответ /api/v1/estimate/normbook, baseRows — строки большой базы
 * цен (первая — заголовок) или null, market — товары и техника маркетплейса или null. Возвращает [{ name, rows, widths, filter }].
 */
export function normBookSheets(book, baseRows = null, date = new Date(), market = null) {
  const mk = market ? marketRows(market) : null;
  const ref = book.ref || {};
  const refText = `площадь ${ref.area} м², периметр ${ref.perimeter} м, высота ${ref.height} м, дверей ${ref.doors}, окон ${ref.windows}`;
  const rates = book.rates || [];
  const maps = book.maps || [];
  const lines = maps.reduce((n, m) => n + (m.lines || []).length, 0);

  const guide = [
    ['Сметные нормы и цены QazGost'],
    [`Выгрузка от ${date.toLocaleDateString('ru-RU')}. Цены на ${book.priceDate}, базовый город — ${book.baseCity} (коэффициент 1,00), без НДС.`],
    [],
    ['Лист', 'Что в нём', 'Что заполняет сметчик'],
    ['Расценки', `Все ${rates.length} расценок, по которым считается смета: работы, материалы, техника — с источником цены.`, 'Последние графы: «Новая цена», «Источник новой цены», «Комментарий».'],
    ['Нормы', `Все ${lines} норм расхода по ${maps.length} видам работ: что нужно, сколько и почему.`, 'Последние графы: «Норма сметчика на 1 м²», «Основание», «Комментарий».'],
    ['Параметры', 'От чего зависит расчёт в каждом виде работ и какие значения стоят по умолчанию.', '—'],
    ['Этапы', 'Порядок этапов в каждом виде работ и технологические перерывы (сохнет стяжка, набирает прочность бетон).', '—'],
    ['Варианты', 'Чем отличаются «эконом», «стандарт» и «премиум» в каждом виде работ и какие допущения приняты.', '—'],
    ['Комплексы', 'Готовые наборы видов работ (ремонт квартиры, дом под ключ) и параметры, которые они задают сами.', '—'],
    ['Регионы', 'Коэффициенты городов к ценам базового города.', 'Графа «Новый коэффициент».'],
    ...(mk ? [['Маркет товары', `Все ${mk.goods.length - 1} товаров нашего маркетплейса: витрина и предложения поставщиков — с ценой, оптом, поставщиком и городом.`, 'Графы «Новая цена» и «Комментарий».'],
      ['Маркет техника', `Техника в аренду на маркетплейсе: ${mk.equipment.length - 1} позиций с ценой за смену и за час.`, 'Графы «Новая цена» и «Комментарий».']] : []),
    ...(baseRows ? [['База цен', `Большая база: ${baseRows.length - 1} позиций работ, материалов и техники.`, 'Графы «Новая цена» и «Комментарий сметчика».']] : []),
    [],
    ['Как читать нормы'],
    [`Нормы в расчёте заданы формулами от размеров объекта, поэтому здесь они показаны на эталоне: ${refText}.`],
    ['«Объём на эталон» — сколько выходит на такой объект. «На 1 м²» — тот же объём, делённый на площадь эталона. «Как посчитано» — формула словами.'],
    ['«Сценарии» — в каких вариантах сметы строка есть. «Условие» — при каком выборе в параметрах строка появляется; пусто — всегда.'],
    ['Строки «оценка» в расценках — цена без открытого прайса: их проверяют в первую очередь.'],
    [],
    ...(book.method ? [['Методика'], [book.method], []] : []),
    ['Как вернуть правки'],
    ['Заполните последние графы листов и пришлите файл обратно — код в первой графе не меняйте, по нему правка находит свою строку.'],
  ];

  const rateRows = [['Код', 'Наименование', 'Ед.', 'Вид', 'Цена, ₸', 'Фасовка', 'Сценарий', 'Цена подтверждена', 'Источник', 'Ссылка', 'Примечание', 'Новая цена', 'Источник новой цены', 'Комментарий']];
  rates.forEach((r) => rateRows.push([r.key, r.name, r.unit, KIND[r.kind] || r.kind, num(r.price), r.pack ? num(r.pack) : '', r.tier || '',
    r.verified ? 'да' : 'оценка', r.source || '', r.url || '', r.note || '', '', '', '']));

  const normRows = [['Вид работ', 'Этап', 'Код расценки', 'Наименование', 'Вид', 'Ед.', 'Объём на эталон', 'На 1 м²', 'Как посчитано', 'Сценарии', 'Условие', 'Цена, ₸', 'Норма сметчика на 1 м²', 'Основание (ЭСН, СН РК, паспорт материала)', 'Комментарий']];
  maps.forEach((m) => (m.lines || []).forEach((l) => normRows.push([m.title, l.stage, l.key, l.name, KIND[l.kind] || l.kind, l.unit, num(l.qty), num(l.perM2), l.why || '',
    (l.scenarios || []).length === 3 ? 'все' : (l.scenarios || []).join(', '), l.condition || '', num(l.price), '', '', ''])));

  const paramRows = [['Вид работ', 'Раздел', 'Что обозначает контур', 'Параметр', 'Значения', 'Подсказка']];
  maps.forEach((m) => {
    if (!(m.params || []).length) { paramRows.push([m.title, m.group, m.base || '', '— параметров нет —', '', '']); return; }
    m.params.forEach((p) => paramRows.push([m.title, m.group, m.base || '', p.label, paramText(p), p.hint || '']));
  });

  const stageRows = [['Вид работ', '№', 'Этап', 'Перерыв после этапа, дн', 'Почему перерыв', 'Строк в нормах']];
  const scnRows = [['Вид работ', 'Раздел', 'Эконом', 'Стандарт', 'Премиум', 'Допущения расчёта']];
  maps.forEach((m) => {
    (m.stages || []).forEach((st, i) => stageRows.push([m.title, i + 1, st.name, st.wait ? num(st.wait) : '', st.why || '', (m.lines || []).filter((l) => l.stage === st.name).length]));
    const sc = m.scenarios || [];
    scnRows.push([m.title, m.group, sc[0] || '', sc[1] || '', sc[2] || '', (m.assumptions || []).join(' ')]);
  });
  const complexRows = [['Комплекс', 'Видов работ', 'Состав', 'Что комплекс задаёт сам']];
  (book.complexes || []).forEach((c) => complexRows.push([c.title, (c.parts || []).length, (c.parts || []).join(', '), (c.preset || []).join('; ')]));

  const regionRows = [['Город', 'Коэффициент', 'Новый коэффициент']];
  Object.entries(book.regions || {}).sort((a, b) => a[0].localeCompare(b[0], 'ru')).forEach(([city, k]) => regionRows.push([city, num(k), '']));

  const sheets = [
    { name: 'Как пользоваться', rows: guide, widths: [18, 90, 60] },
    { name: 'Расценки', rows: rateRows, widths: [24, 52, 8, 10, 11, 9, 18, 12, 34, 40, 50, 12, 28, 30], filter: true },
    { name: 'Нормы', rows: normRows, widths: [22, 20, 24, 48, 10, 8, 12, 9, 60, 16, 30, 11, 16, 34, 30], filter: true },
    { name: 'Параметры', rows: paramRows, widths: [24, 16, 26, 34, 70, 60], filter: true },
    { name: 'Этапы', rows: stageRows, widths: [24, 5, 30, 14, 60, 12], filter: true },
    { name: 'Варианты', rows: scnRows, widths: [24, 16, 50, 50, 50, 90], filter: true },
    { name: 'Комплексы', rows: complexRows, widths: [24, 10, 80, 90] },
    { name: 'Регионы', rows: regionRows, widths: [22, 14, 18] },
  ];
  if (mk) {
    sheets.push({ name: 'Маркет товары', rows: mk.goods, widths: [14, 56, 22, 9, 12, 14, 34, 16, 34, 20, 11, 24, 18, 12, 30], filter: true });
    sheets.push({ name: 'Маркет техника', rows: mk.equipment, widths: [12, 44, 26, 16, 14, 16, 26, 22, 12, 10, 12, 30], filter: true });
  }
  if (baseRows) {
    // цена в CSV — текст с запятой; в книге она должна остаться числом
    const rows = baseRows.map((r, i) => (i === 0 ? r : r.map((c, j) => (j === 3 ? num(String(c).replace(',', '.')) : c))));
    sheets.push({ name: 'База цен', rows, widths: [30, 60, 8, 14, 10, 22, 22, 22, 12, 30], filter: true });
  }
  return sheets;
}

export const normBookFileName = (date = new Date()) => `QazGost_сметные_нормы_и_цены_${date.toISOString().slice(0, 10)}.xlsx`;

/** Собрать и скачать книгу. */
export function saveNormBook(XLSX, book, baseRows, market = null) {
  const wb = XLSX.utils.book_new();
  for (const sheet of normBookSheets(book, baseRows, new Date(), market)) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    ws['!cols'] = sheet.widths.map((wch) => ({ wch }));
    if (sheet.filter && sheet.rows.length > 1) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sheet.rows.length - 1, c: sheet.rows[0].length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  XLSX.writeFile(wb, normBookFileName(), { compression: true });
}

/** Забрать с сервера нормы и большую базу цен. Ошибка с понятным текстом — если нет доступа или связи. */
export async function fetchNormBook(headers) {
  const get = async (url) => {
    let res;
    try { res = await fetch(url, { headers }); } catch { throw new Error('Нет связи с сервером — проверьте интернет и повторите'); }
    if (res.status === 401 || res.status === 403) throw new Error('Выгрузка доступна сотрудникам: войдите под своей учётной записью');
    if (!res.ok) throw new Error(`Сервер ответил ошибкой ${res.status}`);
    return res;
  };
  // маркетплейс открыт всем; если он не ответил — книга собирается без этих строк, а не падает
  const soft = (url) => fetch(url, { headers }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [book, csv, offers, equipment] = await Promise.all([get('/api/v1/estimate/normbook').then((r) => r.json()), get('/api/v1/estimate/pricebase.csv').then((r) => r.text()),
    soft('/api/v1/materials'), soft('/api/v1/equipment')]);
  return { book, baseRows: parseCsv(csv), offers: Array.isArray(offers?.items) ? offers.items : [], equipment: Array.isArray(equipment) ? equipment : [],
    marketOk: offers !== null && equipment !== null };
}

/** Кому показывать выгрузку: сотрудникам, а не заказчикам и исполнителям. */
export const canSeeNormBook = (user) => ['admin', 'manager', 'engineer', 'analyst'].includes(String(user?.role || '').toLowerCase());
