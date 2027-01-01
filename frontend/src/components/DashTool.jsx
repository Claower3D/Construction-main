import React, { lazy } from 'react';
import { ROLE_CARDS } from './dashRoles';

// Экран одного модуля кабинета. Им пользуются и сайт (AdminDashboardPage), и приложение «все роли в одном»
// (mobile-one), поэтому новый модуль на сайте сразу появляется и в приложении.
// Компонент подгружается лениво — оборачивайте его в <Suspense>.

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

export function moduleFor(id) {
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

/** card — карточка из ROLE_CARDS, roleId — роль, под которой её открыли, onNavigate(roleId, card) — перейти в другой модуль */
export default function DashTool({ card, roleId, userRole, currentUser, readOnly = false, onBack, onNavigate }) {
  if (!card) return null;
  const embeddedModule = moduleFor(card.id);
  return (
    <>
      {embeddedModule === 'engineer' && (
        <EngineerDashboardPage
          key={roleId + '_' + card.id}
          hideHeader={true}
          initialTab={
            card.id === 'ing-main' ? 'overview' :
            card.id === 'ing-requests' ? 'requests' :
            (card.id === 'ing-objects' || card.id === 'e-works') ? 'objects' :
            (card.id === 'ing-calendar' || card.id === 'c-calendar' || card.id === 'e-calendar') ? 'calendar' :
            card.id === 'ing-expenses' ? 'expenses' :
            'calendar'
          }
          onBackToHome={onBack}
          viewRole={roleId}
          currentUser={currentUser}
          onOpenTool={(id) => { const next = Object.values(ROLE_CARDS).flat().find((x) => x.id === id); if (next) onNavigate(roleId, next); }}
        />
      )}

      {embeddedModule === 'admin_panel' && (
        <AdminDashboardModal 
          isOpen={true} 
          inline={true} 
          startTab={card.id.replace('adm-', '')} 
          onClose={onBack} 
          currentUser={currentUser} 
          userRole={userRole} 
          readOnly={readOnly}
        />
      )}

      {embeddedModule === 'builder' && (
        <div style={{ height: '100%', width: '100%', minHeight: '80vh', position: 'relative' }}>
          <BuildingConstructionPage onBack={onBack} hideHeader={false} readOnly={readOnly} initialTab={BUILDER_TABS[card.id]} />
        </div>
      )}

      {embeddedModule === 'crm' && (
        <div style={{ height: '100%', width: '100%', minHeight: '80vh', position: 'relative' }}>
          <CrmPage onBackToHome={onBack} currentUser={currentUser} />
        </div>
      )}

      {embeddedModule === 'company' && (
        <CompanyDashboardPage 
          currentUser={currentUser} 
          initialTab={
            card.id === 'comp-employees' ? 'employees' :
            card.id === 'comp-stats' ? 'stats' :
            card.id === 'comp-tree' ? 'tree' : 'profile'
          }
        />
      )}

      {!embeddedModule && (
        <FeaturePageModule
          itemData={card}
          onBack={onBack}
          currentUser={currentUser}
          onOpenTool={(id) => {
            const next = (ROLE_CARDS[roleId] || []).find((c) => c.id === id)
              || Object.values(ROLE_CARDS).flat().find((c) => c.id === id);
            if (next) onNavigate(roleId, next);
          }}
          onOpenAdminTab={(tab) => {
            const next = (ROLE_CARDS.admin || []).find((c) => c.id === `adm-${tab}`);
            if (next) onNavigate('admin', next);
          }}
        />
      )}
    </>
  );
}
