import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Home as House, LayoutGrid, LogOut, MessageCircle, Search, UserRound, WifiOff, X, ChevronsUpDown, Check } from 'lucide-react';
import DashTool from '@site/components/DashTool';
import PageLoader from '@site/components/PageLoader';
import WinterDecor from '@site/winter/WinterDecor';
import LangSwitch from '@site/components/LangSwitch';
import { PRIMARY_LABEL, PRIMARY_TOOL } from '@site/components/DashSidePanels';
import { roleAccess, toolSlug } from '@site/components/dashRoles';
import { categoriesData } from '@site/data/categoriesData';
import { LEGAL_DOCS, LEGAL_OPERATOR } from '@site/data/legal';
import { withCityUrl } from '@site/utils/cityUrl';
import { EXTRA_CARDS, ROLES, ROLE_CARDS, homeRole, mayOpenCard, parsePath, pathFor, rolesOf, searchModules } from './modules.js';
import { checkSession, clearUser, readUser, writeUser } from './session.js';
import { closeDoc, installDocViewer } from './docViewer.js';
import { onNotify, openExternal } from './native.js';

const LoginPage = lazy(() => import('@site/components/LoginPage'));
const RegisterPage = lazy(() => import('@site/components/RegisterPage'));
const ChangePasswordPage = lazy(() => import('@site/components/ChangePasswordPage'));
const LegalPage = lazy(() => import('@site/components/LegalPage'));
const EngineeringCalcPage = lazy(() => import('@site/components/EngineeringCalcPage'));
const LiDARScanPage = lazy(() => import('@site/components/LiDARScanPage'));
const PriceCatalogSection = lazy(() => import('@site/components/PriceCatalogSection'));
const CategoryTemplatePage = lazy(() => import('@site/components/CategoryTemplatePage'));
const AiAssistantWidget = lazy(() => import('@site/components/AiAssistantWidget'));

export const APP_VERSION = '3.1';
const K_ROLE = 'qazgost_one_role';
const K_RECENT = 'qazgost_one_recent';
const readJson = (k, fb) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch { return fb; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память телефона заполнена */ } };
const scroller = () => document.querySelector('.qo-scroll');

/** Ошибка в одном модуле не должна закрывать всё приложение */
class Guard extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('Модуль упал:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="qo-empty" role="alert">
        <h2>Модуль не открылся</h2>
        <p>{navigator.onLine === false ? 'Нет интернета. Подключитесь и попробуйте ещё раз.' : 'Попробуйте ещё раз. Если не поможет, напишите нам в WhatsApp из раздела «Профиль».'}</p>
        <button type="button" className="qo-btn" onClick={() => window.location.reload()}>Открыть ещё раз</button>
      </div>
    );
  }
}

const Icon = ({ src, size = 44 }) => <img src={src} alt="" width={size} height={size} draggable="false" loading="lazy" />;

function Tile({ card, onOpen, locked }) {
  return (
    <button type="button" className="qo-tile" onClick={onOpen} data-testid={`m-${card.id}`}>
      <Icon src={card.iconImg} />
      <span>{card.title}</span>
      {locked && <small>нужен вход</small>}
    </button>
  );
}

function Row({ card, role, onOpen }) {
  return (
    <button type="button" className="qo-row" onClick={onOpen} data-testid={`r-${card.id}`}>
      <Icon src={card.iconImg} size={38} />
      <span><b>{card.title}</b><small>{role ? `${role.shortLabel}. ` : ''}{card.desc}</small></span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

function Home({ user, role, roles, onPickRole, open }) {
  const cards = ROLE_CARDS[role.id];
  const recent = readJson(K_RECENT, []).map((id) => cards.find((c) => c.id === id)).filter(Boolean).slice(0, 4);
  const primary = cards.find((c) => c.id === (PRIMARY_TOOL[role.id] || 'c-estimate')) || cards[0];
  return (
    <div className="qo-page">
      <div className="qo-hello">
        <h1>{user ? `${(user.name || 'Здравствуйте').split(' ')[0]}, что делаем сегодня?` : 'Строительство в одном приложении'}</h1>
        {roles.length > 1 && (
          <div className="qo-roles" role="group" aria-label="Роль">
            {roles.map((r) => (
              <button type="button" key={r.id} aria-pressed={r.id === role.id} style={{ '--role': r.color }} onClick={() => onPickRole(r.id)} data-testid={`quick-${r.id}`}>
                <Icon src={r.iconImg} size={34} /><span>{r.shortLabel}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {!user && (
        <div className="qo-guest">
          <p>Каталоги и калькуляторы открыты без входа. Сметы, заказы и календарь станут доступны после входа.</p>
          <div><button type="button" className="qo-btn is-main" onClick={() => open.login()}>Войти</button><button type="button" className="qo-btn" onClick={() => open.register()}>Создать аккаунт</button></div>
        </div>
      )}
      {user && primary && (
        <button type="button" className="qo-primary" onClick={() => open.card(role.id, primary)}>
          <span><b>{PRIMARY_LABEL[role.id] || primary.title}</b><small>{primary.desc}</small></span>
          <Icon src={primary.iconImg} size={64} />
        </button>
      )}
      {recent.length > 1 && (
        <section><h2>Недавние</h2>
          <div className="qo-recent">{recent.map((c) => <button type="button" key={c.id} onClick={() => open.card(role.id, c)}><Icon src={c.iconImg} size={26} /><span>{c.title}</span></button>)}</div>
        </section>
      )}
      <section>
        <h2>{roles.length > 1 ? `Модули: ${role.shortLabel.toLowerCase()}` : 'Модули'}</h2>
        <div className="qo-grid">{cards.map((c) => <Tile key={c.id} card={c} locked={!mayOpenCard(user, c)} onOpen={() => open.card(role.id, c)} />)}</div>
      </section>
      <section>
        <h2>Инструменты для всех</h2>
        <div className="qo-grid">{EXTRA_CARDS.map((c) => <Tile key={c.id} card={c} onOpen={() => open.card(role.id, c)} />)}</div>
      </section>
    </div>
  );
}

function AllModules({ user, roles, query, setQuery, open }) {
  const hits = useMemo(() => searchModules(user, query), [user, query]);
  return (
    <div className="qo-page">
      <label className="qo-search"><Search size={18} aria-hidden="true" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти модуль: смета, техника, склад" aria-label="Найти модуль" />
        {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить"><X size={18} /></button>}</label>
      {query.trim() ? (
        hits.length ? <div className="qo-list">{hits.map((m) => <Row key={`${m.role?.id}-${m.card.id}`} card={m.card} role={roles.length > 1 ? m.role : null} onOpen={() => open.card(m.role?.id, m.card)} />)}</div>
          : <div className="qo-empty"><h2>Ничего не нашлось</h2><p>Попробуйте другое слово, например «заказы» или «календарь».</p></div>
      ) : [...roles, null].map((r) => {
        const cards = r ? ROLE_CARDS[r.id] : EXTRA_CARDS;
        return (
          <section key={r?.id || 'extra'} data-role={r?.id || 'extra'}>
            <h2 className="qo-group">{r && <Icon src={r.iconImg} size={26} />}{r ? r.shortLabel : 'Инструменты для всех'}<small>{cards.length}</small></h2>
            <div className="qo-list">{cards.map((c) => <Row key={c.id} card={c} onOpen={() => open.card(r?.id, c)} />)}</div>
          </section>
        );
      })}
    </div>
  );
}

function Profile({ user, role, open, onLogout, go }) {
  const anketa = (ROLE_CARDS[role.id] || []).find((c) => c.id.endsWith('-profile'));
  const Item = ({ label, hint, onClick }) => <button type="button" className="qo-item" onClick={onClick}><span><b>{label}</b>{hint && <small>{hint}</small>}</span><ChevronRight size={18} aria-hidden="true" /></button>;
  return (
    <div className="qo-page">
      <div className="qo-me">
        <span className="qo-ava" aria-hidden="true">{(user?.name || 'Г').trim()[0]?.toUpperCase()}</span>
        <div><h1>{user ? user.name || user.email : 'Вы вошли как гость'}</h1><p>{user ? user.email : 'Войдите, чтобы сохранять сметы и заказы'}</p></div>
      </div>
      {!user && <div className="qo-guest"><div><button type="button" className="qo-btn is-main" onClick={() => open.login()}>Войти</button><button type="button" className="qo-btn" onClick={() => open.register()}>Создать аккаунт</button></div></div>}
      <section className="qo-items">
        {user && anketa && <Item label={anketa.title} hint={anketa.desc} onClick={() => open.card(role.id, anketa)} />}
        {user && <Item label="Сменить пароль" onClick={() => go('/password')} />}
        <Item label="Написать в поддержку" hint={`WhatsApp ${LEGAL_OPERATOR.whatsapp}`} onClick={() => openExternal(LEGAL_OPERATOR.whatsappUrl)} />
      </section>
      <section><h2>Язык</h2><LangSwitch variant="list" className="qo-lang" /></section>
      <section><h2>Документы</h2><div className="qo-items">{Object.values(LEGAL_DOCS).map((d) => <Item key={d.path} label={d.title} onClick={() => go(d.path)} />)}</div></section>
      {user && <button type="button" className="qo-btn qo-out" onClick={onLogout}><LogOut size={18} aria-hidden="true" />Выйти из аккаунта</button>}
      <p className="qo-ver">QazGost One {APP_VERSION}</p>
    </div>
  );
}

function RoleSheet({ roles, current, stays, onPick, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('[aria-current]')?.focus(); }, []);
  return (
    <div className="qo-sheet-wrap" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="qo-sheet" role="dialog" aria-modal="true" aria-label="Выбор роли" ref={ref}>
        <div className="qo-sheet-head"><h2>Кем работаем</h2><button type="button" onClick={onClose} aria-label="Закрыть"><X size={20} /></button></div>
        {roles.map((r) => (
          <button type="button" key={r.id} className="qo-sheet-role" aria-current={r.id === current ? 'true' : undefined} style={{ '--role': r.color }} onClick={() => onPick(r.id)} data-testid={`role-${r.id}`}>
            <Icon src={r.iconImg} size={42} /><span><b>{r.shortLabel}</b><small>{r.id !== current && stays?.(r.id) ? 'Этот же модуль останется открытым' : r.desc}</small></span>{r.id === current && <Check size={20} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function OneApp() {
  const [user, setUser] = useState(readUser);
  const roles = useMemo(() => rolesOf(user), [user]);
  const [roleId, setRoleId] = useState(() => readJson(K_ROLE, null));
  const role = roles.find((r) => r.id === roleId) || roles.find((r) => r.id === homeRole(user)) || roles[0];
  const [path, setPath] = useState(() => window.location.pathname + window.location.search);
  const [tab, setTab] = useState('home');
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState(false);
  const [note, setNote] = useState(null);
  const [offline, setOffline] = useState(navigator.onLine === false);
  const [chat, setChat] = useState(false); // помощник грузится при первом открытии
  const stack = useRef([]); // откуда пришли: [{ path, tab, y }]
  const afterLogin = useRef('');
  const here = useRef(path);
  const noteTimer = useRef(0);

  const route = useMemo(() => parsePath(path.split('?')[0], user), [path, user]);
  const tool = route.view === 'tool' ? route : null;

  const show = useCallback((next, y = 0) => {
    here.current = next;
    setPath(next);
    requestAnimationFrame(() => requestAnimationFrame(() => { const el = scroller(); if (el) el.scrollTop = y; }));
  }, []);
  const go = useCallback((to, { replace = false } = {}) => {
    if (!replace) stack.current.push({ path: here.current, tab, y: scroller()?.scrollTop || 0 });
    window.history.replaceState({}, '', withCityUrl(to));
    show(window.location.pathname + window.location.search);
  }, [show, tab]);

  // «Назад»: сначала закрываем то, что открыто поверх экрана, потом возвращаемся на прошлый экран. false — выйти из приложения
  const back = useCallback(() => {
    if (closeDoc()) return true;
    if (sheet) { setSheet(false); return true; }
    const modal = [...document.querySelectorAll('[role="dialog"], .modal-overlay, .modal-backdrop')].filter((m) => m.offsetParent !== null || getComputedStyle(m).position === 'fixed').pop();
    if (modal) {
      const btn = [...modal.querySelectorAll('button')].find((b) => /^(закрыть|close|×|✕)/i.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
      if (btn) btn.click(); else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return true;
    }
    const prev = stack.current.pop();
    if (prev) {
      window.history.replaceState({}, '', prev.path);
      setTab(prev.tab);
      show(prev.path, prev.y);
      return true;
    }
    if (route.view !== 'home') { go('/', { replace: true }); return true; }
    if (tab !== 'home') { setTab('home'); return true; }
    return false;
  }, [sheet, route.view, tab, go, show]);
  useEffect(() => { window.__qgBack = () => (back() ? 'ok' : 'exit'); return () => { delete window.__qgBack; }; }, [back]);

  // модули сайта сами меняют адрес (pushState + событие popstate) — подхватываем
  useEffect(() => {
    const onPop = () => {
      const now = window.location.pathname + window.location.search;
      if (now === here.current) return;
      stack.current.push({ path: here.current, tab, y: scroller()?.scrollTop || 0 });
      show(now);
    };
    const onAuth = (e) => go(e.detail?.mode === 'register' ? '/register' : '/login');
    const net = () => setOffline(navigator.onLine === false);
    const onSync = (e) => say({ text: e.detail?.message || 'Не удалось сохранить на сервере. Проверьте интернет.' });
    window.addEventListener('popstate', onPop);
    window.addEventListener('qazgost_open_auth', onAuth);
    window.addEventListener('qazgost_sync_error', onSync);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('qazgost_open_auth', onAuth);
      window.removeEventListener('qazgost_sync_error', onSync);
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, show, tab]);

  const say = useCallback((n) => { clearTimeout(noteTimer.current); setNote(n); noteTimer.current = setTimeout(() => setNote(null), 9000); }, []);
  useEffect(() => { installDocViewer(); return onNotify(say); }, [say]);

  // ── сессия ──
  const leave = useCallback((why) => {
    clearUser(why);
    stack.current = [];
    setUser(null); setTab('home');
    window.history.replaceState({}, '', withCityUrl(why ? '/login' : '/'));
    show(window.location.pathname + window.location.search);
  }, [show]);
  const userKey = user ? user.id || user.email : null;
  useEffect(() => {
    if (!userKey) return undefined;
    let alive = true;
    const check = async () => {
      if (document.visibilityState === 'hidden') return;
      const r = await checkSession();
      if (!alive) return;
      if (!r.ok) { leave(r.why); return; }
      if (r.user) setUser((u) => {
        if (!u || (u.role === r.user.role && !!u.observer === !!r.user.observer)) return u;
        const next = { ...u, role: r.user.role, observer: !!r.user.observer };
        writeUser(next);
        return next;
      });
    };
    check();
    const t = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, [userKey, leave]);

  const onLogin = (u) => {
    writeUser(u);
    setUser(u);
    setRoleId(null); writeJson(K_ROLE, null);
    stack.current = [];
    setTab('home');
    const to = afterLogin.current || '/';
    afterLogin.current = '';
    go(to, { replace: true });
  };

  // тот же модуль у другой роли (по адресу): маркетплейс, календарь, сканер… Общие инструменты есть у всех
  const twin = (id) => {
    if (!tool) return null;
    if (tool.card.path) return tool.card;
    return ROLE_CARDS[id].find((c) => toolSlug(c.id) === toolSlug(tool.card.id)) || null;
  };
  const shownRole = (tool && !tool.card.path && roles.find((r) => r.id === tool.role)) || role;
  const pickRole = (id) => {
    setSheet(false);
    if (id === shownRole.id) return;
    setRoleId(id); writeJson(K_ROLE, id);
    if (tool) {
      const same = twin(id);
      if (same) go(pathFor(id, same), { replace: true });
      else { stack.current = []; setTab('home'); go('/', { replace: true }); }
      return;
    }
    const el = scroller(); if (el) el.scrollTop = 0;
  };

  const open = {
    card: (rid, card) => {
      const r = rid || role.id;
      if (!mayOpenCard(user, card)) { afterLogin.current = pathFor(r, card); go('/login'); return; }
      if (rid && rid !== role.id) { setRoleId(rid); writeJson(K_ROLE, rid); }
      if (!card.path) writeJson(K_RECENT, [card.id, ...readJson(K_RECENT, []).filter((x) => x !== card.id)].slice(0, 24));
      go(pathFor(r, card));
    },
    login: () => go('/login'),
    register: () => go('/register'),
  };

  // вошедшему страница входа не нужна
  useEffect(() => { if (user && ['login', 'register'].includes(route.view)) go('/', { replace: true }); }, [user, route.view, go]);
  // адрес закрытого модуля без входа (ссылка внутри каталога) → вход
  const gated = tool && !mayOpenCard(user, tool.card);
  useEffect(() => { if (gated) { afterLogin.current = pathFor(tool.role, tool.card); go('/login', { replace: true }); } }, [gated, tool, go]);
  // модули читают текущую роль отсюда же, что и на сайте
  useEffect(() => { if (user) localStorage.setItem('app_role', tool?.role || role.id); }, [user, tool, role]);

  const toolRoleId = tool && !tool.card.path ? tool.role : null;
  useEffect(() => { if (toolRoleId && roles.some((r) => r.id === toolRoleId)) { setRoleId(toolRoleId); writeJson(K_ROLE, toolRoleId); } }, [toolRoleId, roles]);

  const openChat = () => {
    setChat(true);
    const fire = (n = 0) => { if (document.querySelector('.arm-trigger')) window.dispatchEvent(new CustomEvent('qazgost_open_assistant')); else if (n < 100) setTimeout(() => fire(n + 1), 100); };
    fire();
  };

  const category = route.view === 'category' ? categoriesData.find((c) => c.slug === route.slug) : null;
  const inner = route.view !== 'home';
  const title = tool ? tool.card.title
    : route.view === 'category' ? category?.name || category?.title || 'Вид работ'
      : route.view === 'legal' ? LEGAL_DOCS[route.doc]?.title
        : { login: 'Вход', register: 'Регистрация', password: 'Смена пароля' }[route.view];
  const access = roleAccess(user, 'customer');
  const navigateTool = (rid, card) => go(pathFor(rid, card));
  const toolRole = tool && ROLES.find((r) => r.id === tool.role);

  const roleChip = roles.length > 1 && (!inner || tool) ? (
    <button type="button" className="qo-chip" style={{ '--role': shownRole.color }} onClick={() => setSheet(true)} aria-label={`Сменить роль, сейчас ${shownRole.shortLabel}`} data-testid="role-open">
      <Icon src={shownRole.iconImg} size={26} />{!inner && <span>{shownRole.shortLabel}</span>}<ChevronsUpDown size={16} aria-hidden="true" />
    </button>
  ) : null;
  let screen;
  if (tool && !gated) {
    const id = tool.card.id;
    if (id === 'x-calc') screen = <div className="qg-app-page"><EngineeringCalcPage onBack={back} /></div>;
    else if (id === 'x-lidar') screen = <div className="qg-app-page"><LiDARScanPage onBack={back} /></div>;
    else if (id === 'x-prices') screen = <PriceCatalogSection onOpenCategory={(c) => go(`/category/${c.slug}`)} />;
    else screen = <DashTool card={tool.card} roleId={tool.role} userRole={user?.role || 'customer'} currentUser={user} readOnly={access.isObserver} onBack={back} onNavigate={navigateTool} />;
  } else if (route.view === 'category') {
    screen = category ? <CategoryTemplatePage category={category} onBack={back} onBackToHome={back} onNavigate={() => go('/')} /> : <div className="qo-empty"><h2>Такого раздела нет</h2></div>;
  } else if (route.view === 'login') {
    screen = <div className="qg-app-page"><LoginPage currentUser={null} onLogin={onLogin} onOpenRegister={() => go('/register', { replace: true })} /></div>;
  } else if (route.view === 'register') {
    screen = <div className="qg-app-page"><RegisterPage currentUser={null} onRegistered={onLogin} onOpenLogin={() => go('/login', { replace: true })} onOpenDashboard={() => go('/', { replace: true })} /></div>;
  } else if (route.view === 'password') {
    screen = <div className="qg-app-page"><ChangePasswordPage currentUser={user} onOpenLogin={() => go('/login')} onOpenDashboard={() => go('/', { replace: true })} /></div>;
  } else if (route.view === 'legal') {
    screen = <div className="qg-app-page"><LegalPage key={route.doc} docKey={route.doc} onBack={back} /></div>;
  }

  const TABS = [
    { id: 'home', label: 'Главная', Ico: House }, { id: 'all', label: 'Все модули', Ico: LayoutGrid },
    { id: 'chat', label: 'Помощник', Ico: MessageCircle }, { id: 'me', label: user ? 'Профиль' : 'Вход', Ico: UserRound },
  ];

  return (
    <div className="admin-redesign-layout qo-app" data-view={route.view}>
      <main className="admin-redesign-main full-width-workspace">
        <header className="qo-head main-top-header">
          {inner ? (
            <>
              <button type="button" className="qo-back" onClick={back} aria-label="Назад" data-testid="back"><ArrowLeft size={22} /></button>
              <div className="qo-head-title"><b>{title}</b>{toolRole && roles.length > 1 && !tool.card.path && <small style={{ color: toolRole.color }}>{toolRole.shortLabel}</small>}</div>
              {roleChip}
              <button type="button" className="qo-back" onClick={() => { stack.current = []; setTab('home'); go('/', { replace: true }); }} aria-label="На главную"><House size={20} /></button>
            </>
          ) : (
            <><span className="wn-hat qo-mark"><img src="/brand/qazgost-mark-160.webp" alt="" width="36" height="36" onError={(e) => { e.currentTarget.src = '/apple-touch-icon.png'; }} /></span>
              <div className="qo-head-title"><b className="qo-brand">QazGost</b></div>{roleChip}</>
          )}
        </header>
        {offline && <div className="qo-offline" role="status"><WifiOff size={16} aria-hidden="true" />Нет интернета. Новые данные появятся, когда связь вернётся.</div>}
        <div className="qg-dash-shell">
          <div className={`qg-dash-workspace is-tool qo-scroll${inner ? ' is-inner' : ''}`}>
            <Guard key={`${route.view}:${tool?.role || ''}:${tool?.card.id || route.slug || route.doc || ''}:${userKey}`}>
              <Suspense fallback={<PageLoader label="Открываем…" />}>
                {inner ? screen
                  : tab === 'all' ? <AllModules user={user} roles={roles} query={query} setQuery={setQuery} open={open} />
                    : tab === 'me' ? <Profile user={user} role={role} open={open} go={go} onLogout={() => leave('')} />
                      : <Home user={user} role={role} roles={roles} onPickRole={pickRole} open={open} />}
              </Suspense>
            </Guard>
          </div>
        </div>
        {!inner && (
          <nav className="qo-nav" aria-label="Разделы приложения">
            {TABS.map(({ id, label, Ico }) => (
              <button type="button" key={id} className={tab === id ? 'is-on' : ''} aria-current={tab === id ? 'page' : undefined} data-testid={`tab-${id}`}
                onClick={() => { if (id === 'chat') openChat(); else { setTab(id); const el = scroller(); if (el) el.scrollTop = 0; } }}>
                <Ico size={22} aria-hidden="true" /><span>{label}</span>
              </button>
            ))}
          </nav>
        )}
      </main>
      {sheet && <RoleSheet roles={roles} current={shownRole.id} stays={tool ? (id) => !!twin(id) : null} onPick={pickRole} onClose={() => setSheet(false)} />}
      {chat && <Suspense fallback={null}><AiAssistantWidget /></Suspense>}
      <WinterDecor />
      {note && (
        <div className="qo-note" role="status"><span>{note.text}</span>
          {(note.actions || []).map((a) => <button type="button" key={a.label} onClick={() => { setNote(null); a.run(); }}>{a.label}</button>)}
          <button type="button" aria-label="Скрыть" onClick={() => setNote(null)}><X size={16} /></button></div>
      )}
    </div>
  );
}
