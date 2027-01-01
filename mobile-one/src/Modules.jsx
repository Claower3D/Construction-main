import React, { useEffect, useMemo, useRef } from 'react';
import { ChevronRight, LockKeyhole, Search, X } from 'lucide-react';
import { EXTRA_CARDS, ROLE_CARDS, mayOpenCard, searchModules } from './modules.js';
import { Icon } from './ui.jsx';
import { groupCards, photoOf } from './groups.js';

function Photo({ card, wide, locked, onOpen }) {
  return (
    <button type="button" className={`qm-tile${wide ? ' is-wide' : ''}`} onClick={onOpen} data-testid={`r-${card.id}`}>
      <img className="qm-photo" src={photoOf(card.id)} alt="" loading="lazy" draggable="false" />
      <span className="qm-ico"><Icon src={card.iconImg} size={wide ? 46 : 38} /></span>
      {locked && <LockKeyhole className="qh-lock" size={16} aria-label="нужен вход" />}
      <span className="qm-text"><b>{card.title}</b>{wide && <small>{card.desc}</small>}</span>
    </button>
  );
}

export default function Modules({ user, role, roles, onPickRole, query, setQuery, open }) {
  const hits = useMemo(() => searchModules(user, query), [user, query]);
  const groups = useMemo(() => groupCards(role.id, ROLE_CARDS[role.id]), [role.id]);
  const strip = useRef(null);
  useEffect(() => { strip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [role.id]);
  const grid = (cards, rid) => (
    <div className="qm-grid">
      {cards.map((c, i) => <Photo key={c.id} card={c} wide={i === 0 || (cards.length % 2 === 0 && i === cards.length - 1)} locked={!mayOpenCard(user, c)} onOpen={() => open.card(rid, c)} />)}
    </div>
  );
  return (
    <div className="qm">
      <h1>Что нужно сделать?</h1>
      <div className="qm-bar">
        <label className="qo-search"><Search size={18} aria-hidden="true" /><input type="search" value={query} onChange={(e) => { setQuery(e.target.value); const el = document.querySelector('.qo-scroll'); if (el) el.scrollTop = 0; }} placeholder="Смета, техника, календарь" aria-label="Найти модуль" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить"><X size={18} /></button>}</label>
        {roles.length > 1 && !query.trim() && (
          <div className="qm-roles" role="group" aria-label="Роль" ref={strip}>
            {roles.map((r) => (
              <button type="button" key={r.id} aria-pressed={r.id === role.id} style={{ '--role': r.color }} onClick={() => onPickRole(r.id)} data-testid={`mr-${r.id}`}>
                <Icon src={r.iconImg} size={26} /><span>{r.shortLabel}</span><small>{ROLE_CARDS[r.id].length}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      {query.trim() ? (
        hits.length ? (
          <div className="qm-found">
            {hits.map((m) => (
              <button type="button" key={`${m.role?.id}-${m.card.id}`} onClick={() => open.card(m.role?.id, m.card)} data-testid={`s-${m.card.id}`}>
                <img src={photoOf(m.card.id)} alt="" loading="lazy" draggable="false" />
                <span><b>{m.card.title}</b><small>{roles.length > 1 && m.role ? m.role.shortLabel : m.card.desc}</small></span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : <div className="qo-empty"><h2>Ничего не нашлось</h2><p>Попробуйте другое слово, например «заказы» или «календарь».</p></div>
      ) : (
        <div key={role.id} className="qm-list">
          {groups.map((g) => <section key={g.title} data-role={role.id}>{g.title && <h2>{g.title}</h2>}{grid(g.cards, role.id)}</section>)}
          <section data-role="extra"><h2>Инструменты для всех</h2>{grid(EXTRA_CARDS, role.id)}</section>
        </div>
      )}
    </div>
  );
}
