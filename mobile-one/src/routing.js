// Адреса, роли и поиск. Без импортов сайта, чтобы проверять тестом (routing.test.js).

// Страницы сайта с коротким адресом → модуль с тем же экраном (приставка роли подставляется сама)
const SHORT = { materials: 'materials', equipment: 'equipment', catalog: 'catalog', engineering: 'engineering', orders: 'orders', wallet: 'wallet', profile: 'profile' };
// Что открыто без входа — как на сайте
export const PUBLIC_CARDS = ['c-materials', 'c-equipment', 'c-catalog', 'c-engineering', 'x-calc', 'x-lidar', 'x-prices'];

export function createRouting({ ROLES, ROLE_CARDS, ROUTABLE_ROLES, DEFAULT_TOOL, roleAccess, toolSlug, LEGAL_PATHS, stripCityPrefix, EXTRA_CARDS }) {
  const norm = (r) => (r === 'crm' ? 'manager' : r);
  const homeRole = (user) => { const r = norm(user?.role); return ROLE_CARDS[r] ? r : 'customer'; };

  /** Роли, которые человек видит в приложении. Один — значит переключателя нет. */
  function rolesOf(user) {
    if (!user) return [ROLES.find((r) => r.id === 'customer')];
    const a = roleAccess(user, 'customer');
    if (!a.canSwitchRoles) return [ROLES.find((r) => r.id === homeRole(user))];
    const ids = a.railRoles.map((r) => r.id);
    // на сайте панель администратора «Компанию» не показывает, хотя открыть её он может — в приложении она видна
    if (user.role === 'admin' && !ids.includes('company')) ids.push('company');
    return ids.map((id) => ROLES.find((r) => r.id === id));
  }

  const pathFor = (roleId, card) => {
    if (card?.path) return card.path;
    return card ? `/${roleId}/${toolSlug(card.id)}` : '/';
  };

  const mayOpenCard = (user, card) => !!user || PUBLIC_CARDS.includes(card.id);

  /** Адрес → экран: { view: 'home' | 'login' | 'register' | 'password' | 'legal' | 'category' | 'tool', … } */
  function parsePath(pathname, user) {
    const clean = stripCityPrefix(pathname).replace(/\/+$/, '') || '/';
    if (clean === '/' || clean === '/index.html') return { view: 'home' };
    if (LEGAL_PATHS[clean]) return { view: 'legal', doc: LEGAL_PATHS[clean] };
    const [, seg, sub] = clean.split('/');
    const base = norm((seg || '').toLowerCase());
    if (['login', 'register', 'password'].includes(base)) return { view: base };
    if (base === 'category' && sub) return { view: 'category', slug: sub };
    const extra = EXTRA_CARDS.find((c) => c.path === clean);
    if (extra) return { view: 'tool', role: homeRole(user), card: extra };

    const roles = rolesOf(user).map((r) => r.id);
    if (SHORT[base]) {
      const order = [homeRole(user), 'customer', 'executor'];
      for (const r of order) {
        const card = (ROLE_CARDS[r] || []).find((c) => c.id.replace(/^[a-z]+-/, '') === SHORT[base]);
        if (card) return { view: 'tool', role: r, card };
      }
    }
    if (ROLE_CARDS[base]) {
      if (!sub) return { view: 'home', role: roles.includes(base) ? base : undefined };
      const slug = decodeURIComponent(sub).toLowerCase();
      // на сайте «Застройщик» и «Аналитик» живут под чужим адресом: /admin/builder-schedule
      for (const r of [base, 'builder', 'analyst']) {
        const card = (ROLE_CARDS[r] || []).find((c) => toolSlug(c.id) === slug);
        if (card && roles.includes(r)) return { view: 'tool', role: r, card };
      }
      // модуль чужой роли открываем под своей, если у неё есть такой же
      const own = homeRole(user);
      const same = (ROLE_CARDS[own] || []).find((c) => toolSlug(c.id) === slug);
      if (same) return { view: 'tool', role: own, card: same };
    }
    return { view: 'home' };
  }

  const allModules = (user) => [
    ...rolesOf(user).flatMap((role) => ROLE_CARDS[role.id].map((card) => ({ role, card }))),
    ...EXTRA_CARDS.map((card) => ({ role: null, card })),
  ];

  /** Поиск по всем доступным модулям: сначала совпадения в названии, потом в описании */
  function searchModules(user, text) {
    const words = String(text || '').toLowerCase().replaceAll('ё', 'е').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const has = (s) => { const t = String(s || '').toLowerCase().replaceAll('ё', 'е'); return words.every((w) => t.includes(w.length > 4 ? w.slice(0, -1) : w)); }; // без последней буквы: «материалы» находит и «материалов»
    const list = allModules(user);
    const byName = list.filter((m) => has(m.card.title));
    return [...byName, ...list.filter((m) => !byName.includes(m) && has(`${m.card.title} ${m.card.tag || ''} ${m.card.desc} ${m.role?.shortLabel || ''}`))];
  }

  return { parsePath, pathFor, rolesOf, homeRole, mayOpenCard, searchModules, allModules };
}
