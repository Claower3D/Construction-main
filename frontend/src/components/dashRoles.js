// Роли кабинета и их модули: общие для кабинета и боковых панелей на главной

export const ROLES = [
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
export const ROLE_CARDS = {
  builder: [
    { id: 'b-schedule', tag: 'График', title: 'График работ', icon: '📅', iconImg: '/vip-icons/calendar.webp', desc: 'График выполнения строительно-монтажных работ и инспекций', btnText: '📅 График', btnGradient: 'linear-gradient(90deg, #f59e0b, #d97706)' },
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
    { id: 'ing-ai', tag: 'ИИ СНиП', title: 'AI-просчёт по СНиП', icon: '🤖', iconImg: '/vip-icons/inspect.webp', desc: 'Смета по технологическим картам и рыночным ценам с источниками', btnText: '🚀 Сметный расчёт', btnGradient: 'linear-gradient(90deg, #7c3aed, #7c3aed)' },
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
export const ROUTABLE_ROLES = ['customer', 'executor', 'engineer', 'company', 'manager', 'admin'];
const SLUG_OVERRIDES = {
  'c-inspect': 'defects', 'e-inspect': 'defects',
  'c-wallet': 'payment', 'e-wallet': 'payment',
  'c-vip': 'building', 'e-vip': 'building',
  'ing-main': 'overview',
  'ing-plan': 'plan-3d',
};
// Роли, которые сразу открываются на своём основном инструменте
export const DEFAULT_TOOL = { manager: 'mgr-crm', admin: 'adm-prices', company: 'comp-profile', builder: 'b-schedule', analyst: 'an-home' };

export function toolSlug(id) {
  if (SLUG_OVERRIDES[id]) return SLUG_OVERRIDES[id];
  if (id.startsWith('b-')) return `builder-${id.slice(2)}`;
  if (id.startsWith('an-')) return `analyst-${id.slice(3)}`;
  return id.replace(/^(c|e|ing|comp|mgr|adm)-/, '');
}

// ── Кто какие роли видит ────────────────────────────────────────────
// Общее правило сайта и приложения. Переключать роли могут администратор, тестировщик (все, кроме админки)
// и наблюдатель (видит то же, что админ, кроме CRM менеджера, и ничего не меняет). Остальные работают в своей роли.
const VISIBLE = {
  observer: ['builder', 'customer', 'executor', 'engineer', 'admin'],
  engineer: ['customer', 'executor', 'engineer'],
  manager: ['customer', 'executor', 'manager'],
  crm: ['customer', 'executor', 'manager'],
  tester: ['builder', 'customer', 'executor', 'engineer', 'manager', 'company', 'analyst'],
  admin: ['builder', 'customer', 'executor', 'engineer', 'manager', 'analyst'],
  builder: ['builder', 'customer', 'executor', 'engineer', 'manager', 'analyst'],
};
export function roleAccess(user, fallbackRole = 'customer') {
  const own = user?.role || fallbackRole || 'customer';
  const isObserver = user?.observer === true && !['admin', 'manager', 'crm'].includes(own);
  const ids = VISIBLE[isObserver ? 'observer' : own] || ['customer', 'executor'];
  const visibleRoles = ROLES.filter((r) => ids.includes(r.id));
  return {
    isObserver,
    visibleRoles,
    canSwitchRoles: own === 'admin' || own === 'tester' || isObserver,
    railRoles: own === 'admin' ? [ROLES.find((r) => r.id === 'admin'), ...visibleRoles] : visibleRoles,
  };
}
