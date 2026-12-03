// Проверка языка «Português»: свой словарь, запасной английский, числа, единицы, даты, правила.
// Запуск: npm run test:i18n
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { location: { hostname: 'qazgost.kz' } };
globalThis.localStorage = { getItem: (k) => (k === 'qazgost_lang' ? 'pt' : null), setItem() {} };
const { translate, langReady, getLang, langLocale, defaultLangForHost, LANGS } = await import('./index.js');
await langReady();
const CYR = /[А-Яа-яЁё]/;

test('язык выбран и известен браузеру', () => {
  assert.equal(getLang(), 'pt');
  assert.equal(langLocale(), 'pt-BR');
  assert.ok(LANGS.some((l) => l.code === 'pt' && l.name === 'Português'));
  assert.equal(defaultLangForHost('qazgost.com', ['pt-BR', 'en-US']), 'pt');
  assert.equal(defaultLangForHost('qazgost.com', ['pt-PT']), 'pt');
  assert.equal(defaultLangForHost('qazgost.kz', ['pt-BR']), 'ru');
});

test('фразы, числа, единицы, даты и правила', () => {
  assert.equal(translate('Найдено: 9 708'), 'Encontrados: 9 708');
  assert.equal(translate('12 шт'), '12 pç');
  assert.equal(translate('3 дн'), '3 dias');
  assert.equal(translate('5 дней назад'), 'há 5 dias');
  assert.equal(translate('12 000 ₸ / смена'), '12 000 ₸ / turno');
  assert.equal(translate('Показать 14 объявлений'), 'Mostrar 14 anúncios');
  assert.equal(translate('Нейросеть QazGost'), 'Rede neural QazGost');
  assert.equal(translate('Hello'), null);
});

test('чего нет в словаре — показывается по-английски, а не по-русски, и без кириллицы', async () => {
  const en = await import('./dict.en.js');
  const own = await import('./dict.pt.js');
  const missing = Object.keys(en.EN).filter((k) => own.T[k] == null && !/\{n\}/.test(k) && k.length > 12);
  assert.ok(missing.length > 100);
  for (const k of missing.slice(0, 50)) {
    const t = translate(k);
    assert.ok(t && !CYR.test(t.replace(/[₸№]/g, '')), `«${k}» → ${t}`);
  }
  for (const [k, v] of Object.entries(own.T)) assert.ok(!CYR.test(v), `${k} → ${v}`);
});
