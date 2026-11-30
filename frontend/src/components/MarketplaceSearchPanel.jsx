import React, { useMemo, useState } from 'react';
import { MARKETPLACES, REGIONS, MATERIAL_QUERIES, searchUrl, marketplacesFor } from '../data/marketplaces';
import { useMaterialOffers } from './MaterialOffersPanel';
import './MarketplaceSearchPanel.css';

/* Поиск материала по площадкам мира.
   Своей копии чужих каталогов мы не держим: AliExpress запрещает собирать свою базу,
   у Temu и Kaspi публичного API на чужие товары нет. Поэтому кнопка открывает поиск
   самой площадки с нашим запросом — цены и сроки там всегда настоящие и сегодняшние. */

const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU')} ₸`;

export default function MarketplaceSearchPanel() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [regions, setRegions] = useState([]);

  const list = useMemo(() => marketplacesFor(regions), [regions]);
  const ours = useMaterialOffers({ q: query, category: 'all', city: 'all' });
  const ourItems = query ? (ours.items || []).slice(0, 6) : [];

  const run = (t) => { setText(t); setQuery(t.trim()); };
  const toggleRegion = (r) => setRegions((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));

  return (
    <section className="mps">
      <header className="mps-head">
        <h3>Поиск материала по площадкам</h3>
        <p>Напишите, что нужно — «дверная ручка», «смеситель», «плитка». Кнопка откроет поиск площадки
          с этим запросом: цена, наличие и срок доставки будут её, настоящие на сегодня.
          Для зарубежных площадок частые материалы переводятся сами.</p>
      </header>

      <form className="mps-form" onSubmit={(e) => { e.preventDefault(); setQuery(text.trim()); }}>
        <input className="mps-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Что ищем: дверная ручка, кран, цемент…" aria-label="Что ищем" />
        <button type="submit" className="mps-go" disabled={!text.trim()}>Найти</button>
      </form>

      <div className="mps-chips" role="group" aria-label="Частые материалы">
        {MATERIAL_QUERIES.map((m) => (
          <button type="button" key={m.id} className={query === m.ru ? 'on' : ''} onClick={() => run(m.ru)}>{m.ru}</button>
        ))}
      </div>

      <div className="mps-regions" role="group" aria-label="Страны">
        <button type="button" className={regions.length === 0 ? 'on' : ''} onClick={() => setRegions([])}>Все страны</button>
        {REGIONS.map(([id, name, flag]) => (
          <button type="button" key={id} className={regions.includes(id) ? 'on' : ''} aria-pressed={regions.includes(id)} onClick={() => toggleRegion(id)}>
            <span aria-hidden="true">{flag}</span>{name}
          </button>
        ))}
        <span className="mps-count">площадок: {list.length}</span>
      </div>

      {query && ourItems.length > 0 && (
        <section className="mps-ours">
          <h4>Наши поставщики — {query}</h4>
          <div className="mps-ours-grid">
            {ourItems.map((o) => (
              <article key={o.id} className="mps-offer">
                <b>{o.name}</b>
                <span className="price">{money(o.price)} / {o.unit}</span>
                <span className="meta">{o.city}{o.delivery ? ' · есть доставка' : ''}{o.pickup ? ' · самовывоз' : ''}</span>
                <span className="meta">{o.supplierName}</span>
              </article>
            ))}
          </div>
        </section>
      )}

      {!query ? (
        <div className="mps-empty">Напишите материал или нажмите на подсказку выше — покажу, где его купить.</div>
      ) : (
        <div className="mps-grid">
          {list.map((m) => {
            const href = searchUrl(m, query);
            return (
              <a key={m.id} className={`mps-card${m.local ? ' local' : ''}`} href={href} target="_blank" rel="noopener noreferrer">
                <span className="mps-flag" aria-hidden="true">{m.flag}</span>
                <span className="mps-name">{m.name}</span>
                <span className="mps-note">{m.note}</span>
                <span className="mps-open">Открыть поиск →</span>
              </a>
            );
          })}
        </div>
      )}

      <p className="mps-foot">
        Срок доставки и цену показывает сама площадка на странице товара — мы их не придумываем.
        Настоящие карточки с фото, ценой и сроком доставки прямо здесь появятся, когда подключим
        партнёрский ключ AliExpress; для Kaspi это возможно только по договору с ними.
        Город выбирается на самой площадке: страну задаёт её адрес, который мы открываем.
      </p>
    </section>
  );
}
