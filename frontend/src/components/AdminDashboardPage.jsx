import React, { useState, useEffect, lazy, Suspense } from 'react';
import AnimatedBackground from './AnimatedBackground';
import PageLoader from './PageLoader';
import { QazGostMark } from './Header';
import { getAuthToken } from '../services/platformUtils';
import { stripCityPrefix, withCityUrl } from '../utils/cityUrl';
import './dashboard-refresh.css';
import { ROLES, ROLE_CARDS, ROUTABLE_ROLES, DEFAULT_TOOL, toolSlug } from './dashRoles';
import DashSidePanels, { PRIMARY_LABEL, PRIMARY_TOOL } from './DashSidePanels';
export { toolSlug } from './dashRoles';

// Каждый инструмент кабинета — отдельный чанк: открываем меню карточек без загрузки CRM, админки, 3D и т.п.
const EngineerDashboardPage = lazy(() => import('./EngineerDashboardPage'));
const CompanyDashboardPage = lazy(() => import('./CompanyDashboardPage'));
const AdminDashboardModal = lazy(() => import('./AdminDashboardModal'));
const FeaturePageModule = lazy(() => import('./FeaturePageModule'));
const CrmPage = lazy(() => import('./CrmPage'));
const BuildingConstructionPage = lazy(() => import('./BuildingConstructionPage'));

// Карточка «Застройщика» → вкладка страницы строительства
const BUILDER_TABS = {
  'b-schedule': 'schedule', 'b-objects': 'objects', 'b-create': 'create', 'b-wbs': 'works_calc', 'b-audit': 'ai_audit',
  'b-lots': 'lots', 'b-docs': 'docs', 'b-contractors': 'contractors',
};

function moduleFor(id) {
  if (id.endsWith('-scan')) return null; // сканер трещин — обычная страница инструмента, в том числе у инженера
  if (id === 'ing-ai') return null; // просчёт — настоящая смета, та же страница, что у исполнителя
  if (id === 'mgr-reports') return null; // отчёты по продажам — своя страница, а не календарь CRM
  if (id === 'ing-plan') return null; // «План → 3D» — тоже отдельная страница, а не вкладка кабинета инженера
  if (id.startsWith('b-')) return 'builder';
  if (id.startsWith('adm-')) return 'admin_panel';
  if (id.startsWith('comp-')) return 'company';
  if (id.startsWith('ing-') || id === 'c-calendar' || id === 'e-calendar' || id === 'e-works') return 'engineer';
  if (id.startsWith('mgr-')) return 'crm';
  return null;
}

function parseDashPath(pathname = window.location.pathname) {
  const parts = stripCityPrefix(pathname).split('/');
  const base = (parts[1] || '').toLowerCase();
  let slug = '';
  try { slug = decodeURIComponent(parts[2] || '').toLowerCase(); } catch (e) { slug = ''; }
  return { base: base === 'crm' ? 'manager' : base, slug };
}

function findTool(baseRole, slug) {
  if (!slug) return null;
  const own = (ROLE_CARDS[baseRole] || []).find((c) => toolSlug(c.id) === slug);
  if (own) return { role: baseRole, card: own };
  for (const r of ['builder', 'analyst']) {
    const c = (ROLE_CARDS[r] || []).find((x) => toolSlug(x.id) === slug);
    if (c) return { role: r, card: c };
  }
  return null;
}

const defaultCard = (roleId) => {
  const id = DEFAULT_TOOL[roleId];
  return id ? (ROLE_CARDS[roleId] || []).find((c) => c.id === id) || null : null;
};

export default function AdminDashboardPage({ onBackToHome, onOpenEngineer, onOpenPassword, userRole = 'customer', currentUser }) {
  // Начальное состояние — из адреса: /роль или /роль/инструмент
  const [initialRoute] = useState(() => {
    const { base, slug } = parseDashPath();
    const fallbackRole = ['customer', 'executor', 'engineer', 'company', 'manager', 'admin'].includes(userRole)
      ? userRole
      : (['customer', 'executor', 'engineer', 'company', 'manager', 'admin'].includes(currentUser?.role) ? currentUser.role : 'customer');
    const role = ROUTABLE_ROLES.includes(base) ? base : fallbackRole;
    const hit = findTool(role, slug);
    if (hit) return { role: hit.role, card: hit.card, canonical: false };
    // без инструмента в адресе: CRM, админка и компания сразу открывают основной раздел
    return { role, card: defaultCard(role), canonical: true };
  });

  const [selectedRole, setSelectedRole] = useState(initialRoute.role);
  const [selectedItemId, setSelectedItemId] = useState(initialRoute.card ? initialRoute.card.id : null);
  const [selectedItemObject, setSelectedItemObject] = useState(initialRoute.card);
  const [embeddedModule, setEmbeddedModule] = useState(initialRoute.card ? moduleFor(initialRoute.card.id) : null);

  // Mobile sidebar drawer state
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState({});

  const toggleCategoryCollapse = (catId) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  const roles = ROLES;
  const roleCardsData = ROLE_CARDS;

  // Determine effective user role
  const effectiveUserRole = currentUser?.role || userRole || 'customer';

  // Role filtering based on user permissions:
  // Исполнители (Радион, Владимир, Данил) видят ТОЛЬКО «Я Заказчик» и «Я Исполнитель»
  // Наблюдатель: видит всё, что видит администратор, кроме CRM менеджера, и ничего не меняет
  // в «Застройщике» и панели администратора (сервер пускает его туда только на чтение)
  const isObserver = currentUser?.observer === true && !['admin', 'manager', 'crm'].includes(effectiveUserRole);
  const visibleRoles = (() => {
    if (isObserver) {
      return roles.filter(r => ['builder', 'customer', 'executor', 'engineer', 'admin'].includes(r.id));
    }
    if (effectiveUserRole === 'executor' || effectiveUserRole === 'customer') {
      return roles.filter(r => r.id === 'customer' || r.id === 'executor');
    }
    if (effectiveUserRole === 'engineer') {
      return roles.filter(r => ['customer', 'executor', 'engineer'].includes(r.id));
    }
    if (effectiveUserRole === 'manager' || effectiveUserRole === 'crm') {
      return roles.filter(r => ['customer', 'executor', 'manager'].includes(r.id));
    }
    if (effectiveUserRole === 'tester') {
      return roles.filter(r => ['builder', 'customer', 'executor', 'engineer', 'manager', 'company', 'analyst'].includes(r.id));
    }
    if (effectiveUserRole === 'admin' || effectiveUserRole === 'builder') {
      return roles.filter(r => ['builder', 'customer', 'executor', 'engineer', 'manager', 'analyst'].includes(r.id));
    }
    return roles.filter(r => r.id === 'customer' || r.id === 'executor');
  })();

  // Переключать роли могут администратор, тестировщик (все роли, кроме админки) и наблюдатель (он видит то же, что админ, только на чтение)
  const canSwitchRoles = effectiveUserRole === 'admin' || effectiveUserRole === 'tester' || isObserver;
  const railRoles = effectiveUserRole === 'admin'
    ? [roles.find((r) => r.id === 'admin'), ...visibleRoles.filter((r) => r.id !== 'admin')].filter(Boolean)
    : visibleRoles;
  // Панели слева на ПК можно скрыть, выбор запоминается

  const activeRoleObj = roles.find((r) => r.id === selectedRole) || visibleRoles.find(r => r.id === selectedRole) || visibleRoles[0] || roles[0];
  const activeCards = roleCardsData[selectedRole] || roleCardsData.customer;

  // Показать роль/инструмент (без смены адреса)
  const applyRoute = (roleId, card) => {
    setSelectedRole(roleId);
    setIsMobileSidebarOpen(false);
    if (card) {
      setSelectedItemId(card.id);
      setSelectedItemObject(card);
      setEmbeddedModule(moduleFor(card.id));
    } else {
      setSelectedItemId(null);
      setSelectedItemObject(null);
      setEmbeddedModule(null);
    }
  };

  // Адрес страницы: у «Застройщика» и «Аналитика» своего раздела нет — они живут под текущим кабинетом
  const baseFor = (roleId) => {
    if (ROUTABLE_ROLES.includes(roleId)) return roleId;
    const cur = parseDashPath().base;
    if (ROUTABLE_ROLES.includes(cur)) return cur;
    return ROUTABLE_ROLES.includes(userRole) ? userRole : 'customer';
  };
  const urlFor = (roleId, card) => `/${baseFor(roleId)}${card ? `/${toolSlug(card.id)}` : ''}`;

  // Перейти на страницу инструмента (или к списку инструментов роли) с записью в историю браузера
  const navigate = (roleId, card, { replace = false } = {}) => {
    applyRoute(roleId, card);
    const url = urlFor(roleId, card);
    if (stripCityPrefix(window.location.pathname) !== url) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', withCityUrl(url));
    }
    window.scrollTo(0, 0);
  };

  // Адрес без инструмента у CRM/админки/компании → сразу адрес их основного раздела; неизвестный инструмент → адрес роли
  useEffect(() => {
    const url = urlFor(initialRoute.role, initialRoute.card);
    if (initialRoute.canonical && stripCityPrefix(window.location.pathname) !== url) {
      window.history.replaceState({}, '', withCityUrl(url));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // «Назад/Вперёд» в браузере внутри кабинета
  useEffect(() => {
    const onPop = () => {
      const { base, slug } = parseDashPath();
      if (!ROUTABLE_ROLES.includes(base)) return; // ушли из кабинета — это решает App
      const hit = findTool(base, slug);
      applyRoute(hit ? hit.role : base, hit ? hit.card : null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleSelectRole = (roleKey) => navigate(roleKey, defaultCard(roleKey));
  const handleSelectItem = (item) => navigate(selectedRole, item);
  const handleBackToCardMenu = () => navigate(selectedRole, null);

  const isInnerToolActive = !!(embeddedModule || selectedItemObject || selectedItemId);

  // Заголовок вкладки браузера — название страницы
  useEffect(() => {
    const prev = document.title;
    return () => { document.title = prev; };
  }, []);
  useEffect(() => {
    const roleObj = ROLES.find((r) => r.id === selectedRole);
    document.title = selectedItemObject
      ? `${selectedItemObject.title} — QazGost AI`
      : `Кабинет${roleObj ? `: ${roleObj.shortLabel.toLowerCase()}` : ''} — QazGost AI`;
  }, [selectedItemObject, selectedRole]);

  // Keyboard shortcut: Escape to return to card cockpit
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isInnerToolActive) {
        handleBackToCardMenu();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInnerToolActive, selectedRole]);

  const handlePrimaryRoleAction = () => {
    const primaryId = PRIMARY_TOOL[selectedRole] || 'c-estimate';
    const card = activeCards.find((c) => c.id === primaryId) || activeCards[0];
    if (card) handleSelectItem(card);
  };

  return (
    <div className="admin-redesign-layout" style={{ minHeight: '100vh', width: '100vw', overflowX: 'hidden', position: 'relative' }}>
      {/* 3D Holographic Background with BIM Skyline & Electricity */}
      <AnimatedBackground />

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MOBILE DRAWER SIDEBAR (Only visible when toggled on mobile) */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div 
        className={`mobile-sidebar-backdrop ${isMobileSidebarOpen ? 'active' : ''}`}
        onClick={() => setIsMobileSidebarOpen(false)}
      />

      <aside className={`admin-redesign-sidebar mobile-drawer ${isMobileSidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div 
              className="sidebar-brand" 
              onClick={() => {
                handleBackToCardMenu();
                setIsMobileSidebarOpen(false);
              }}
              style={{ cursor: 'pointer', marginBottom: 0 }}
              title="На главный экран"
            >
              <QazGostMark size={40} />
              <div>QazGost <span style={{ color: '#b9a4ff' }}>AI</span></div>
            </div>
            <button 
              onClick={() => setIsMobileSidebarOpen(false)}
              className="sidebar-close-btn"
              title="Закрыть меню"
            >
              ✕
            </button>
          </div>

          <div style={{ fontSize: '0.72rem', color: '#a39cc2', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: '900', marginBottom: '0.6rem' }}>
            ВЫБРАТЬ ДАШБОРД
          </div>

          {/* Mobile Role Switcher Grid */}
          {canSwitchRoles && <div className="mobile-role-selector-grid" style={{ gridTemplateColumns: `repeat(${Math.min(railRoles.length, 3)}, 1fr)` }}>
            {railRoles.map(r => (
              <button
                key={r.id}
                className={`mobile-role-btn ${selectedRole === r.id ? 'active' : ''}`}
                onClick={() => handleSelectRole(r.id)}
                style={{
                  borderColor: selectedRole === r.id ? r.color : 'rgba(255, 255, 255, 0.1)',
                  boxShadow: selectedRole === r.id ? `0 0 12px ${r.glow}` : 'none',
                  flexDirection: 'column',
                  padding: '8px 4px'
                }}
              >
                {r.iconImg ? (
                  <img src={r.iconImg} alt="" className="qg-mobile-role-icon3d" draggable="false" aria-hidden="true" />
                ) : (
                  <span style={{ fontSize: '1.2rem' }}>{r.icon}</span>
                )}
                <span style={{ fontSize: '0.75rem' }}>{r.shortLabel}</span>
                {selectedRole === r.id && <span style={{ color: r.color, fontWeight: '900', fontSize: '0.8rem' }}>✓</span>}
              </button>
            ))}
          </div>}
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-category">
            <div className="sidebar-category-header">
              <span>{activeRoleObj.icon} РАЗДЕЛЫ {activeRoleObj.shortLabel.toUpperCase()}</span>
            </div>
            <div className="sidebar-items-group">
              {activeCards.map(item => (
                <button
                  type="button"
                  key={item.id}
                  className={`sidebar-item ${selectedItemId === item.id ? 'active' : ''}`}
                  aria-current={selectedItemId === item.id ? 'page' : undefined}
                  onClick={() => handleSelectItem(item)}
                >
                  {item.iconImg ? (
                    <img src={item.iconImg} alt="" className="qg-sidebar-icon3d" draggable="false" aria-hidden="true" />
                  ) : (
                    <span style={{ fontSize: '1.1rem' }} aria-hidden="true">{item.icon}</span>
                  )}
                  <span>{item.title}</span>
                </button>
              ))}
            </div>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontSize: '0.8rem', color: '#a39cc2' }}>
            <span className="online-ai-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
              <span className="live-dot" /> Online AI 2.0
            </span>
            <div style={{ fontSize: '0.75rem', color: '#cbc5e3', lineHeight: '1.3' }}>
              Система активна и готова к работе.
            </div>
          </div>
        </div>
      </aside>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* MAIN COCKPIT & WORKSPACE                                    */}
      {/* ─────────────────────────────────────────────────────────── */}
      <main className="admin-redesign-main full-width-workspace" style={{ width: '100%', flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 5 }}>
        
        {/* Шапка кабинета (липкая) */}
        <header className="main-top-header modern-topbar qg-dash-topbar">
          <div className="topbar-left-group">
            <a href="/" className="qg-dash-brand" onClick={(e) => { e.preventDefault(); onBackToHome(); }} aria-label="QazGost AI — на главную">
              <QazGostMark size={42} />
              <span className="qg-dash-brand-text">
                <span className="qg-dash-brand-title">QazGost AI</span>
              </span>
            </a>
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="mobile-menu-trigger-btn"
              aria-label="Открыть меню разделов"
            >
              <span aria-hidden="true">☰</span>
              <span className="btn-text-mobile">Меню</span>
            </button>

            {isInnerToolActive ? (
              <button onClick={handleBackToCardMenu} className="btn-back-to-cards qg-dash-back" title="Вернуться ко всем разделам (Esc)">
                <span aria-hidden="true">←</span>
                <span>Все разделы</span>
              </button>
            ) : (
              <button onClick={onBackToHome} className="btn-back-to-cards qg-dash-back" title="На главную страницу">
                <span aria-hidden="true">←</span>
                <span>На главную</span>
              </button>
            )}

            <nav className="header-breadcrumbs-box qg-dash-crumbs" aria-label="Путь">
              <span className="qg-dash-crumb-role" style={{ '--role-color': activeRoleObj.color }}>{activeRoleObj.shortLabel}</span>
              {selectedItemObject && (
                <>
                  <span className="qg-dash-crumb-sep" aria-hidden="true">/</span>
                  <span className="qg-dash-crumb-item" aria-current="page">{selectedItemObject.title}</span>
                </>
              )}
            </nav>
          </div>

          <div className="topbar-right-group">
            {currentUser?.name && <span className="qg-dash-user" title={currentUser.email || ''}>{currentUser.name}</span>}
            {/* Смена пароля — только у аккаунтов с серверной сессией (у общих аккаунтов команды её нет) */}
            {onOpenPassword && getAuthToken() && (
              <button onClick={onOpenPassword} className="qg-btn qg-btn--ghost qg-btn--sm qg-dash-pass" data-testid="open-password">Сменить пароль</button>
            )}
            <button onClick={onBackToHome} className="qg-btn qg-btn--ghost qg-btn--sm qg-dash-site">На сайт</button>
          </div>
        </header>

        {/* ────────────────────────────────────────────────────────── */}
        {/* WORKSPACE: INNER TOOL OR FULL CARD DASHBOARD               */}
        {/* ────────────────────────────────────────────────────────── */}
        <div className="qg-dash-shell">
        <DashSidePanels
          variant="dash"
          railRoles={canSwitchRoles ? railRoles : null}
          roleObj={activeRoleObj}
          cards={activeCards}
          selectedItemId={selectedItemId}
          onSelectRole={handleSelectRole}
          onSelectItem={handleSelectItem}
          onOverview={handleBackToCardMenu}
          overviewActive={!isInnerToolActive}
          onPrimary={handlePrimaryRoleAction}
          primaryLabel={PRIMARY_LABEL[selectedRole] || 'Начать оценку по фото'}
        />
        <div className={`qg-dash-workspace${isInnerToolActive ? ' is-tool' : ''}`}>

          {/* 1. INNER TOOL VIEW */}
          {isInnerToolActive && (
            <div style={{ width: '100%', minHeight: '85vh' }}>
              <Suspense fallback={<PageLoader label="Загружаем инструмент…" />}>
              {embeddedModule === 'engineer' && (
                <EngineerDashboardPage
                  key={selectedRole + '_' + selectedItemId}
                  hideHeader={true}
                  initialTab={
                    selectedItemId === 'ing-main' ? 'overview' :
                    selectedItemId === 'ing-requests' ? 'requests' :
                    (selectedItemId === 'ing-objects' || selectedItemId === 'e-works') ? 'objects' :
                    (selectedItemId === 'ing-calendar' || selectedItemId === 'c-calendar' || selectedItemId === 'e-calendar') ? 'calendar' :
                    selectedItemId === 'ing-expenses' ? 'expenses' :
                    'calendar'
                  }
                  onBackToHome={handleBackToCardMenu}
                  viewRole={selectedRole}
                  currentUser={currentUser}
                  onOpenTool={(id) => { const card = Object.values(ROLE_CARDS).flat().find((x) => x.id === id); if (card) navigate(selectedRole, card); }}
                />
              )}

              {embeddedModule === 'admin_panel' && (
                <AdminDashboardModal 
                  isOpen={true} 
                  inline={true} 
                  startTab={selectedItemId.replace('adm-', '')} 
                  onClose={handleBackToCardMenu} 
                  currentUser={currentUser} 
                  userRole={userRole} 
                  readOnly={isObserver}
                />
              )}

              {embeddedModule === 'builder' && (
                <div style={{ height: '100%', width: '100%', minHeight: '80vh', position: 'relative' }}>
                  <BuildingConstructionPage onBack={handleBackToCardMenu} hideHeader={false} readOnly={isObserver} initialTab={BUILDER_TABS[selectedItemId]} />
                </div>
              )}

              {embeddedModule === 'crm' && (
                <div style={{ height: '100%', width: '100%', minHeight: '80vh', position: 'relative' }}>
                  <CrmPage onBackToHome={handleBackToCardMenu} currentUser={currentUser} />
                </div>
              )}

              {embeddedModule === 'company' && (
                <CompanyDashboardPage 
                  currentUser={currentUser} 
                  initialTab={
                    selectedItemId === 'comp-employees' ? 'employees' :
                    selectedItemId === 'comp-stats' ? 'stats' :
                    selectedItemId === 'comp-tree' ? 'tree' : 'profile'
                  }
                />
              )}

              {!embeddedModule && selectedItemObject && (
                <FeaturePageModule
                  itemData={selectedItemObject}
                  onBack={handleBackToCardMenu}
                  currentUser={currentUser}
                  onOpenTool={(id) => {
                    const card = (ROLE_CARDS[selectedRole] || []).find((c) => c.id === id)
                      || Object.values(ROLE_CARDS).flat().find((c) => c.id === id);
                    if (card) navigate(selectedRole, card);
                  }}
                  onOpenAdminTab={(tab) => {
                    const card = (ROLE_CARDS.admin || []).find((c) => c.id === `adm-${tab}`);
                    if (card) navigate('admin', card);
                  }}
                />
              )}
              </Suspense>
            </div>
          )}

          {/* 2. Меню разделов кабинета */}
          {!isInnerToolActive && (
            <div className="qg-cockpit">
              <div className="qg-cockpit-head">
                <p className="qg-cockpit-pill"><span className="qg-cockpit-dot" aria-hidden="true" />Кабинет: {activeRoleObj.shortLabel.toLowerCase()} • нормы СНиП и ГОСТ РК</p>
                <h1>
                  {currentUser?.name
                    ? <><span className="qg-cockpit-name">{currentUser.name.split(' ')[0]}</span>, что делаем сегодня?</>
                    : 'Ваш кабинет'}
                </h1>
                <p>{canSwitchRoles ? 'Выберите роль и инструмент. Фото объекта превращается в смету, акт о дефектах или заказ для бригады.' : 'Выберите инструмент. Фото объекта превращается в смету, акт о дефектах или заказ для бригады.'}</p>
              </div>

              <p className="qg-cockpit-hint">Выберите модуль на панели слева</p>
              <section aria-labelledby="qg-tools-title" className="qg-tools-section">
                <div className="qg-tools-head">
                  <h2 id="qg-tools-title">Инструменты: {activeRoleObj.shortLabel.toLowerCase()}</h2>
                  <button type="button" className="qg-btn qg-btn--primary qg-btn--sm" onClick={handlePrimaryRoleAction}>
                    {selectedRole === 'executor' ? 'Открыть ленту заказов' : selectedRole === 'engineer' ? 'Открыть панель инженера' : selectedRole === 'manager' ? 'Открыть CRM' : 'Начать оценку по фото'}
                  </button>
                </div>
                <ul className="qg-tools-grid">
                  {activeCards.map(card => {
                    const handleToolTilt = (e) => {
                      const el = e.currentTarget;
                      const rect = el.getBoundingClientRect();
                      if (!rect.width || !rect.height) return;
                      const px = (e.clientX - rect.left) / rect.width;
                      const py = (e.clientY - rect.top) / rect.height;
                      el.style.setProperty('--rx', `${((0.5 - py) * 9).toFixed(2)}deg`);
                      el.style.setProperty('--ry', `${((px - 0.5) * 11).toFixed(2)}deg`);
                      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
                      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
                    };
                    const resetToolTilt = (e) => {
                      const el = e.currentTarget;
                      el.style.setProperty('--rx', '0deg');
                      el.style.setProperty('--ry', '0deg');
                    };
                    return (
                      <li key={card.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectItem(card)}
                          onMouseMove={handleToolTilt}
                          onMouseLeave={resetToolTilt}
                          className="qg-tool"
                          style={{ '--role-color': activeRoleObj.color }}
                        >
                          <div className="qg-tool-top">
                            <span className="qg-tool-stage" aria-hidden="true">
                              <span className="qg-tool-pedestal" />
                              {card.iconImg ? (
                                <img src={card.iconImg} alt="" className="qg-tool-icon3d" draggable="false" />
                              ) : (
                                <span className="qg-tool-emoji">{card.icon}</span>
                              )}
                            </span>
                            {card.tag && <span className="qg-tool-tag">{card.tag}</span>}
                          </div>
                          <span className="qg-tool-body">
                            <span className="qg-tool-title">{card.title}</span>
                            <span className="qg-tool-desc">{card.desc}</span>
                          </span>
                          <span className="qg-tool-foot">
                            <span className="qg-tool-action">{card.btnText.replace(/^[^\p{L}\p{N}]+/u, '')}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          )}

        </div>
        </div>
      </main>
    </div>
  );
}
