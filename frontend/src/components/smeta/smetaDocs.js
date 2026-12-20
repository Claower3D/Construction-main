// Документы сметы: книга Excel и страница для печати (в окне печати её сохраняют как PDF).
// Содержимое обоих документов собирается здесь из готовой сметы — те же строки и итоги, что на экране.
// Язык документа — язык интерфейса: на английской версии сайта надписи и названия позиций переводятся
// тем же словарём, что и страница (функция tr передаётся снаружи, чтобы сборку можно было проверить отдельно).

const SCN_NAME = { eco: 'Эконом', std: 'Стандарт', prem: 'Премиум' };
const KIND_NAME = { work: 'работа', material: 'материал', equipment: 'техника' };
const same = (s) => s;

// Числа пишутся по правилам языка документа: «1 234,5» по-русски, «1,234.5» по-английски.
let numLocale = 'ru-RU';
// браузер без названий месяцев на этом языке напишет «2026 M11 26» — тогда дата цифрами
const localeKnown = (loc) => { try { return Intl.DateTimeFormat.supportedLocalesOf([loc]).length > 0; } catch { return false; } };
const money = (v) => Math.round(Number(v) || 0).toLocaleString(numLocale);
const qty = (v) => (Number(v) || 0).toLocaleString(numLocale, { maximumFractionDigits: 2 });
const useLocale = (info) => { numLocale = info?.locale || (info?.lang === 'en' ? 'en-US' : 'ru-RU'); };
// Раздел в строке сметы приходит кодом («demolition») — показываем его название.
const partName = (info, id) => info?.partTitles?.[id] || id;

export function pickScenario(result, scenarioId) {
  return result.scenarios.find((s) => s.id === scenarioId) || result.scenarios[1] || result.scenarios[0];
}

/** Доля резерва в процентах — из самой сметы, а не «всегда 10». */
export function reservePercent(sc) {
  return sc.subtotal > 0 ? Math.round((sc.reserve / sc.subtotal) * 100) : 0;
}

/** Номер документа: дата и время расчёта, чтобы сметы одного дня различались. */
export function docNumber(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).slice(2)}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
}

/** Имя файла без запрещённых знаков. */
export function docFileName(result, scenarioId, ext, tr = same, date = new Date()) {
  const sc = pickScenario(result, scenarioId);
  const clean = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '_').replace(/^_+|_+$/g, '');
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${clean(tr('Смета'))}_QazGost_${clean(tr(result.title))}_${clean(tr(SCN_NAME[sc.id] || sc.name))}_${day}.${ext}`;
}

/** Общие сведения документа: что считали, где, по каким размерам. */
export function docMeta(result, scenarioId, info = {}, tr = same, date = new Date()) {
  useLocale(info);
  const sc = pickScenario(result, scenarioId);
  const g = result.geometry || {};
  const rows = [
    [tr('Вид работ'), tr(result.title)],
    [tr('Сценарий'), tr(SCN_NAME[sc.id] || sc.name)],
    [tr('Город'), `${tr(result.city)} (${tr('коэффициент')} ×${result.regionCoef})`],
    [tr('Цены на'), tr(result.priceDate)],
    [tr('Размеры'), `${tr('площадь')} ${qty(g.area)} ${tr('м²')}, ${tr('периметр')} ${qty(g.perimeter)} ${tr('м')}, ${tr('высота')} ${qty(g.height)} ${tr('м')}`
      + (g.wallArea ? `, ${tr('стены за вычетом проёмов')} ${qty(g.wallArea)} ${tr('м²')}` : '')],
  ];
  if (sc.note) rows.push([tr('Состав сценария'), sc.note.split(' · ').map((part) => tr(part)).join('; ')]);
  if (info.customer) rows.push([tr('Заказчик'), info.customer]);
  if (info.description) rows.push([tr('Описание задачи'), info.description]);
  return {
    title: `${tr('Смета')} № ${docNumber(date)}`,
    date: date.toLocaleDateString(numLocale, numLocale === 'ru-RU' || !localeKnown(numLocale) ? undefined : { year: 'numeric', month: 'long', day: 'numeric' }),
    rows,
  };
}

/** Итоговые строки сметы. */
export function docTotals(sc, tr = same) {
  const rows = [[tr('Работы'), sc.works], [tr('Материалы'), sc.materials]];
  if (sc.equipment) rows.push([tr('Техника'), sc.equipment]);
  rows.push([tr('Итого по смете'), sc.subtotal]);
  rows.push([tr(`Резерв ${reservePercent(sc)}%`), sc.reserve]);
  rows.push([tr('Бюджет с резервом'), sc.total]);
  return rows;
}

const sourceText = (it, tr) => (it.verified ? tr(it.source) : `${tr(it.source)}${it.note ? `: ${tr(it.note)}` : ''}`);

/**
 * Листы книги Excel в виде таблиц значений (массив строк). Числа остаются числами, чтобы их можно
 * было суммировать в Excel. Возвращает [{ name, rows, widths }].
 */
export function smetaSheets(result, scenarioId, info = {}, tr = same, date = new Date()) {
  const sc = pickScenario(result, scenarioId);
  const meta = docMeta(result, scenarioId, info, tr, date);
  const sheets = [];

  const main = [[`QazGost AI — ${meta.title}`], [tr('Дата расчёта'), meta.date], ...meta.rows, [],
    ['№', tr('Раздел'), tr('Этап'), tr('Наименование'), tr('Кол-во'), tr('Ед.'), tr('Цена, ₸'), tr('Сумма, ₸'), tr('Вид'), tr('Источник цены'), tr('Как посчитан объём'), tr('Ссылка')]];
  sc.items.forEach((it, i) => main.push([i + 1, tr(partName(info, it.category)), tr(it.stage), tr(it.name), it.qty, tr(it.unit), it.price, it.total,
    tr(KIND_NAME[it.kind] || it.kind), sourceText(it, tr), tr(it.why), it.url || '']));
  // живые формулы для Excel: сумма строки = кол-во × цена, итоги — суммы по столбцу; правка цены или объёма пересчитывает смету
  const first = main.length - sc.items.length + 1, last = main.length; // номера строк Excel (с 1)
  const formulas = {};
  sc.items.forEach((it, i) => { formulas[`H${first + i}`] = `ROUND(E${first + i}*G${first + i},0)`; });
  main.push([]);
  const sumKind = (kind) => `SUMIF(I${first}:I${last},"${String(tr(KIND_NAME[kind])).replace(/"/g, '""')}",H${first}:H${last})`;
  const totalRows = docTotals(sc, tr);
  const at = (i) => main.length + 1 + i; // строка Excel i-го итога
  const hasEq = !!sc.equipment, iSub = hasEq ? 3 : 2;
  if (sc.items.length) {
    formulas[`H${at(0)}`] = sumKind('work');
    formulas[`H${at(1)}`] = sumKind('material');
    if (hasEq) formulas[`H${at(2)}`] = sumKind('equipment');
    formulas[`H${at(iSub)}`] = `SUM(H${first}:H${last})`;
    formulas[`H${at(iSub + 1)}`] = `ROUND(H${at(iSub)}*${reservePercent(sc)}/100,0)`;
    formulas[`H${at(iSub + 2)}`] = `H${at(iSub)}+H${at(iSub + 1)}`;
  }
  totalRows.forEach(([label, value]) => main.push(['', '', '', label, '', '', '', value]));
  main.push([], [tr('Это предварительный расчёт: итоговая смета — после выезда инженера и замеров')]);
  sheets.push({ name: tr('Смета'), rows: main, widths: [5, 22, 22, 52, 10, 8, 12, 14, 10, 34, 60, 40], formulas });

  const purchases = result.purchases?.[sc.id];
  if (purchases?.length) {
    const rows = [[tr('Ведомость закупки материалов')], [], [tr('Материал'), tr('Кол-во'), tr('Ед.'), tr('Цена, ₸'), tr('Сумма, ₸'), tr('Где смотрели цену'), tr('Ссылка')]];
    purchases.forEach((p) => rows.push([tr(p.name), p.qty, tr(p.unit), p.price, p.total, tr(p.source), p.url || '']));
    rows.push([], [tr('Итого'), '', '', '', purchases.reduce((s, p) => s + (Number(p.total) || 0), 0)]);
    sheets.push({ name: tr('Закупка'), rows, widths: [56, 10, 8, 12, 14, 34, 40] });
  }

  const sched = result.schedule?.[sc.id];
  if (sched?.stages?.length) {
    const rows = [[tr('График работ')], [], [tr('Раздел'), tr('Этап'), tr('Начало, день'), tr('Длительность, дн'), tr('Перерыв, дн'), tr('Причина перерыва')]];
    sched.stages.forEach((s) => rows.push([tr(s.category), tr(s.stage), s.start + 1, s.days, s.wait || '', s.why ? tr(s.why) : '']));
    rows.push([], [tr('Итого, дней'), '', '', sched.days]);
    if (sched.note) rows.push([], [tr(sched.note)]);
    sheets.push({ name: tr('График'), rows, widths: [26, 30, 14, 18, 14, 44] });
  }

  const notes = [[tr('Допущения расчёта')], ...(result.assumptions || []).map((a) => [tr(a)])];
  if (result.method) notes.push([], [tr('Как посчитано')], [tr(result.method)]);
  if (result.sources?.length) {
    notes.push([], [tr('Источники цен')], [tr('Источник'), tr('Строк в смете'), tr('Ссылка')]);
    result.sources.forEach((s) => notes.push([tr(s.source), s.count, (s.urls || [])[0] || '']));
  }
  sheets.push({ name: tr('Допущения'), rows: notes, widths: [110, 14, 50] });
  return sheets;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Страница сметы для печати: самостоятельный HTML на белом фоне, формат A4. */
export function smetaPrintHtml(result, scenarioId, info = {}, tr = same, date = new Date()) {
  const lang = info.lang || 'ru';
  const sc = pickScenario(result, scenarioId);
  const meta = docMeta(result, scenarioId, info, tr, date);
  const multi = (result.parts || []).length > 1;
  const d = info.dossier || null; // полный документ для сметчика: фото, обмеры, варианты, замечания

  let body = '';
  let lastGroup = null;
  sc.items.forEach((it, i) => {
    const part = tr(partName(info, it.category));
    const group = multi && part !== tr(it.stage) ? `${part} · ${tr(it.stage)}` : tr(it.stage);
    if (group !== lastGroup) { body += `<tr class="grp"><td colspan="6">${esc(group)}</td></tr>`; lastGroup = group; }
    const mark = d ? `<small class="kind">${esc(tr(KIND_NAME[it.kind] || it.kind || ''))}${it.verified ? '' : ` · <span class="warn">${esc(tr('цена не подтверждена — проверить'))}</span>`}</small>` : '';
    body += `<tr><td class="n">${i + 1}</td><td><b>${esc(tr(it.name))}</b>${mark}<small>${esc(tr(it.why))}</small><small class="src">${esc(sourceText(it, tr))}${d && it.url ? ` · <span class="url">${esc(it.url)}</span>` : ''}</small></td>`
      + `<td class="r">${esc(qty(it.qty))}</td><td>${esc(tr(it.unit))}</td><td class="r">${esc(money(it.price))}</td><td class="r">${esc(money(it.total))}</td></tr>`;
  });

  const totals = docTotals(sc, tr);
  const totalsHtml = totals.map(([label, value], i) => `<tr${i >= totals.length - 3 ? ' class="strong"' : ''}><td>${esc(label)}</td><td class="r">${esc(money(value))} ₸</td></tr>`).join('');

  let extra = '';
  const purchases = result.purchases?.[sc.id];
  if (purchases?.length) {
    extra += `<h2>${esc(tr('Ведомость закупки материалов'))}</h2><table class="t"><thead><tr><th>${esc(tr('Материал'))}</th><th class="r">${esc(tr('Кол-во'))}</th><th>${esc(tr('Ед.'))}</th><th class="r">${esc(tr('Цена, ₸'))}</th><th class="r">${esc(tr('Сумма, ₸'))}</th></tr></thead><tbody>`
      + purchases.map((p) => `<tr><td>${esc(tr(p.name))}<small class="src">${esc(tr(p.source))}</small></td><td class="r">${esc(qty(p.qty))}</td><td>${esc(tr(p.unit))}</td><td class="r">${esc(money(p.price))}</td><td class="r">${esc(money(p.total))}</td></tr>`).join('')
      + '</tbody></table>';
  }
  const sched = result.schedule?.[sc.id];
  if (sched?.stages?.length) {
    extra += `<h2>${esc(tr('График работ'))} — ${esc(qty(sched.days))} ${esc(tr('дн'))}</h2><table class="t"><thead><tr><th>${esc(tr('Этап'))}</th><th class="r">${esc(tr('Начало, день'))}</th><th class="r">${esc(tr('Длительность, дн'))}</th><th>${esc(tr('Перерыв, дн'))}</th></tr></thead><tbody>`
      + sched.stages.map((s) => `<tr><td>${esc(multi && tr(s.category) !== tr(s.stage) ? `${tr(s.category)} · ${tr(s.stage)}` : tr(s.stage))}</td><td class="r">${esc(qty(s.start + 1))}</td><td class="r">${esc(qty(s.days))}</td><td>${s.wait ? `${esc(qty(s.wait))}${s.why ? ` — ${esc(tr(s.why))}` : ''}` : ''}</td></tr>`).join('')
      + '</tbody></table>';
    if (sched.note) extra += `<p class="note">${esc(tr(sched.note))}</p>`;
  }
  if (result.assumptions?.length) extra += `<h2>${esc(tr('Допущения расчёта'))}</h2><ul>${result.assumptions.map((a) => `<li>${esc(tr(a))}</li>`).join('')}</ul>`;
  if (result.sources?.length) extra += `<h2>${esc(tr('Источники цен'))}</h2><ul>${result.sources.map((s) => `<li>${esc(tr(s.source))} — ${esc(tr('Строк в смете').toLowerCase())}: ${esc(String(s.count))}${(s.urls || [])[0] ? ` · <span class="url">${esc(s.urls[0])}</span>` : ''}</li>`).join('')}</ul>`;

  const top = d ? dossierTop(result, sc, d, tr) : '';
  const tail = d ? dossierTail(result, tr) : '';
  const bar = d
    ? `<span>${esc(tr('Фото, подписи и замечания добавляются прямо здесь'))}</span><button type="button" onclick="document.getElementById('ph-add').click()">${esc(tr('Добавить фото'))}</button><button type="button" onclick="window.print()">${esc(tr('Печать / PDF'))}</button><button type="button" class="ghost" id="doc-save" data-name="${esc(docFileName(result, scenarioId, 'html', tr, date).replace(/\.html$/, `_${tr('для_сметчика')}.html`))}">${esc(tr('Скачать файлом'))}</button>`
    : `<button type="button" onclick="window.print()">${esc(tr('Печать / сохранить в PDF'))}</button>`;
  const foot = d
    ? `${esc(tr('Рабочий документ для сметчика: объёмы и цены проверяются на объекте'))}. ${esc(tr('Цены — рыночные, с источником у каждой строки'))}.`
    : `${esc(tr('Это предварительный расчёт: итоговая смета — после выезда инженера и замеров'))}. ${esc(tr('Цены — рыночные, с источником у каждой строки'))}.`;

  return `<!DOCTYPE html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(docFileName(result, scenarioId, 'pdf', tr, date).replace(/\.pdf$/, ''))}${d ? ` — ${esc(tr('для сметчика'))}` : ''}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; font: 12px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #15121f; background: #fff; }
  .page { max-width: 190mm; margin: 0 auto; }
  header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; padding-bottom: 10px; border-bottom: 2px solid #2b1f5c; }
  .brand { font-size: 20px; font-weight: 800; color: #2b1f5c; letter-spacing: -0.01em; }
  .brand span { display: block; font-size: 11px; font-weight: 500; color: #5d5876; letter-spacing: 0; }
  h1 { margin: 0; font-size: 18px; text-align: right; }
  h1 span { display: block; font-size: 12px; font-weight: 500; color: #5d5876; }
  h2 { margin: 18px 0 6px; font-size: 14px; color: #2b1f5c; break-after: avoid; }
  .meta { width: 100%; margin: 12px 0 14px; border-collapse: collapse; }
  .meta td { padding: 3px 0; vertical-align: top; }
  .meta td:first-child { width: 150px; color: #5d5876; }
  table.t { width: 100%; border-collapse: collapse; }
  .t th { padding: 6px 6px; border-bottom: 1.5px solid #2b1f5c; font-size: 11px; text-align: left; color: #2b1f5c; }
  .t td { padding: 5px 6px; border-bottom: 1px solid #e3e0ee; vertical-align: top; }
  .t tr { break-inside: avoid; }
  .t thead { display: table-header-group; }
  .t .grp td { padding-top: 10px; background: #f3f1fa; font-weight: 700; color: #2b1f5c; }
  .t .grp { break-after: avoid; page-break-after: avoid; }
  .r { text-align: right; white-space: nowrap; }
  .n { width: 26px; color: #5d5876; }
  small { display: block; color: #5d5876; font-size: 10.5px; }
  small.src { color: #8a84a3; }
  .totals { width: 320px; margin: 12px 0 0 auto; border-collapse: collapse; break-inside: avoid; }
  .totals td { padding: 4px 6px; }
  .totals .strong td { font-weight: 700; }
  .totals tr:last-child td { border-top: 1.5px solid #2b1f5c; font-size: 14px; color: #2b1f5c; }
  ul { margin: 4px 0; padding-left: 18px; }
  li { margin: 2px 0; }
  .url { color: #5d5876; word-break: break-all; }
  .note, footer { color: #5d5876; font-size: 11px; }
  footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #e3e0ee; }
  .bar { position: sticky; top: 0; display: flex; gap: 10px; justify-content: center; padding: 10px; margin: -20px -20px 16px; background: #2b1f5c; }
  .bar button { padding: 10px 18px; border: 0; border-radius: 10px; background: #f2b84b; color: #1c1203; font: 700 14px/1 inherit; cursor: pointer; }
  .bar button.ghost { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,.5); }
  .bar { flex-wrap: wrap; align-items: center; z-index: 3; }
  .bar span { color: #dcd6f5; font-size: 13px; }
  small.kind { color: #2b1f5c; font-weight: 600; }
  .warn { color: #b3261e; }
  .cmp .on td { background: #fbf3df; font-weight: 700; }
  .ph { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 8px 0; }
  .ph figure { position: relative; margin: 0; padding: 6px; border: 1px solid #e3e0ee; border-radius: 8px; break-inside: avoid; }
  .ph img { display: block; width: 100%; height: 62mm; object-fit: contain; background: #f6f5fa; border-radius: 4px; }
  .ph figcaption { margin-top: 5px; font-size: 11px; }
  .ph .x { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border: 0; border-radius: 50%; background: rgba(21,18,31,.72); color: #fff; font-size: 13px; cursor: pointer; }
  .ph-empty { padding: 14px; border: 1.5px dashed #b9b3d3; border-radius: 8px; color: #5d5876; text-align: center; }
  .f { display: inline-block; min-width: 110px; padding: 0 3px; border-bottom: 1px dashed #8a84a3; outline: none; }
  .f:empty::before, .memo:empty::before { content: attr(data-ph); color: #9a96ab; font-style: italic; }
  .f:focus, .memo:focus { background: #fff8e6; }
  .memo { min-height: 26mm; padding: 8px 10px; border: 1px solid #b9b3d3; border-radius: 8px; outline: none; white-space: pre-wrap; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 22px; break-inside: avoid; }
  .sign b { display: block; margin-bottom: 4px; }
  .sign .line { height: 24px; border-bottom: 1px solid #15121f; }
  .sign small { margin-top: 2px; }
  @media print { body { padding: 0; } .bar, .ph .x { display: none; } .ph-empty { display: none; } .f { border-bottom: 0; } .f:empty::before { content: ''; } .f:empty { min-width: 150px; border-bottom: 1px solid #15121f; } .memo:empty::before { content: ''; } .memo:empty { min-height: 40mm; } }
</style></head>
<body>
<div class="bar">${bar}<button type="button" class="ghost" onclick="window.close()">${esc(tr('Закрыть'))}</button></div>
<div class="page">
<header><div class="brand">QazGost AI<span>${esc(tr('сметы по нормам РК'))} · qazgost.kz</span></div><h1>${esc(meta.title)}<span>${d ? `${esc(tr('документ для сметчика'))} · ` : ''}${esc(meta.date)}</span></h1></header>
<table class="meta">${meta.rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
${top}${d ? `<h2>${esc(tr('Расчёт по позициям'))}</h2>` : ''}
<table class="t"><thead><tr><th class="n">№</th><th>${esc(tr('Позиция и как посчитан объём'))}</th><th class="r">${esc(tr('Кол-во'))}</th><th>${esc(tr('Ед.'))}</th><th class="r">${esc(tr('Цена, ₸'))}</th><th class="r">${esc(tr('Сумма, ₸'))}</th></tr></thead><tbody>${body}</tbody></table>
<table class="totals">${totalsHtml}</table>
${extra}
${tail}
<footer>${foot} QazGost AI · qazgost.kz · WhatsApp +7 771 698 3869</footer>
</div>
${d ? DOSSIER_SCRIPT.replace('__PHOTO__', esc(tr('Фото'))).replace('__HINT__', esc(tr('что на снимке'))) : ''}
</body></html>`;
}

const photoFigure = (p, i, tr) => `<figure><img src="${esc(p.src)}" alt="${esc(p.name || '')}"><figcaption><b>${esc(tr('Фото'))} ${i + 1}</b> <span class="f" contenteditable="true" data-ph="${esc(tr('что на снимке'))}">${esc(p.name || '')}</span></figcaption><button type="button" class="x" title="${esc(tr('Убрать фото'))}">✕</button></figure>`;

/** Фото для документа: только картинки, вшитые в документ (data:image/…), не больше 20. */
export function dossierPhotos(photos) {
  return (Array.isArray(photos) ? photos : [])
    .map((p) => ({ name: String(p?.name || ''), src: String(p?.src || p?.base64 || '') }))
    .filter((p) => /^data:image\/(jpeg|png|webp|gif);base64,/.test(p.src))
    .slice(0, 20);
}

// верх документа для сметчика: обмеры, варианты сметы, фото объекта и что на них увидел ИИ
function dossierTop(result, sc, d, tr) {
  const g = result.geometry || {};
  const sizes = [[tr('Площадь'), g.area, tr('м²')], [tr('Периметр'), g.perimeter, tr('м')], [tr('Высота'), g.height, tr('м')],
    [tr('Стены за вычетом проёмов'), g.wallArea, tr('м²')], [tr('Двери'), g.doors, tr('шт')], [tr('Окна'), g.windows, tr('шт')]]
    .filter(([, v]) => Number(v) > 0);
  let html = `<h2>${esc(tr('Обмеры объекта'))}</h2><table class="t"><thead><tr><th>${esc(tr('Показатель'))}</th><th class="r">${esc(tr('По расчёту'))}</th><th>${esc(tr('Ед.'))}</th><th>${esc(tr('Факт на объекте'))}</th></tr></thead><tbody>`
    + sizes.map(([k, v, u]) => `<tr><td>${esc(k)}</td><td class="r">${esc(qty(v))}</td><td>${esc(u)}</td><td><span class="f" contenteditable="true" data-ph="${esc(tr('замер'))}"></span></td></tr>`).join('')
    + '</tbody></table>';

  const all = result.scenarios || [];
  if (all.length > 1) {
    html += `<h2>${esc(tr('Варианты сметы'))}</h2><table class="t cmp"><thead><tr><th>${esc(tr('Вариант'))}</th><th class="r">${esc(tr('Работы, ₸'))}</th><th class="r">${esc(tr('Материалы, ₸'))}</th><th class="r">${esc(tr('Техника, ₸'))}</th><th class="r">${esc(tr('Резерв, ₸'))}</th><th class="r">${esc(tr('Бюджет, ₸'))}</th></tr></thead><tbody>`
      + all.map((x) => `<tr${x.id === sc.id ? ' class="on"' : ''}><td>${esc(tr(SCN_NAME[x.id] || x.name))}${x.id === sc.id ? ` — ${esc(tr('в этом документе'))}` : ''}</td><td class="r">${esc(money(x.works))}</td><td class="r">${esc(money(x.materials))}</td><td class="r">${esc(money(x.equipment))}</td><td class="r">${esc(money(x.reserve))}</td><td class="r">${esc(money(x.total))}</td></tr>`).join('')
      + '</tbody></table>';
    if (sc.unverified > 0) html += `<p class="note"><span class="warn">${esc(tr('Позиции без подтверждённой цены'))}: ${esc(money(sc.unverified))} ₸</span> — ${esc(tr('в таблице расчёта они отмечены'))}.</p>`;
  }

  const photos = dossierPhotos(d.photos);
  html += `<h2>${esc(tr('Фото объекта'))}</h2><div class="ph" id="ph-grid">${photos.map((p, i) => photoFigure(p, i, tr)).join('')}</div>`
    + `<div class="ph-empty" id="ph-empty"${photos.length ? ' style="display:none"' : ''}>${esc(tr('Фото не приложены. Нажмите «Добавить фото» вверху — снимки встанут сюда.'))}</div>`
    + '<input type="file" id="ph-add" accept="image/*" multiple hidden>';

  const pa = d.analysis;
  if (pa?.status === 'ok') {
    const rows = [[tr('Что на фото'), pa.detected], [tr('Состояние'), pa.condition], [tr('Площадь по фото'), pa.area > 0 ? `≈ ${qty(pa.area)} ${tr('м²')}` : ''],
      [tr('Дефекты'), (pa.defects || []).join('; ')], [tr('На что обратить внимание'), (pa.insights || []).join('; ')]].filter(([, v]) => v);
    if (rows.length) html += `<h2>${esc(tr('Разбор фото (ИИ)'))}</h2><table class="meta">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(tr(v))}</td></tr>`).join('')}</table><p class="note">${esc(tr('Разбор автоматический — сверьте с объектом.'))}</p>`;
  }
  return html;
}

// низ документа: как считали, замечания сметчика и подписи
function dossierTail(result, tr) {
  const field = (hint) => `<span class="f" contenteditable="true" data-ph="${esc(hint)}"></span>`;
  return `${result.method ? `<h2>${esc(tr('Как считали'))}</h2><p>${esc(tr(result.method))}</p>` : ''}`
    + `<h2>${esc(tr('Замечания сметчика'))}</h2><div class="memo" contenteditable="true" data-ph="${esc(tr('Что уточнить на объекте, какие позиции и цены поправить'))}"></div>`
    + `<div class="sign"><div><b>${esc(tr('Смету составил'))}</b>${field(tr('должность, ФИО'))}<div class="line"></div><small>${esc(tr('подпись, дата'))}</small></div>`
    + `<div><b>${esc(tr('Проверил'))}</b>${field(tr('должность, ФИО'))}<div class="line"></div><small>${esc(tr('подпись, дата'))}</small></div></div>`;
}

// в самом документе: добавить/убрать фото (уменьшаются до 1600 px) и скачать документ одним файлом
const DOSSIER_SCRIPT = `<script>(function(){var grid=document.getElementById('ph-grid'),empty=document.getElementById('ph-empty'),inp=document.getElementById('ph-add'),save=document.getElementById('doc-save');if(!grid||!inp)return;
function renum(){var f=grid.querySelectorAll('figure');for(var i=0;i<f.length;i++){f[i].querySelector('b').textContent='__PHOTO__ '+(i+1)}if(empty)empty.style.display=f.length?'none':''}
function add(src,name){var fig=document.createElement('figure'),img=document.createElement('img'),cap=document.createElement('figcaption'),b=document.createElement('b'),sp=document.createElement('span'),x=document.createElement('button');
img.src=src;img.alt=name;sp.className='f';sp.contentEditable='true';sp.setAttribute('data-ph','__HINT__');sp.textContent=name;x.type='button';x.className='x';x.textContent='\\u2715';
cap.appendChild(b);cap.appendChild(document.createTextNode(' '));cap.appendChild(sp);fig.appendChild(img);fig.appendChild(cap);fig.appendChild(x);grid.appendChild(fig);renum()}
function shrink(url,done){var im=new Image();im.onload=function(){try{var k=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));
var g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);var o=c.toDataURL('image/jpeg',.82);done(o.length<url.length?o:url)}catch(e){done(url)}};im.onerror=function(){};im.src=url}
inp.addEventListener('change',function(){Array.prototype.slice.call(inp.files||[]).forEach(function(file){if(!/^image\\//.test(file.type))return;var r=new FileReader();r.onload=function(){shrink(String(r.result),function(u){add(u,file.name)})};r.readAsDataURL(file)});inp.value=''});
grid.addEventListener('click',function(e){var t=e.target;if(t&&t.className==='x'){t.parentNode.parentNode.removeChild(t.parentNode);renum()}});
if(save)save.addEventListener('click',function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<!DOCTYPE html>'+document.documentElement.outerHTML],{type:'text/html'}));a.download=save.getAttribute('data-name')||'smeta.html';document.body.appendChild(a);a.click();a.parentNode.removeChild(a)});
})();<\/script>`;

/** Полный документ для сметчика: смета с расчётом объёмов и источниками цен + обмеры, варианты, фото, замечания, подписи. */
export function smetaFullHtml(result, scenarioId, info = {}, tr = same, date = new Date()) {
  return smetaPrintHtml(result, scenarioId, { ...info, dossier: { photos: [], analysis: null, ...(info.dossier || {}) } }, tr, date);
}

/**
 * Открыть документ для сметчика. Окно открывается сразу (иначе браузер его заблокирует),
 * фото дожидаемся и вшиваем в документ. false — браузер запретил всплывающее окно.
 */
export function openSmetaFull(result, scenarioId, info, tr = same, photos = []) {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(`<p style="font:16px Arial,sans-serif;padding:24px">${esc(tr('Собираем документ…'))}</p>`);
  Promise.resolve(photos).catch(() => []).then((list) => {
    const html = smetaFullHtml(result, scenarioId, { ...info, dossier: { ...(info?.dossier || {}), photos: list } }, tr);
    win.document.open();
    win.document.write(html);
    win.document.close();
  });
  return true;
}

/** Сумма прописью на русском: 1 254 300 → «Один миллион двести пятьдесят четыре тысячи триста». */
export function amountWords(value) {
  let n = Math.round(Math.abs(Number(value) || 0));
  if (n === 0) return 'Ноль';
  const ones = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const onesF = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const teens = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
  const tens = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
  const hundreds = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
  const ranks = [null, ['тысяча', 'тысячи', 'тысяч', true], ['миллион', 'миллиона', 'миллионов'], ['миллиард', 'миллиарда', 'миллиардов']];
  const form = (k, f) => { const d = k % 100; if (d >= 11 && d <= 14) return f[2]; const u = k % 10; return u === 1 ? f[0] : u >= 2 && u <= 4 ? f[1] : f[2]; };
  const triple = (k, fem) => {
    const out = [hundreds[Math.floor(k / 100)]]; const r = k % 100;
    if (r >= 10 && r < 20) out.push(teens[r - 10]); else { out.push(tens[Math.floor(r / 10)]); out.push((fem ? onesF : ones)[r % 10]); }
    return out.filter(Boolean).join(' ');
  };
  const parts = [];
  for (let i = 0; n > 0 && i < 4; i += 1, n = Math.floor(n / 1000)) {
    const k = n % 1000;
    if (!k) continue;
    parts.unshift(`${triple(k, ranks[i]?.[3])}${ranks[i] ? ` ${form(k, ranks[i])}` : ''}`);
  }
  const text = parts.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Разделы чистовика: строки сметы по этапам с суммой раздела. */
export function cleanSections(result, scenarioId, info = {}, tr = same) {
  const sc = pickScenario(result, scenarioId);
  const multi = (result.parts || []).length > 1;
  const out = [];
  sc.items.forEach((it) => {
    const part = tr(partName(info, it.category));
    const title = multi && part !== tr(it.stage) ? `${part}. ${tr(it.stage)}` : tr(it.stage);
    let sec = out[out.length - 1];
    if (!sec || sec.title !== title) { sec = { title, items: [], total: 0 }; out.push(sec); }
    sec.items.push(it); sec.total += Number(it.total) || 0;
  });
  return out;
}

const cleanField = (key, hint, value = '', wide = false) => `<span class="f${wide ? ' w' : ''}" contenteditable="true" data-k="${esc(key)}" data-ph="${esc(hint)}">${esc(value)}</span>`;
// поля с пунктиром заполняются прямо в документе; реквизиты исполнителя запоминаются в этом браузере (тот же ключ, что у акта)
const CLEAN_SCRIPT = `<script>(function(){var K='qazgost_doc_fields',d={};try{d=JSON.parse(localStorage.getItem(K)||'{}')||{}}catch(e){}
document.querySelectorAll('.f[data-k]').forEach(function(el){var k=el.getAttribute('data-k');if(d[k]&&!el.textContent)el.textContent=d[k];
el.addEventListener('input',function(){var v=el.textContent.trim();document.querySelectorAll('.f[data-k="'+k+'"]').forEach(function(o){if(o!==el)o.textContent=v});
if(k.indexOf('org.')!==0)return;if(v)d[k]=v;else delete d[k];try{localStorage.setItem(K,JSON.stringify(d))}catch(e){}})})})();<\/script>`;

/**
 * Чистовик сметы для заказчика: официальный вид без служебных пометок —
 * стороны, объект, разделы с итогами, сумма прописью, условия и подписи. Формат A4.
 */
export function smetaCleanHtml(result, scenarioId, info = {}, tr = same, date = new Date()) {
  useLocale(info);
  const sc = pickScenario(result, scenarioId);
  const number = docNumber(date);
  const g = result.geometry || {};
  const sections = cleanSections(result, scenarioId, info, tr);
  const longDate = date.toLocaleDateString(localeKnown(numLocale) ? numLocale : 'ru-RU', { year: 'numeric', month: 'long', day: 'numeric' });
  const until = new Date(date.getTime() + 14 * 86400000).toLocaleDateString(localeKnown(numLocale) ? numLocale : 'ru-RU');
  const days = result.schedule?.[sc.id]?.days;
  let n = 0;
  const body = sections.map((sec, i) => `<tr class="grp"><td colspan="6">${esc(tr('Раздел'))} ${i + 1}. ${esc(sec.title)}</td></tr>`
    + sec.items.map((it) => { n += 1; return `<tr><td class="c">${n}</td><td>${esc(tr(it.name))}</td><td class="c">${esc(tr(it.unit))}</td><td class="r">${esc(qty(it.qty))}</td><td class="r">${esc(money(it.price))}</td><td class="r">${esc(money(it.total))}</td></tr>`; }).join('')
    + `<tr class="sub"><td colspan="5">${esc(tr('Итого по разделу'))} ${i + 1}</td><td class="r">${esc(money(sec.total))}</td></tr>`).join('');
  const totals = docTotals(sc, tr);
  const totalsHtml = totals.map(([label, value], i) => `<tr${i === totals.length - 1 ? ' class="all"' : i >= totals.length - 3 ? ' class="strong"' : ''}><td>${esc(i === totals.length - 1 ? tr('Всего по смете') : label)}</td><td class="r">${esc(money(value))} ₸</td></tr>`).join('');
  const words = (info.lang || 'ru') === 'ru' ? `${amountWords(sc.total)} тенге 00 тиын` : '';
  const sizes = `${tr('площадь')} ${qty(g.area)} ${tr('м²')}, ${tr('периметр')} ${qty(g.perimeter)} ${tr('м')}, ${tr('высота')} ${qty(g.height)} ${tr('м')}`;
  const c = `smeta.${number}`;

  return `<!DOCTYPE html>
<html lang="${esc(info.lang || 'ru')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(docFileName(result, scenarioId, 'pdf', tr, date).replace(/\.pdf$/, ''))}</title>
<style>
  @page { size: A4; margin: 16mm 14mm 16mm 20mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; font: 12.5px/1.45 "Times New Roman", Times, serif; color: #111; background: #eceaf3; }
  .page { max-width: 180mm; margin: 0 auto; padding: 14mm 12mm; background: #fff; box-shadow: 0 10px 40px rgba(20, 14, 60, .18); }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; padding-bottom: 10px; border-bottom: 2.5px solid #2b1f5c; }
  .brand { font: 800 22px/1 Arial, sans-serif; color: #2b1f5c; letter-spacing: -.01em; }
  .brand small { display: block; margin-top: 5px; font: 500 10.5px/1.35 Arial, sans-serif; color: #555; }
  .org { max-width: 60%; text-align: right; font-size: 11.5px; color: #333; }
  h1 { margin: 20px 0 2px; font-size: 20px; text-align: center; letter-spacing: .04em; }
  .sub1 { margin: 0 0 14px; text-align: center; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; }
  .who td { padding: 4px 0; vertical-align: top; }
  .who td:first-child { width: 128px; font-weight: 700; }
  .t { margin-top: 14px; }
  .t th, .t td { padding: 5px 6px; border: 1px solid #333; vertical-align: top; }
  .t th { font-size: 11.5px; text-align: center; background: #f1eff8; }
  .t thead { display: table-header-group; }
  .t tr { break-inside: avoid; }
  .t .grp td { font-weight: 700; background: #f7f6fb; }
  .t .grp { break-after: avoid; page-break-after: avoid; }
  .t .sub td { font-weight: 700; text-align: right; }
  .c { text-align: center; white-space: nowrap; }
  .r { text-align: right; white-space: nowrap; }
  .totals { width: 54%; margin: 12px 0 0 auto; break-inside: avoid; }
  .totals td { padding: 3px 6px; }
  .totals .strong td { font-weight: 700; }
  .totals .all td { padding-top: 6px; border-top: 2px solid #111; font-size: 15px; font-weight: 700; }
  .words { margin: 12px 0 0; break-inside: avoid; }
  .terms { margin: 14px 0 0; padding: 0; list-style: none; break-inside: avoid; }
  .terms li { margin: 3px 0; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 30px; break-inside: avoid; }
  .sign b { display: block; margin-bottom: 26px; }
  .sign .line { border-bottom: 1px solid #111; height: 22px; }
  .sign small { display: block; margin-top: 3px; font-size: 10px; color: #555; }
  .sign .mp { margin-top: 10px; font-size: 11px; color: #555; }
  .foot { margin-top: 18px; padding-top: 8px; border-top: 1px solid #bbb; font: 10px/1.4 Arial, sans-serif; color: #666; }
  .f { display: inline-block; min-width: 90px; padding: 0 3px; border-bottom: 1px dashed #8a84a3; outline: none; }
  .f.w { min-width: 260px; }
  .f:empty::before { content: attr(data-ph); color: #9a96ab; font-style: italic; }
  .f:focus { background: #fff8e6; }
  .bar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center; padding: 10px; margin: -20px -20px 18px; background: #2b1f5c; font: 13px/1.3 Arial, sans-serif; color: #dcd6f5; }
  .bar button { padding: 10px 18px; border: 0; border-radius: 10px; background: #f2b84b; color: #1c1203; font: 700 14px/1 Arial, sans-serif; cursor: pointer; }
  .bar button.ghost { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,.5); }
  @media print { body { padding: 0; background: #fff; } .page { max-width: none; padding: 0; box-shadow: none; } .bar { display: none; } .f { border-bottom: 0; } .f:empty::before { content: ''; } .f:empty { min-width: 180px; border-bottom: 1px solid #111; } }
</style></head>
<body>
<div class="bar"><span>${esc(tr('Поля с пунктиром заполняются прямо здесь; реквизиты исполнителя запомнятся'))}</span><button type="button" onclick="window.print()">${esc(tr('Печать / сохранить в PDF'))}</button><button type="button" class="ghost" onclick="window.close()">${esc(tr('Закрыть'))}</button></div>
<div class="page">
<div class="top">
  <div class="brand">QazGost<small>${esc(tr('строительство и ремонт'))} · qazgost.kz<br>WhatsApp +7 771 698 3869</small></div>
  <div class="org">${cleanField('org.name', tr('исполнитель: наименование, адрес, телефон'), '', true)}<br>${esc(tr('ИИН/БИН'))} ${cleanField('org.bin', tr('12 цифр'))}</div>
</div>
<h1>${esc(tr('СМЕТА'))} № ${esc(number)}</h1>
<p class="sub1">${esc(tr('от'))} ${esc(longDate)}</p>
<table class="who">
  <tr><td>${esc(tr('Исполнитель'))}</td><td>${cleanField('org.name', tr('наименование, адрес, телефон'), '', true)}</td></tr>
  <tr><td>${esc(tr('Заказчик'))}</td><td>${cleanField(`${c}.client`, tr('ФИО или наименование, телефон'), info.customer || '', true)}</td></tr>
  <tr><td>${esc(tr('Объект'))}</td><td>${cleanField(`${c}.object`, tr('адрес объекта'), '', true)}, ${esc(tr(result.city))}</td></tr>
  <tr><td>${esc(tr('Вид работ'))}</td><td>${esc(tr(result.title))}${info.description ? ` — ${esc(info.description)}` : ''}</td></tr>
  <tr><td>${esc(tr('Основание'))}</td><td>${esc(tr('размеры объекта'))}: ${esc(sizes)}; ${esc(tr('цены на'))} ${esc(tr(result.priceDate))}</td></tr>
</table>
<table class="t"><thead><tr><th style="width:34px">№ ${esc(tr('п/п'))}</th><th>${esc(tr('Наименование работ и затрат'))}</th><th style="width:52px">${esc(tr('Ед. изм.'))}</th><th style="width:64px">${esc(tr('Кол-во'))}</th><th style="width:80px">${esc(tr('Цена, ₸'))}</th><th style="width:92px">${esc(tr('Сумма, ₸'))}</th></tr></thead><tbody>${body}</tbody></table>
<table class="totals">${totalsHtml}</table>
<p class="words"><b>${esc(tr('Всего по смете'))}:</b> ${esc(money(sc.total))} ₸${words ? ` (${esc(words)})` : ''}. ${cleanField('org.vat', tr('НДС: «без НДС» или «в том числе НДС …»'))}</p>
<ul class="terms">
  <li><b>${esc(tr('Срок выполнения работ'))}:</b> ${cleanField(`${c}.days`, tr('число'), days ? String(qty(days)) : '')} ${esc(tr('рабочих дней с начала работ'))}.</li>
  <li><b>${esc(tr('Цены действительны до'))}:</b> ${cleanField(`${c}.until`, tr('дата'), until)}.</li>
  <li><b>${esc(tr('Условия оплаты'))}:</b> ${cleanField('org.pay', tr('например: аванс 50%, остаток по акту'), '', true)}</li>
</ul>
<div class="sign">
  <div><b>${esc(tr('Исполнитель'))}</b>${cleanField('org.signer', tr('должность, ФИО'), '', true)}<div class="line"></div><small>${esc(tr('подпись'))}</small><div class="mp">${esc(tr('М.П.'))}</div></div>
  <div><b>${esc(tr('Заказчик'))}</b>${cleanField(`${c}.signer`, tr('ФИО'), '', true)}<div class="line"></div><small>${esc(tr('подпись'))}</small></div>
</div>
<div class="foot">${esc(tr('Объёмы рассчитаны по размерам, которые сообщил заказчик, и уточняются после замера на объекте'))}. ${esc(tr('Смета'))} № ${esc(number)} · QazGost · qazgost.kz</div>
</div>
${CLEAN_SCRIPT}
</body></html>`;
}

/** Открыть чистовик сметы в новом окне; false — браузер запретил всплывающее окно. */
export function openSmetaClean(result, scenarioId, info, tr = same) {
  const html = smetaCleanHtml(result, scenarioId, info, tr);
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

/** Скачать смету книгой Excel (.xlsx). XLSX — загруженная библиотека SheetJS. */
export function saveSmetaXlsx(XLSX, result, scenarioId, info, tr = same) {
  const wb = XLSX.utils.book_new();
  for (const sheet of smetaSheets(result, scenarioId, info, tr)) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    ws['!cols'] = sheet.widths.map((wch) => ({ wch }));
    for (const [addr, f] of Object.entries(sheet.formulas || {})) if (ws[addr] && ws[addr].t === 'n') ws[addr].f = f; // значение остаётся — файл читается и без пересчёта
    XLSX.utils.book_append_sheet(wb, ws, String(sheet.name).slice(0, 31));
  }
  XLSX.writeFile(wb, docFileName(result, scenarioId, 'xlsx', tr), { compression: true });
}

/**
 * Открыть смету для печати. Окно открывается сразу по нажатию (иначе браузер его заблокирует);
 * возвращает false, если всплывающее окно запрещено, — тогда страница показывает подсказку.
 */
export function openSmetaPrint(result, scenarioId, info, tr = same) {
  const html = smetaPrintHtml(result, scenarioId, info, tr);
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  // даём странице отрисоваться и сразу предлагаем печать; кнопка наверху остаётся на случай отмены
  win.addEventListener('load', () => setTimeout(() => { try { win.focus(); win.print(); } catch (e) { /* печать можно вызвать кнопкой */ } }, 250));
  return true;
}
