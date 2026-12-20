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

const paramText = (p) => {
  if (p.options?.length) return p.options.map((o) => `${o.label}${o.value === p.default ? ' (по умолчанию)' : ''}`).join(' / ');
  return `по умолчанию ${p.default}${p.unit ? ` ${p.unit}` : ''}, от ${p.min} до ${p.max}`;
};

/**
 * Листы книги сметчика. book — ответ /api/v1/estimate/normbook, baseRows — строки большой базы
 * цен (первая — заголовок) или null. Возвращает [{ name, rows, widths, filter }].
 */
export function normBookSheets(book, baseRows = null, date = new Date()) {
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
    ['Регионы', 'Коэффициенты городов к ценам базового города.', 'Графа «Новый коэффициент».'],
    ...(baseRows ? [['База цен', `Большая база: ${baseRows.length - 1} позиций работ, материалов и техники.`, 'Графы «Новая цена» и «Комментарий сметчика».']] : []),
    [],
    ['Как читать нормы'],
    [`Нормы в расчёте заданы формулами от размеров объекта, поэтому здесь они показаны на эталоне: ${refText}.`],
    ['«Объём на эталон» — сколько выходит на такой объект. «На 1 м²» — тот же объём, делённый на площадь эталона. «Как посчитано» — формула словами.'],
    ['«Сценарии» — в каких вариантах сметы строка есть. «Условие» — при каком выборе в параметрах строка появляется; пусто — всегда.'],
    ['Строки «оценка» в расценках — цена без открытого прайса: их проверяют в первую очередь.'],
    [],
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

  const regionRows = [['Город', 'Коэффициент', 'Новый коэффициент']];
  Object.entries(book.regions || {}).sort((a, b) => a[0].localeCompare(b[0], 'ru')).forEach(([city, k]) => regionRows.push([city, num(k), '']));

  const sheets = [
    { name: 'Как пользоваться', rows: guide, widths: [18, 90, 60] },
    { name: 'Расценки', rows: rateRows, widths: [24, 52, 8, 10, 11, 9, 18, 12, 34, 40, 50, 12, 28, 30], filter: true },
    { name: 'Нормы', rows: normRows, widths: [22, 20, 24, 48, 10, 8, 12, 9, 60, 16, 30, 11, 16, 34, 30], filter: true },
    { name: 'Параметры', rows: paramRows, widths: [24, 16, 26, 34, 70, 60], filter: true },
    { name: 'Регионы', rows: regionRows, widths: [22, 14, 18] },
  ];
  if (baseRows) {
    // цена в CSV — текст с запятой; в книге она должна остаться числом
    const rows = baseRows.map((r, i) => (i === 0 ? r : r.map((c, j) => (j === 3 ? num(String(c).replace(',', '.')) : c))));
    sheets.push({ name: 'База цен', rows, widths: [30, 60, 8, 14, 10, 22, 22, 22, 12, 30], filter: true });
  }
  return sheets;
}

export const normBookFileName = (date = new Date()) => `QazGost_сметные_нормы_и_цены_${date.toISOString().slice(0, 10)}.xlsx`;

/** Собрать и скачать книгу. */
export function saveNormBook(XLSX, book, baseRows) {
  const wb = XLSX.utils.book_new();
  for (const sheet of normBookSheets(book, baseRows)) {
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
  const [book, csv] = await Promise.all([get('/api/v1/estimate/normbook').then((r) => r.json()), get('/api/v1/estimate/pricebase.csv').then((r) => r.text())]);
  return { book, baseRows: parseCsv(csv) };
}

/** Кому показывать выгрузку: сотрудникам, а не заказчикам и исполнителям. */
export const canSeeNormBook = (user) => ['admin', 'manager', 'engineer', 'analyst'].includes(String(user?.role || '').toLowerCase());
