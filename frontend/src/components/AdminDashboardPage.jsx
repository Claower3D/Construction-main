import React, { useState, useEffect, lazy, Suspense } from 'react';
import AnimatedBackground from './AnimatedBackground';
import PageLoader from './PageLoader';
import { QazGostMark } from './Header';
import { getAuthToken } from '../services/platformUtils';
import { stripCityPrefix, withCityUrl } from '../utils/cityUrl';
import './dashboard-refresh.css';

// Каждый инструмент кабинета — отдельный чанк: открываем меню карточек без загрузки CRM, админки, 3D и т.п.
const EngineerDashboardPage = lazy(() => import('./EngineerDashboardPage'));
const CompanyDashboardPage = lazy(() => import('./CompanyDashboardPage'));
const AdminDashboardModal = lazy(() => import('./AdminDashboardModal'));
const FeaturePageModule = lazy(() => import('./FeaturePageModule'));
const CrmPage = lazy(() => import('./CrmPage'));
const BuildingConstructionPage = lazy(() => import('./BuildingConstructionPage'));

// Роли кабинета
const ROLES = [
  {
    id: 'builder',
    title: 'Я Застройщик (VIP)',
    shortLabel: 'Застройщик',
    icon: '🏗️',
    iconImg: '/role-icons/builder.webp',
    desc: 'Капитальное строительство зданий, ПСД, сметы СНиП и генподряд',
    color: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.48)',
    badge: 'VIP'
  },
  {
    id: 'customer',
    title: 'Я Заказчик',
    shortLabel: 'Заказчик',
    icon: '📋',
    iconImg: '/role-icons/customer.webp',
    desc: 'Создаю заказы, выбираю исполнителей, принимаю работу',
    color: '#10b981',
    glow: 'rgba(16, 185, 129, 0.48)',
    badge: ''
  },
  {
    id: 'executor',
    title: 'Я Исполнитель',
    shortLabel: 'Исполнитель',
    icon: '🔧',
    iconImg: '/role-icons/executor.webp',
    desc: 'Ищу заказы, отправляю предложения, выполняю работы',
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.48)',
    badge: ''
  },
  {
    id: 'engineer',
    title: 'Я Инженер',
    shortLabel: 'Инженер',
    icon: '👷',
    iconImg: '/role-icons/engineer.webp',
    desc: 'Принимаю заявки, разрабатываю проектную документацию',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.48)',
    badge: ''
  },
  {
    id: 'manager',
    title: 'Я Менеджер CRM',
    shortLabel: 'Менеджер',
    icon: '💼',
    iconImg: '/role-icons/manager.webp',
    desc: 'Управление лидами, клиентами, сделками и CRM-аналитикой',
    color: '#a78bfa',
    glow: 'rgba(167, 139, 250, 0.48)',
    badge: 'CRM'
  },
  {
    id: 'company',
    title: 'Я Компания',
    shortLabel: 'Компания',
    icon: '🏢',
    iconImg: '/role-icons/company.webp',
    desc: 'Управление БИН, сотрудниками и объектами организации',
    color: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.48)',
    badge: 'ТОО'
  },
  {
    id: 'admin',
    title: 'Я Администратор',
    shortLabel: 'Админ',
    icon: '⚙️',
    iconImg: '/admin-icons/settings.webp',
    desc: 'Управление платформой, прайсами, модерацией и арбитражем',
    color: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.48)',
    badge: 'ROOT'
  },
  {
    id: 'analyst',
    title: 'Я Аналитик',
    shortLabel: 'Аналитик',
    icon: '📊',
    iconImg: '/vip-icons/chart.webp',
    desc: 'Вся аналитика компании и закрытие заявок с выпиской',
    color: '#8b5cf6',
    glow: 'rgba(139, 92, 246, 0.48)',
    badge: 'QA'
  }
];

// Инструменты каждой роли (карточки кабинета)
const ROLE_CARDS = {
  builder: [
    { id: 'b-objects', tag: 'Объекты', title: 'Мои строительные объекты', icon: '🏢', iconImg: '/vip-icons/building.webp', desc: 'Управление портфелем ЖК, БЦ и коттеджных городков с 3D BIM-моделями', btnText: '🏢 Мои объекты', btnGradient: 'linear-gradient(90deg, #6366f1, #8b5cf6)' },
    { id: 'b-create', tag: 'Старт СНиП', title: 'Создать объект (СНиП)', icon: '➕', iconImg: '/vip-icons/create.webp', desc: 'Выбор типа объекта, этажности и проверка допуска компаний ГАСК', btnText: '➕ Создать объект', btnGradient: 'linear-gradient(90deg, #10b981, #059669)' },
    { id: 'b-wbs', tag: 'Сметы ЭСН', title: 'Выбор СМР & Оценка', icon: '📐', iconImg: '/vip-icons/ruler.webp', desc: 'WBS-калькулятор стоимости работ по сборникам ЭСН РК', btnText: '📐 Калькулятор СМР', btnGradient: 'linear-gradient(90deg, #b9a4ff, #7c3aed)' },
    { id: 'b-audit', tag: 'ИИ Аудит', title: 'Инженерный фото-аудит', icon: '🔍', iconImg: '/vip-icons/inspect.webp', desc: 'AI-проверка чертежей КЖ/АР, замечания технадзора и дефектовка', btnText: '🔍 AI Экспертиза', btnGradient: 'linear-gradient(90deg, #8b5cf6, #ec4899)' },
    { id: 'b-lots', tag: 'Тендеры', title: 'Лоты & Тендеры', icon: '📦', iconImg: '/vip-icons/lots.webp', desc: 'Публикация строительных лотов в "Мои Заказы Строительство"', btnText: '📦 Лоты и тендеры', btnGradient: 'linear-gradient(90deg, #f59e0b, #d97706)' },
    { id: 'b-docs', tag: 'Документы', title: 'Сметы & Документы PDF', icon: '📄', iconImg: '/vip-icons/docs.webp', desc: 'Локальные сметы СНиП, аналитика прогресса и акты КС-2/КС-3', btnText: '📄 Скачать PDF', btnGradient: 'linear-gradient(90deg, #8b5cf6, #a78bfa)' },
    { id: 'b-contractors', tag: 'Реестр', title: 'Реестр подрядчиков', icon: '🛡️', iconImg: '/vip-icons/shield.webp', desc: 'Проверка лицензий ГАСК I/II категории, БИН и контакты ГИП', btnText: '🛡️ База подрядчиков', btnGradient: 'linear-gradient(90deg, #a78bfa, #10b981)' },
  ],

  customer: [
    { id: 'c-materials', tag: 'Закуп', title: 'Маркетплейс материалов', icon: '🧱', iconImg: '/material-icons/blocks.webp', desc: 'Оптовые и розничные стройматериалы от заводов РК: цемент, кирпич, арматура, смеси', btnText: '🧱 Открыть маркетплейс', btnGradient: 'linear-gradient(90deg, #10b981, #8b5cf6)' },
    { id: 'c-estimate', tag: 'ИИ Смета', title: 'Оценка стоимости', icon: '📊', iconImg: '/vip-icons/chart.webp', desc: 'Обмерьте помещение — смета по техкартам и ценам с источниками, три сценария', btnText: '🚀 Начать оценку', btnGradient: 'linear-gradient(90deg, #b9a4ff, #7c3aed)' },
    { id: 'c-redesign', tag: 'Тест', title: 'Редизайн интерьера', icon: '🛋️', iconImg: '/vip-icons/building.webp', desc: 'Снимите комнату, выберите стиль и бюджет — пример в этом стиле, материалы, мебель, бригады и заявка. Тестовая версия: дизайн по вашим фото появится позже', btnText: '🛋️ Открыть', btnGradient: 'linear-gradient(135deg, #f8d27a, #e5a03a)' },
    { id: 'c-inspect', tag: 'Инспекция', title: 'Проверка дефектов', icon: '🔍', iconImg: '/vip-icons/inspect.webp', desc: 'Трещины на фото, акт с нормативами СНиП и ГОСТ и ценой ремонта', btnText: '🔍 Начать проверку', btnGradient: 'linear-gradient(90deg, #f59e0b, #ef4444)' },
    { id: 'c-scan', tag: 'Камера ИИ', title: 'Сканер трещин', icon: '📷', iconImg: '/vip-icons/camera.webp', desc: 'Наведите камеру телефона — трещины подсветятся, сразу расчёт материалов и работы', btnText: '📷 Открыть сканер', btnGradient: 'linear-gradient(90deg, #ff5c8a, #f59e0b)' },
    { id: 'c-vip', tag: 'VIP ПСД', title: 'Строительство зданий', icon: '🏗️', iconImg: '/role-icons/builder.webp', desc: 'ПСД, ВВР-документация, сметы полного цикла и генподряд VIP', btnText: '⭐ Открыть', btnGradient: 'linear-gradient(90deg, #6366f1, #7c3aed)' },
    { id: 'c-engineering', tag: 'Сети ОВиК', title: 'Инженерные решения', icon: '⚙️', iconImg: '/admin-icons/settings.webp', desc: 'Электрика, сантехника, HVAC, слаботочные системы и технадзор', btnText: '⚡ Выбрать', btnGradient: 'linear-gradient(90deg, #b9a4ff, #ddd6fe)' },
    { id: 'c-orders', tag: 'Заявки', title: 'Мои заказы', icon: '📬', iconImg: '/vip-icons/lots.webp', desc: 'Просмотр активных заявок, откликов мастеров и статусов работ', btnText: '📗 Открыть заказы', btnGradient: 'linear-gradient(90deg, #10b981, #059669)' },
    { id: 'c-wallet', tag: 'Финансы', title: 'Оплата', icon: '💳', iconImg: '/admin-icons/prices.webp', desc: 'Как сейчас оплачиваются заказы и когда появится онлайн-оплата', btnText: '💳 Открыть', btnGradient: 'linear-gradient(90deg, #7c3aed, #f59e0b)' },
    { id: 'c-equipment', tag: 'Аренда', title: 'Маркетплейс техники', icon: '🚜', iconImg: '/equipment-icons/all.webp', desc: 'Аренда экскаваторов, кранов, самосвалов по всему Казахстану', btnText: '🚜 Открыть технику', btnGradient: 'linear-gradient(90deg, #8b5cf6, #a78bfa)' },
    { id: 'c-catalog', tag: 'Реестр', title: 'Каталог подрядчиков', icon: '📒', iconImg: '/vip-icons/team.webp', desc: 'Реестр проверенных специалистов и строительных компаний по ИИН/БИН', btnText: '📒 Найти мастеров', btnGradient: 'linear-gradient(90deg, #f59e0b, #d97706)' },
    { id: 'c-volume', tag: 'Калькулятор', title: 'Объёмы земляных работ', icon: '📏', iconImg: '/equipment-icons/earth.webp', desc: 'Объём котлована по размерам, рейсы самосвалов и стоимость выемки и вывоза грунта', btnText: '📐 Рассчитать', btnGradient: 'linear-gradient(90deg, #a78bfa, #10b981)' },
    { id: 'c-calendar', tag: 'Сроки', title: 'Календарь работ', icon: '📅', iconImg: '/vip-icons/calendar.webp', desc: 'График выполнения строительно-монтажных работ и инспекций', btnText: '📅 График', btnGradient: 'linear-gradient(90deg, #ef4444, #f59e0b)' },
    { id: 'c-profile', tag: 'Профиль', title: 'Моя анкета', icon: '📝', iconImg: '/role-icons/customer.webp', desc: 'Личные данные Заказчика, параметры объекта, бюджет и реквизиты', btnText: '📝 Заполнить', btnGradient: 'linear-gradient(90deg, #10b981, #059669)' },
  ],

  executor: [
    { id: 'e-materials', tag: 'Опт -20%', title: 'Маркетплейс материалов', icon: '🧱', iconImg: '/material-icons/blocks.webp', desc: 'Оптовый закуп стройматериалов со скидками до 20% для подрядчиков', btnText: '🧱 Закуп материалов', btnGradient: 'linear-gradient(90deg, #10b981, #8b5cf6)' },
    { id: 'e-feed', tag: 'Биржа РК', title: 'Лента заказов', icon: '🌐', iconImg: '/admin-icons/analytics.webp', desc: 'Живой поток заказов со всего Казахстана без посредников и комиссий', btnText: '🌐 Смотреть заказы', btnGradient: 'linear-gradient(90deg, #b9a4ff, #7c3aed)' },
    { id: 'e-works', tag: 'Объекты', title: 'Мои работы', icon: '📌', iconImg: '/vip-icons/done.webp', desc: 'Портфолио, текущие объекты и онлайн-сдача этапов заказчику', btnText: '📌 Мои объекты', btnGradient: 'linear-gradient(90deg, #ef4444, #f59e0b)' },
    { id: 'e-estimate', tag: 'ИИ Смета', title: 'Оценка стоимости', icon: '📸', iconImg: '/vip-icons/chart.webp', desc: 'Смета по технологическим картам и рыночным ценам с источниками', btnText: '🚀 Сметный расчёт', btnGradient: 'linear-gradient(90deg, #b9a4ff, #7c3aed)' },
    { id: 'e-inspect', tag: 'Инспекция', title: 'Проверка дефектов', icon: '🔍', iconImg: '/vip-icons/inspect.webp', desc: 'Экспертная проверка состояния конструкций и дефектоскопия', btnText: '🔍 Проверить дефекты', btnGradient: 'linear-gradient(90deg, #f59e0b, #ef4444)' },
    { id: 'e-scan', tag: 'Камера ИИ', title: 'Сканер трещин', icon: '📷', iconImg: '/vip-icons/camera.webp', desc: 'Камера находит трещины на объекте и считает материалы на ремонт', btnText: '📷 Открыть сканер', btnGradient: 'linear-gradient(90deg, #ff5c8a, #f59e0b)' },
    { id: 'e-soil', tag: 'Калькулятор', title: 'Объёмы грунта', icon: '📐', iconImg: '/equipment-icons/earth.webp', desc: 'Объём котлована по размерам, рейсы самосвалов, смены экскаватора и стоимость работ', btnText: '📐 Рассчитать объём', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
    { id: 'e-engineering', tag: 'Сети ОВиК', title: 'Инженерные решения', icon: '⚙️', iconImg: '/admin-icons/settings.webp', desc: 'Техническая спецификация работ и схемы разводки сетей', btnText: '⚡ Спецификация', btnGradient: 'linear-gradient(90deg, #b9a4ff, #ddd6fe)' },
    { id: 'e-wallet', tag: 'Финансы', title: 'Оплата', icon: '💳', iconImg: '/admin-icons/prices.webp', desc: 'Как исполнитель получает оплату по заказам', btnText: '💳 Открыть', btnGradient: 'linear-gradient(90deg, #7c3aed, #f59e0b)' },
    { id: 'e-equipment', tag: 'Аренда', title: 'Маркетплейс техники', icon: '🚜', iconImg: '/equipment-icons/all.webp', desc: 'Поиск спецтехники в аренду и оптовый закуп стройматериалов', btnText: '🚜 Найти технику', btnGradient: 'linear-gradient(90deg, #8b5cf6, #a78bfa)' },
    { id: 'e-calendar', tag: 'График', title: 'Календарь выездов', icon: '📅', iconImg: '/vip-icons/calendar.webp', desc: 'Расписание выездов на замеры и этапов монтажных работ', btnText: '📅 Расписание', btnGradient: 'linear-gradient(90deg, #ef4444, #10b981)' },
    { id: 'e-catalog', tag: 'Реестр', title: 'Каталог специалистов', icon: '📒', iconImg: '/vip-icons/team.webp', desc: 'Рейтинг, отзывы и карточки мастеров в едином реестре РК', btnText: '📒 Реестр мастеров', btnGradient: 'linear-gradient(90deg, #f59e0b, #d97706)' },
    { id: 'e-vip', tag: 'VIP Тендеры', title: 'Строительство зданий (VIP)', icon: '🏗️', iconImg: '/role-icons/builder.webp', desc: 'Участие в тендерах генподряда, ПСД и аккредитация I/II категории', btnText: '⭐ VIP Тендеры', btnGradient: 'linear-gradient(90deg, #6366f1, #7c3aed)' },
    { id: 'e-profile', tag: 'Профиль', title: 'Анкета мастера', icon: '📝', iconImg: '/role-icons/executor.webp', desc: 'Профиль исполнителя, верификация ИИН/БИН, навыки и портфолио', btnText: '📝 Заполнить профиль', btnGradient: 'linear-gradient(90deg, #10b981, #059669)' },
  ],

  engineer: [
    { id: 'ing-main', tag: 'Дашборд', title: 'Главная панель', icon: '📊', iconImg: '/vip-icons/chart.webp', desc: 'Сводный дашборд технического надзора, статусы проверок и графики', btnText: '📊 Открыть панель', btnGradient: 'linear-gradient(90deg, #7c3aed, #b9a4ff)' },
    { id: 'ing-requests', tag: 'Очередь', title: 'Заявки на технадзор', icon: '📬', iconImg: '/vip-icons/lots.webp', desc: 'Очередь вызовов инженеров на объекты для проведения инспекций', btnText: '📬 Список заявок', btnGradient: 'linear-gradient(90deg, #ef4444, #f59e0b)' },
    { id: 'ing-scan', tag: 'Камера ИИ', title: 'Сканер трещин', icon: '📷', iconImg: '/vip-icons/camera.webp', desc: 'Осмотр с камерой: трещины в кадре, длина и ведомость материалов', btnText: '📷 Открыть сканер', btnGradient: 'linear-gradient(90deg, #ff5c8a, #f59e0b)' },
    { id: 'ing-plan', tag: '3D BIM', title: 'План → 3D', icon: '🧊', iconImg: '/role-icons/engineer.webp', desc: 'Чертёж этажа превращается в 3D-модель: объёмы стен и перекрытий, выгрузка чертежей, показ через камеру телефона', btnText: '🧊 Открыть', btnGradient: 'linear-gradient(90deg, #4fc3ff, #7c3aed)' },
    { id: 'ing-objects', tag: 'Объекты', title: 'Мои объекты', icon: '🏗️', iconImg: '/vip-icons/building.webp', desc: 'Реестр строящихся объектов под авторским и техническим контролем', btnText: '🏗️ Мои объекты', btnGradient: 'linear-gradient(90deg, #f59e0b, #10b981)' },
    { id: 'ing-ai', tag: 'ИИ СНиП', title: 'AI-просчёт по СНиП', icon: '🤖', iconImg: '/vip-icons/inspect.webp', desc: 'Автоматический анализ ПСД на соответствие ГОСТ и СНиП РК', btnText: '🤖 Запустить AI', btnGradient: 'linear-gradient(90deg, #7c3aed, #7c3aed)' },
    { id: 'ing-calendar', tag: 'Инспекции', title: 'Календарь инспекций', icon: '📅', iconImg: '/vip-icons/calendar.webp', desc: 'План выездных инспекций и график подписания актов КС-2 / КС-3', btnText: '📅 План инспекций', btnGradient: 'linear-gradient(90deg, #10b981, #059669)' },
    { id: 'ing-expenses', tag: 'Финансы', title: 'Контроль расходов', icon: '💰', iconImg: '/admin-icons/prices.webp', desc: 'Анализ отклонений от утвержденной сметы и контроль перерасходов', btnText: '💰 Аудит смет', btnGradient: 'linear-gradient(90deg, #a78bfa, #10b981)' },
  ],

  company: [
    { id: 'comp-tree', tag: 'Структура', title: 'Древо ролей и структуры', icon: '🌳', iconImg: '/admin-icons/roles.webp', desc: 'Интерактивное семейное древо ролей, отделов, сотрудников и бригад ТОО', btnText: '🌳 Открыть древо', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
    { id: 'comp-profile', tag: 'БИН / ГСЛ', title: 'Профиль компании', icon: '📝', iconImg: '/role-icons/company.webp', desc: 'Управление БИН компании, лицензиями ГСЛ и банковскими реквизитами', btnText: '📝 Реквизиты ТОО', btnGradient: 'linear-gradient(90deg, #a78bfa, #7c3aed)' },
    { id: 'comp-employees', tag: 'Штат', title: 'Сотрудники и бригады', icon: '👥', iconImg: '/vip-icons/team.webp', desc: 'Реестр штатных инженеров, прорабов и привязанных рабочих бригад', btnText: '👥 Управление штатом', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
    { id: 'comp-stats', tag: 'KPI', title: 'Статистика компании', icon: '📈', iconImg: '/vip-icons/progress.webp', desc: 'Сводные финансовые показатели, динамика сдачи объектов и KPI', btnText: '📈 Смотреть отчёты', btnGradient: 'linear-gradient(90deg, #7c3aed, #b9a4ff)' },
  ],

  manager: [
    { id: 'mgr-crm', tag: 'Воронка', title: 'CRM-система', icon: '📊', iconImg: '/role-icons/manager.webp', desc: 'Воронка лидов, карточки клиентов, управление компаниями и бригадами', btnText: '📊 Открыть CRM', btnGradient: 'linear-gradient(90deg, #8b5cf6, #f59e0b)' },
    { id: 'mgr-reports', tag: 'Продажи', title: 'Отчёты по продажам', icon: '📄', iconImg: '/vip-icons/chart.webp', desc: 'Конверсия сделок, средний чек смет и аналитика эффективности', btnText: '📄 Сводка продаж', btnGradient: 'linear-gradient(90deg, #10b981, #059669)' },
  ],

  admin: [
    { id: 'adm-tree', tag: 'Роли', title: 'Иерархия ролей (Древо)', icon: '🌳', iconImg: '/admin-icons/roles.webp', desc: 'Визуальное древо ролей всех строительных организаций и компаний платформы', btnText: '🌳 Древо ролей', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
    { id: 'adm-prices', tag: 'ЭСН РК', title: 'Прайсы ЭСН РК', icon: '💰', iconImg: '/admin-icons/prices.webp', desc: 'База 23 864+ позиций строительных расценок по 17 областям Казахстана', btnText: '💰 Открыть прайсы', btnGradient: 'linear-gradient(90deg, #f59e0b, #ea580c)' },
    { id: 'adm-moderation', tag: 'Проверка', title: 'Модерация заявок', icon: '🛡️', iconImg: '/vip-icons/shield.webp', desc: 'Очередь верификации подрядчиков, проверка документов и заказов', btnText: '🛡️ Модерация', btnGradient: 'linear-gradient(90deg, #ef4444, #f59e0b)' },
    { id: 'adm-regions', tag: 'Индексы', title: 'Региональные индексы', icon: '🗺️', iconImg: '/admin-icons/analytics.webp', desc: 'Коэффициенты удорожания стройматериалов по регионам РК', btnText: '🗺️ Индексы цен', btnGradient: 'linear-gradient(90deg, #7c3aed, #b9a4ff)' },
    { id: 'adm-audit', tag: 'Логи', title: 'Журнал действий', icon: '📜', iconImg: '/vip-icons/list.webp', desc: 'Полный аудит логов пользователей, изменений в сметах и AI-вызовов', btnText: '📜 Журнал логов', btnGradient: 'linear-gradient(90deg, #8b5cf6, #8b5cf6)' },
    { id: 'adm-kpi', tag: 'KPI', title: 'KPI Платформы', icon: '📊', iconImg: '/vip-icons/chart.webp', desc: 'Метрики скорости расчётов, точности AI и загрузки серверов', btnText: '📊 Открыть KPI', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
    { id: 'adm-analytics', tag: 'Гео', title: 'Аналитика заходов (Гео)', icon: '🌍', iconImg: '/admin-icons/analytics.webp', desc: 'Статистика посещений сайта: страны, города, устройства, браузеры и источники', btnText: '🌍 Аналитика заходов', btnGradient: 'linear-gradient(90deg, #06b6d4, #6366f1)' },
    { id: 'adm-disputes', tag: 'Арбитраж', title: 'Споры и арбитраж', icon: '⚖️', iconImg: '/admin-icons/disputes.webp', desc: 'Рассмотрение претензий по качеству работ и разблокировка эскроу', btnText: '⚖️ Разрешить спор', btnGradient: 'linear-gradient(90deg, #f59e0b, #ef4444)' },
    { id: 'adm-contracts', tag: 'ЭЦП', title: 'Договоры подряда', icon: '📄', iconImg: '/vip-icons/docs.webp', desc: 'Шаблоны договоров строительного подряда с поддержкой ЭЦП E-Gov', btnText: '📄 Реестр договоров', btnGradient: 'linear-gradient(90deg, #7c3aed, #10b981)' },
    { id: 'adm-documents', tag: 'Excel', title: 'Документы & Выгрузка Excel', icon: '📁', iconImg: '/vip-icons/docs.webp', desc: 'Выгрузка актов КС-2/КС-3, счетов на оплату, ЭСФ и реестров договоров в Excel (.xlsx)', btnText: '📁 Открыть документы', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
  ],

  analyst: [
    { id: 'an-home', tag: 'Обзор', title: 'Кабинет аналитика', icon: '📊', iconImg: '/vip-icons/list.webp', desc: 'Главный экран: завод, планер, заявки, задачи и отчёты в одном месте', btnText: '📊 Открыть кабинет', btnGradient: 'linear-gradient(90deg, #f8d27a, #e5a03a)' },
    { id: 'an-queue', tag: 'Закрытие', title: 'Закрытие заявок', icon: '📋', iconImg: '/vip-icons/list.webp', desc: 'Сданные заявки с учётом материалов, техники и людей: проверить, дозаполнить и закрыть с выпиской', btnText: '📋 Открыть очередь', btnGradient: 'linear-gradient(90deg, #8b5cf6, #6366f1)' },
    { id: 'an-leads', tag: 'Лиды', title: 'Лиды и конверсия', icon: '📈', iconImg: '/vip-icons/chart.webp', desc: 'Воронка, конверсия по месяцам, видам работ и менеджерам', btnText: '📈 Смотреть лиды', btnGradient: 'linear-gradient(90deg, #10b981, #a78bfa)' },
    { id: 'an-money', tag: 'Деньги', title: 'Деньги и траты', icon: '💰', iconImg: '/vip-icons/chart.webp', desc: 'Заказы, эскроу и выплаты, аренда техники, бюджеты VIP-объектов', btnText: '💰 Смотреть деньги', btnGradient: 'linear-gradient(90deg, #f59e0b, #8b5cf6)' },
    { id: 'an-materials', tag: 'Материалы', title: 'Материалы', icon: '🧱', iconImg: '/vip-icons/docs.webp', desc: 'Что ушло на объекты по факту и по сметам', btnText: '🧱 Смотреть материалы', btnGradient: 'linear-gradient(90deg, #8b5cf6, #00e5ff)' },
    { id: 'an-hours', tag: 'Часы', title: 'Бригады, люди, техника', icon: '👷', iconImg: '/admin-icons/database.webp', desc: 'Часы бригад на объектах, кто работал, техника по госномерам', btnText: '👷 Смотреть часы', btnGradient: 'linear-gradient(90deg, #22c55e, #8b5cf6)' },
  ]
};

// ── Адреса инструментов ─────────────────────────────────────────────
// Каждый инструмент — отдельная страница: /executor/calendar, /customer/materials, /admin/prices…
// Работают кнопки «Назад/Вперёд» браузера, обновление страницы и прямые ссылки.
const ROUTABLE_ROLES = ['customer', 'executor', 'engineer', 'company', 'manager', 'admin'];
const SLUG_OVERRIDES = {
  'c-inspect': 'defects', 'e-inspect': 'defects',
  'c-wallet': 'payment', 'e-wallet': 'payment',
  'c-vip': 'building', 'e-vip': 'building',
  'ing-main': 'overview',
  'ing-plan': 'plan-3d',
};
// Роли, которые сразу открываются на своём основном инструменте
const DEFAULT_TOOL = { manager: 'mgr-crm', admin: 'adm-prices', company: 'comp-profile', builder: 'b-objects', analyst: 'an-home' };

export function toolSlug(id) {
  if (SLUG_OVERRIDES[id]) return SLUG_OVERRIDES[id];
  if (id.startsWith('b-')) return `builder-${id.slice(2)}`;
  if (id.startsWith('an-')) return `analyst-${id.slice(3)}`;
  return id.replace(/^(c|e|ing|comp|mgr|adm)-/, '');
}

function moduleFor(id) {
  if (id.endsWith('-scan')) return null; // сканер трещин — обычная страница инструмента, в том числе у инженера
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

  // Переключать роли может только администратор (и наблюдатель, который видит то же, что админ, только на чтение)
  const canSwitchRoles = effectiveUserRole === 'admin' || isObserver;
  const railRoles = effectiveUserRole === 'admin'
    ? [roles.find((r) => r.id === 'admin'), ...visibleRoles.filter((r) => r.id !== 'admin')].filter(Boolean)
    : visibleRoles;
  // Панели слева на ПК можно скрыть, выбор запоминается
  // Состояние панелей: open → closing → closed → opening → open (между ними — анимация «пружинки»)
  const [panelsState, setPanelsState] = useState(() => {
    try { return localStorage.getItem('qg_dash_panels_hidden') === '1' ? 'closed' : 'open'; } catch { return 'open'; }
  });
  const panelsHidden = panelsState === 'closed';
  const panelsShown = panelsState === 'open' || panelsState === 'opening';
  const togglePanels = () => {
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const next = panelsShown ? (reduce ? 'closed' : 'closing') : (reduce ? 'open' : 'opening');
    try { localStorage.setItem('qg_dash_panels_hidden', panelsShown ? '1' : '0'); } catch { /* приватный режим */ }
    setPanelsState(next);
  };
  // Открытие заканчивается на панели модулей (она стартует позже), закрытие — на панели ролей, если она есть
  const onPanelAnimEnd = (e) => {
    if (e.target !== e.currentTarget) return;
    const isTools = e.currentTarget.classList.contains('qg-tool-panel');
    const hasRail = !!e.currentTarget.parentElement?.querySelector('.qg-role-rail');
    setPanelsState((st) => {
      if (st === 'opening' && isTools) return 'open';
      if (st === 'closing' && (!isTools || !hasRail)) return 'closed';
      return st;
    });
  };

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
    const primaryId = {
      engineer: 'ing-main', executor: 'e-feed', manager: 'mgr-crm', crm: 'mgr-crm', company: 'comp-profile', admin: 'adm-prices',
    }[selectedRole] || 'c-estimate';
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
        <div className={`qg-dash-shell is-panels-${panelsState}${panelsHidden ? ' is-panels-hidden' : ''}`}>
        <button
          type="button"
          onClick={togglePanels}
          className="qg-panels-handle"
          aria-expanded={panelsShown}
          aria-label={panelsShown ? 'Скрыть панели' : 'Показать панели'}
          title={panelsShown ? 'Скрыть панели' : 'Показать панели'}
          data-testid="panels-toggle"
        >
          <span aria-hidden="true">{panelsShown ? '‹' : '›'}</span>
        </button>
        {/* Роли — боковая панель с иконками и подписями (только админ) */}
        {canSwitchRoles && railRoles.length > 1 && (
          <nav className="qg-role-rail" aria-label="Роль в кабинете" onAnimationEnd={onPanelAnimEnd}>
            <ul>
              {railRoles.map((r) => {
                const isActive = selectedRole === r.id;
                const toolCount = (ROLE_CARDS[r.id] || []).length;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => handleSelectRole(r.id)}
                      className={`qg-rail-item${isActive ? ' is-active' : ''}`}
                      style={{ '--role-color': r.color }}
                      title={`${r.desc} · ${toolCount} модулей`}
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
        {/* Вторая панель — модули выбранной роли списком */}
        <nav className="qg-tool-panel" onAnimationEnd={onPanelAnimEnd} aria-label={`Инструменты: ${activeRoleObj.shortLabel.toLowerCase()}`}>
          <p className="qg-tool-panel-role" style={{ '--role-color': activeRoleObj.color }}>
            <span>{activeRoleObj.shortLabel}</span>
            <span className="qg-tool-panel-count">{activeCards.length} модулей</span>
          </p>
          <button type="button" className="qg-btn qg-btn--primary qg-btn--sm qg-tool-panel-cta" onClick={handlePrimaryRoleAction}>
            {selectedRole === 'executor' ? 'Открыть ленту заказов' : selectedRole === 'engineer' ? 'Открыть панель инженера' : selectedRole === 'manager' ? 'Открыть CRM' : 'Начать оценку по фото'}
          </button>
          <button type="button" className={`qg-tool-link${!isInnerToolActive ? ' is-active' : ''}`} aria-current={!isInnerToolActive ? 'page' : undefined} onClick={handleBackToCardMenu}>
            <span className="qg-tool-link-icon" aria-hidden="true">⌂</span>
            <span className="qg-tool-link-title">Обзор</span>
          </button>
          <ul>
            {activeCards.map((card) => {
              const on = selectedItemId === card.id;
              return (
                <li key={card.id}>
                  <button
                    type="button"
                    className={`qg-tool-link${on ? ' is-active' : ''}`}
                    aria-current={on ? 'page' : undefined}
                    onClick={() => handleSelectItem(card)}
                    title={card.desc}
                    style={{ '--role-color': activeRoleObj.color }}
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
                    selectedItemId === 'ing-ai' ? 'ai-calc' :
                    selectedItemId === 'ing-expenses' ? 'expenses' :
                    'calendar'
                  }
                  onBackToHome={handleBackToCardMenu}
                  viewRole={selectedRole}
                  currentUser={currentUser}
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
                  <BuildingConstructionPage onBack={handleBackToCardMenu} hideHeader={false} readOnly={isObserver} />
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
                <p>Выберите роль и инструмент. Фото объекта превращается в смету, акт о дефектах или заказ для бригады.</p>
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
