import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, LockKeyhole } from 'lucide-react';
import { categoriesData } from '@site/data/categoriesData';
import { EXTRA_CARDS, ROLE_CARDS, mayOpenCard } from './modules.js';
import { Icon, K_RECENT, readJson } from './ui.jsx';

const L = '/assets/landing/';
// Сцена первого экрана: у каждой роли своё место на стройке. pos — какая часть снимка видна
const SCENE = {
  guest: ['hero-house.webp', '50% 50%'], customer: ['hero-house.webp', '50% 50%'], executor: ['mk-crews.webp', '42% 40%'],
  engineer: ['cat-other.webp', '88% 40%'], manager: ['budget-building.webp', '52% 50%'], builder: ['hero-site.webp', '30% 40%'],
  company: ['cat-interior.webp', '60% 50%'], analyst: ['cat-design.webp', '50% 50%'], admin: ['site-bg.webp', '64% 70%'],
};
// Главные дела роли: модуль, 3D-модель и короткая подпись действием. Первое — крупное
const FEATURED = {
  customer: [['c-estimate', 'estimate', 'Посчитать смету'], ['c-inspect', 'defect', 'Проверить трещину'], ['c-materials', 'materials', 'Купить материалы'], ['c-equipment', 'equipment', 'Арендовать технику'], ['c-catalog', 'crews', 'Найти бригаду']],
  executor: [['e-feed', 'orders', 'Найти заказ'], ['e-works', 'crews', 'Мои работы'], ['e-estimate', 'estimate', 'Посчитать смету'], ['e-materials', 'materials', 'Закупить материалы'], ['e-equipment', 'equipment', 'Найти технику']],
  engineer: [['ing-requests', 'crews', 'Заявки на технадзор'], ['ing-scan', 'defect', 'Сканер трещин'], ['ing-plan', 'psd', 'План в 3D'], ['ing-objects', 'orders', 'Мои объекты'], ['ing-ai', 'estimate', 'Просчёт по СНиП']],
  manager: [['mgr-crm', 'orders', 'Заявки и сделки'], ['mgr-reports', 'calc', 'Отчёты по продажам']],
  company: [['comp-employees', 'crews', 'Сотрудники и бригады'], ['comp-profile', 'orders', 'Профиль компании'], ['comp-stats', 'calc', 'Статистика']],
  builder: [['b-schedule', 'psd', 'График работ'], ['b-objects', 'orders', 'Мои объекты'], ['b-wbs', 'calc', 'Оценить работы'], ['b-audit', 'defect', 'Фото-аудит'], ['b-contractors', 'crews', 'Подрядчики']],
  analyst: [['an-home', 'calc', 'Обзор и планер'], ['an-money', 'estimate', 'Деньги и траты'], ['an-materials', 'materials', 'Материалы'], ['an-hours', 'equipment', 'Люди и техника'], ['an-queue', 'orders', 'Закрыть заявки']],
  admin: [['adm-moderation', 'orders', 'Модерация заявок'], ['adm-prices', 'calc', 'Прайсы'], ['adm-documents', 'estimate', 'Документы и Excel']],
};
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function hello() {
  const h = new Date().getHours();
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
}

/** Снимок сцены. Новая проявляется поверх прошлой за лучом сканера */
function Scene({ id }) {
  const ref = useRef(null);
  const [layers, setLayers] = useState({ now: id, was: null });
  if (layers.now !== id) setLayers({ now: id, was: layers.now });
  // при прокрутке снимок отстаёт от страницы, шапка приложения темнеет
  useEffect(() => {
    const box = document.querySelector('.qo-scroll');
    const app = document.querySelector('.qo-app');
    if (!box) return undefined;
    let raf = 0;
    const move = () => {
      raf = 0;
      const y = box.scrollTop;
      app.classList.toggle('is-scrolled', y > 150);
      if (ref.current && !still() && y < 500) ref.current.style.transform = `translate3d(0, ${y * 0.35}px, 0)`;
    };
    const on = () => { raf ||= requestAnimationFrame(move); };
    move();
    box.addEventListener('scroll', on, { passive: true });
    return () => { box.removeEventListener('scroll', on); cancelAnimationFrame(raf); app.classList.remove('is-scrolled'); };
  }, []);
  const img = (k, cls) => { const [src, pos] = SCENE[k] || SCENE.customer; return <img src={L + src} alt="" className={cls} style={{ objectPosition: pos }} draggable="false" />; };
  return (
    <div className="qh-scene" aria-hidden="true">
      <div ref={ref} className="qh-scene-move">
        {img(layers.was || layers.now, 'is-was')}
        <div key={layers.now} className="qh-scan">{img(layers.now)}<i /></div>
      </div>
    </div>
  );
}

function Launch({ card, locked, onOpen }) {
  return (
    <button type="button" className="qh-app" onClick={onOpen} data-testid={`m-${card.id}`}>
      <span className="qh-app-ico"><Icon src={card.iconImg} size={40} />{locked && <LockKeyhole size={13} aria-label="нужен вход" />}</span>
      <span>{card.title}</span>
    </button>
  );
}

export default function Home({ user, role, roles, onPickRole, open, go, onChat }) {
  const cards = ROLE_CARDS[role.id];
  const deck = (FEATURED[role.id] || []).map(([id, art, label]) => ({ card: cards.find((c) => c.id === id), art, label })).filter((x) => x.card);
  const rest = cards.filter((c) => !deck.some((d) => d.card.id === c.id));
  const recent = readJson(K_RECENT, []).map((id) => cards.find((c) => c.id === id)).filter(Boolean).slice(0, 4);
  const first = (user?.name || '').split(' ')[0];
  return (
    <div className="qh">
      <header className={`qh-hero${user ? '' : ' is-guest'}`}>
        <Scene id={user ? role.id : 'guest'} />
        <div className="qh-hero-text">
          <h1>{user ? <>{hello()}{first && <>,<br />{first}</>}</> : <>Вся стройка<br />в телефоне</>}</h1>
          <p>{user ? role.desc : 'Сметы, материалы, техника и бригады по всему Казахстану.'}</p>
          {!user && (
            <div className="qh-enter">
              <button type="button" className="qo-btn is-main" onClick={() => open.login()}>Войти</button>
              <button type="button" className="qo-btn" onClick={() => open.register()}>Создать аккаунт</button>
            </div>
          )}
        </div>
      </header>

      {roles.length > 1 && (
        <div className="qo-roles" role="group" aria-label="Роль">
          {roles.map((r) => (
            <button type="button" key={r.id} aria-pressed={r.id === role.id} style={{ '--role': r.color }} onClick={() => onPickRole(r.id)} data-testid={`quick-${r.id}`}>
              <Icon src={r.iconImg} size={34} /><span>{r.shortLabel}</span>
            </button>
          ))}
        </div>
      )}

      <section className={`qh-deck n${deck.length}`} aria-label="Главное">
        {deck.map(({ card, art, label }) => (
          <button type="button" key={card.id} onClick={() => open.card(role.id, card)} data-testid={`m-${card.id}`}>
            <span className="qh-deck-text"><b>{label}</b></span>{!mayOpenCard(user, card) && <LockKeyhole className="qh-lock" size={16} aria-label="нужен вход" />}
            <img src={`${L}svc-${art}.webp`} alt="" className={`art-${art}`} draggable="false" />
          </button>
        ))}
      </section>

      {recent.length > 1 && (
        <section>
          <h2>Недавние</h2>
          <div className="qo-recent">{recent.map((c) => <button type="button" key={c.id} onClick={() => open.card(role.id, c)}><Icon src={c.iconImg} size={26} /><span>{c.title}</span></button>)}</div>
        </section>
      )}

      <section>
        <h2>{rest.length ? 'Ещё модули' : 'Инструменты'}</h2>
        <div className="qh-apps">
          {rest.map((c) => <Launch key={c.id} card={c} locked={!mayOpenCard(user, c)} onOpen={() => open.card(role.id, c)} />)}
          {EXTRA_CARDS.map((c) => <Launch key={c.id} card={c} onOpen={() => open.card(role.id, c)} />)}
        </div>
      </section>

      <button type="button" className="qh-guide" onClick={onChat}>
        <span><b>Спросите LinkVeAI</b><small>Подскажет цену, посчитает ремонт, найдёт товар</small><em>Спросить</em></span>
        {/* тело и кисть — отдельные картинки, как у помощника на сайте: рука двигается сама */}
        <i className="qh-man" aria-hidden="true"><img src="/assistant/guide-body.webp" alt="" draggable="false" /><img className="qh-hand" src="/assistant/guide-hand.webp" alt="" draggable="false" /></i>
      </button>

      <section>
        <div className="qh-head"><h2>Виды работ и цены</h2><button type="button" onClick={() => go('/prices')}>Все {categoriesData.length}<ChevronRight size={16} aria-hidden="true" /></button></div>
        <div className="qh-works">
          {categoriesData.filter((c) => /\/cat_/.test(c.image)).slice(0, 10).map((c) => (
            <button type="button" key={c.slug} onClick={() => go(`/category/${c.slug}`)}>
              <img src={String(c.image || '').replace(/^\/assets\/categories\/cat_([a-z_]+)\.jpg$/, `${L}cat-$1.webp`)} alt="" loading="lazy" draggable="false" />
              <span><b>{c.name}</b><small>{c.priceRange}</small></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
