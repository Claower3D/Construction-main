import React, { useEffect, useRef, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { ROLES, ROLE_CARDS, ROUTABLE_ROLES, toolSlug } from './dashRoles';
import { withCityUrl } from '../utils/cityUrl';
import './dash-panels.css';

// Боковые панели (как в Word/WPS): слева узкая панель ролей (только у админа), рядом — модули роли.
// На ПК обе «плавают» поверх страницы; язычок у левого края открывает и закрывает их с анимацией
// «пружинки», у панели модулей ещё своя кнопка «закрыть». Выбор открыто/закрыто запоминается.

const STORE_KEY = 'qg_side_panels_v2';
const RAIL_W = 96;
const TOOLS_W = 256;

const readStore = () => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (v && typeof v === 'object') return { rail: v.rail !== false, tools: v.tools !== false };
    // прежняя запись: панель ролей там могла значиться скрытой у тех, у кого её ещё не было, — берём только модули
    const old = JSON.parse(localStorage.getItem('qg_side_panels') || 'null');
    if (old && typeof old === 'object') return { rail: true, tools: old.tools !== false };
  } catch { /* приватный режим */ }
  return { rail: true, tools: true };
};

const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const shown = (st) => st === 'open' || st === 'opening';

export const PRIMARY_LABEL = {
  executor: 'Открыть ленту заказов', engineer: 'Открыть панель инженера', manager: 'Открыть CRM',
};
export const PRIMARY_TOOL = {
  engineer: 'ing-main', executor: 'e-feed', manager: 'mgr-crm', crm: 'mgr-crm', company: 'comp-profile', admin: 'adm-prices',
};

export default function DashSidePanels({
  variant = 'dash', railRoles = null, roleObj, cards, selectedItemId = null,
  onSelectRole, onSelectItem, onOverview = null, overviewActive = false, onPrimary, primaryLabel,
}) {
  const hasRail = Array.isArray(railRoles) && railRoles.length > 1;
  const [st, setSt] = useState(() => {
    const s = readStore();
    return { rail: s.rail ? 'open' : 'closed', tools: s.tools ? 'open' : 'closed' };
  });
  const railShown = hasRail && shown(st.rail);
  const toolsShown = shown(st.tools);
  const anyShown = railShown || toolsShown;

  const save = (rail, tools) => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ rail: hasRail ? rail : readStore().rail, tools })); } catch { /* приватный режим */ }
  };
  const go = (cur, open) => {
    if (open) return shown(cur) ? cur : (reduceMotion() ? 'open' : 'opening');
    return shown(cur) ? (reduceMotion() ? 'closed' : 'closing') : cur;
  };
  const setPanels = (rail, tools) => {
    save(rail, tools);
    setSt((cur) => ({ rail: go(cur.rail, rail), tools: go(cur.tools, tools) }));
  };
  // Язычок открывает и закрывает только панель ролей; если её нет (не админ) — панель модулей
  const toggleHandle = () => {
    if (hasRail) setPanels(!railShown, toolsShown);
    else setPanels(false, !toolsShown);
  };
  const handleOpen = hasRail ? railShown : toolsShown;
  const closeTools = () => setPanels(railShown, false);
  const onAnimEnd = (key) => (e) => {
    if (e.target !== e.currentTarget) return;
    setSt((cur) => ({ ...cur, [key]: cur[key] === 'closing' ? 'closed' : cur[key] === 'opening' ? 'open' : cur[key] }));
  };

  // Ширина видимых панелей — для отступа контента (контент остаётся по центру, пока панели не мешают)
  useEffect(() => {
    const w = (railShown ? RAIL_W : 0) + (toolsShown ? TOOLS_W : 0);
    document.documentElement.style.setProperty('--qg-side-w', `${w}px`);
    return () => { document.documentElement.style.setProperty('--qg-side-w', '0px'); };
  }, [railShown, toolsShown]);

  // Верх панелей — под шапкой сайта
  const rootRef = useRef(null);
  useEffect(() => {
    const place = () => {
      const header = variant === 'landing'
        ? document.querySelector('.app-root > header, header.qg-header, header')
        : document.querySelector('.qg-dash-topbar');
      const bottom = header ? Math.max(0, Math.round(header.getBoundingClientRect().bottom)) : 64;
      if (rootRef.current) rootRef.current.style.setProperty('--qg-side-top', `${bottom}px`);
    };
    place();
    window.addEventListener('resize', place);
    const t = setTimeout(place, 400);
    return () => { window.removeEventListener('resize', place); clearTimeout(t); };
  }, [variant]);

  const pickRole = (id) => {
    onSelectRole?.(id);
    if (!toolsShown) setPanels(true, true);
  };

  return (
    <div ref={rootRef} className={`qg-side qg-side--${variant}${anyShown ? ' is-open' : ''}${handleOpen ? ' is-handle-open' : ''}${hasRail ? ' has-rail' : ''}`}>
      <button
        type="button"
        onClick={toggleHandle}
        className="qg-panels-handle"
        aria-expanded={handleOpen}
        aria-label={handleOpen ? 'Скрыть панель' : 'Показать панель'}
        title={handleOpen ? 'Скрыть панель' : 'Показать панель'}
        data-testid="panels-toggle"
      >
        {handleOpen ? <PanelLeftClose size={18} aria-hidden="true" /> : <PanelLeftOpen size={18} aria-hidden="true" />}
      </button>

      {hasRail && (
        <nav className={`qg-role-rail is-${st.rail}`} aria-label="Роль" onAnimationEnd={onAnimEnd('rail')}>
          <ul>
            {railRoles.map((r) => {
              const isActive = roleObj?.id === r.id;
              const count = (ROLE_CARDS[r.id] || []).length;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => pickRole(r.id)}
                    className={`qg-rail-item${isActive ? ' is-active' : ''}`}
                    style={{ '--role-color': r.color }}
                    title={`${r.desc} · ${count} модулей`}
                    data-testid={`role-rail-${r.id}`}
                  >
                    <span className="qg-rail-icon" aria-hidden="true">
                      {r.iconImg ? <img src={r.iconImg} alt="" draggable="false" /> : <span>{r.icon}</span>}
                      {r.badge && <span className="qg-rail-badge">{r.badge}</span>}
                    </span>
                    <span className="qg-rail-label">{r.shortLabel}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      <nav
        className={`qg-tool-panel is-${st.tools}`}
        aria-label={`Модули: ${(roleObj?.shortLabel || '').toLowerCase()}`}
        onAnimationEnd={onAnimEnd('tools')}
      >
        <div className="qg-tool-panel-head" style={{ '--role-color': roleObj?.color }}>
          <p className="qg-tool-panel-role">
            <span>{roleObj?.shortLabel}</span>
            <span className="qg-tool-panel-count">{cards.length} модулей</span>
          </p>
          <button type="button" className="qg-tool-panel-close" onClick={closeTools} aria-label="Закрыть панель модулей" title="Закрыть панель модулей" data-testid="tools-close">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {onPrimary && (
          <button type="button" className="qg-btn qg-btn--primary qg-btn--sm qg-tool-panel-cta" onClick={onPrimary}>
            {primaryLabel}
          </button>
        )}
        {onOverview && (
          <button type="button" className={`qg-tool-link${overviewActive ? ' is-active' : ''}`} aria-current={overviewActive ? 'page' : undefined} onClick={onOverview}>
            <span className="qg-tool-link-icon" aria-hidden="true">⌂</span>
            <span className="qg-tool-link-title">Обзор</span>
          </button>
        )}
        <ul>
          {cards.map((card) => {
            const on = selectedItemId === card.id;
            return (
              <li key={card.id}>
                <button
                  type="button"
                  className={`qg-tool-link${on ? ' is-active' : ''}`}
                  aria-current={on ? 'page' : undefined}
                  onClick={() => onSelectItem(card)}
                  title={card.desc}
                  style={{ '--role-color': roleObj?.color }}
                  data-testid={`tool-panel-${card.id}`}
                >
                  <span className="qg-tool-link-icon" aria-hidden="true">
                    {card.iconImg ? <img src={card.iconImg} alt="" draggable="false" /> : card.icon}
                  </span>
                  <span className="qg-tool-link-title">{card.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

// ── Панели на главной странице ──────────────────────────────────────────────
// Вошёл админ — все роли; вошёл кто-то другой — только модули своей роли; гость — модули заказчика.
const ADMIN_RAIL = ['admin', 'builder', 'customer', 'executor', 'engineer', 'manager', 'analyst'];
const TESTER_RAIL = ['customer', 'executor', 'engineer', 'manager', 'company', 'builder', 'analyst']; // всё, кроме админки
const ownRole = (user) => {
  const r = user?.role;
  if (r === 'crm') return 'manager';
  return ROLE_CARDS[r] ? r : 'customer';
};

export function LandingSidePanels({ currentUser }) {
  const isAdmin = currentUser?.role === 'admin';
  const own = currentUser ? ownRole(currentUser) : 'customer';
  const [roleId, setRoleId] = useState(isAdmin ? 'admin' : own);
  useEffect(() => { setRoleId(isAdmin ? 'admin' : own); }, [isAdmin, own]);
  const roleObj = ROLES.find((r) => r.id === roleId) || ROLES.find((r) => r.id === 'customer');
  const cards = ROLE_CARDS[roleId] || ROLE_CARDS.customer;
  const rail = isAdmin ? ADMIN_RAIL : currentUser?.role === 'tester' ? TESTER_RAIL : null;
  const railRoles = rail ? rail.map((id) => ROLES.find((r) => r.id === id)).filter(Boolean) : null;

  const open = (card) => {
    let url;
    if (roleId === 'analyst' && !isAdmin) url = `/analyst${card ? `/${toolSlug(card.id)}` : ''}`;
    else {
      const base = ROUTABLE_ROLES.includes(roleId) ? roleId : (isAdmin ? 'admin' : (ROUTABLE_ROLES.includes(own) ? own : 'customer'));
      url = `/${base}${card ? `/${toolSlug(card.id)}` : ''}`;
    }
    window.history.pushState({}, '', withCityUrl(url));
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo(0, 0);
  };
  const primary = () => {
    const id = PRIMARY_TOOL[roleId] || 'c-estimate';
    open(cards.find((c) => c.id === id) || cards[0]);
  };

  return (
    <DashSidePanels
      variant="landing"
      railRoles={railRoles}
      roleObj={roleObj}
      cards={cards}
      onSelectRole={setRoleId}
      onSelectItem={open}
      onPrimary={primary}
      primaryLabel={PRIMARY_LABEL[roleId] || 'Начать оценку по фото'}
    />
  );
}
