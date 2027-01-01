// Список модулей приложения: карточки сайта (dashRoles) + страницы сайта, у которых нет своей карточки в кабинетах.
import { ROLES, ROLE_CARDS, ROUTABLE_ROLES, DEFAULT_TOOL, roleAccess, toolSlug } from '@site/components/dashRoles';
import { LEGAL_PATHS } from '@site/data/legal';
import { stripCityPrefix } from '@site/utils/cityUrl';
import { createRouting } from './routing.js';

export const EXTRA_CARDS = [
  { id: 'x-calc', path: '/calc', title: 'Инженерный калькулятор', iconImg: '/vip-icons/ruler.webp', desc: 'Смета по площади и городу, выгрузка в Excel и PDF' },
  { id: 'x-lidar', path: '/lidar', title: '3D-скан помещения', iconImg: '/vip-icons/camera.webp', desc: 'Загрузите скан LiDAR и получите размеры и объёмы' },
  { id: 'x-prices', path: '/prices', title: 'Виды работ и цены', iconImg: '/admin-icons/prices.webp', desc: 'Каталог строительных работ с ценами 2026 года' },
];

export { ROLES, ROLE_CARDS };
export const { parsePath, pathFor, rolesOf, homeRole, mayOpenCard, searchModules, allModules } = createRouting({
  ROLES, ROLE_CARDS, ROUTABLE_ROLES, DEFAULT_TOOL, roleAccess, toolSlug, LEGAL_PATHS, stripCityPrefix, EXTRA_CARDS,
});
