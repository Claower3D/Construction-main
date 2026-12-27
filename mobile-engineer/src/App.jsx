import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import HeaderBar from './components/HeaderBar';
import BottomNav from './components/BottomNav';
import InspectionListView from './components/InspectionListView';
import EngineerCalendarView from './components/EngineerCalendarView';
import EngineeringCalcView from './components/EngineeringCalcView';
import MarketplaceView from './components/MarketplaceView';
import DefectInspectionView from './components/DefectInspectionView';
import PhotoEstimateView from './components/PhotoEstimateView';
import ObjectInspectionModal from './components/ObjectInspectionModal';
import SettingsModal from './components/SettingsModal';
import LoginScreen from './components/LoginScreen';
import {
  getSavedAuth, setSavedAuth, getStoredDeals, syncDeals, pendingSyncCount, loadDemoDeals, resetCachedDeals,
  updateDealStatus, saveInspectionReport, updateDealSchedule, attachDefectReport, attachEstimate, addMaterials,
  getSavedServerUrl, setSavedServerUrl, dealsStore, getAuthHeaders
} from './api/engineerApi';
import { FALLBACK_MATERIALS, FALLBACK_EQUIPMENT } from './data/marketFallback';
import { localDateISO, isClosedDeal } from './api/syncCore';
import { Toast, SyncBanner, ApprovalNote } from './components/ui/kit';
import SupplyTargetSheet from './components/SupplyTargetSheet';
import { useAndroidBack } from './utils/useAndroidBack';

// Ошибки браузера («Failed to fetch») показываем по-русски
const humanSyncError = (msg) => (/failed to fetch|networkerror|load failed|network request failed/i.test(String(msg || '')) ? 'Нет связи с сервером, данные сохранены на телефоне' : msg);

const TITLES = { inspections: 'Объекты', calendar: 'Календарь выездов', defects: 'Дефекты', estimates: 'Смета', marketplace: 'Маркет', tools: 'Расчёты и СНиП' };

const HEARTBEAT_MS = 60000;

const ownerOf = (a) => a?.email || a?.login || '';

export default function App() {
  const [authData, setAuthData] = useState(() => getSavedAuth());
  const [serverUrl, setServerUrl] = useState(() => getSavedServerUrl());
  const [deals, setDeals] = useState(() => { if (authData) dealsStore.claim(ownerOf(authData)); return getStoredDeals(); });
  const [activeTab, setActiveTab] = useState('inspections'); // 'inspections' | 'calendar' | 'defects' | 'estimates' | 'marketplace' | 'tools'
  const [selectedDeal, setSelectedDeal] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingCount, setPendingCount] = useState(() => pendingSyncCount());
  const [syncError, setSyncError] = useState(null);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [supply, setSupply] = useState(null); // корзина маркета, для которой выбирают объект
  const [toastMessage, setToastMessage] = useState(null);
  const toastTimerRef = useRef(null);

  const authorName = authData?.name || 'Инженер ПТО';
  // stable reference: the marketplace refetches only when the session changes
  const marketHeaders = useMemo(() => getAuthHeaders(), [authData]);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3500);
  }, []);
  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);

  const applyDeals = useCallback((list) => {
    setDeals(list);
    setPendingCount(pendingSyncCount(list));
    setSelectedDeal(prev => (prev ? (list.find(d => String(d.id) === String(prev.id)) || prev) : prev));
  }, []);

  const runSync = useCallback(async () => {
    setIsSyncing(true);
    const res = await syncDeals();
    setIsSyncing(false);
    if (res.aborted) return res; // за это время вышли из аккаунта
    if (res.success) setPendingApproval(!!res.pendingApproval);
    setIsOnline(!!res.success);
    if (res.success) {
      setSyncError(res.errors && res.errors.length ? humanSyncError(res.errors[0]) : null);
      applyDeals(res.deals);
    } else {
      setSyncError(humanSyncError(res.error));
      applyDeals(dealsStore.isInitialized() ? res.deals : loadDemoDeals());
    }
    return res;
  }, [applyDeals]);

  const handleSync = useCallback(async (notify = false) => {
    const res = await runSync();
    if (notify) {
      if (!res.success) showToast(`Офлайн (${res.error}). Изменения сохранены на телефоне`);
      else if (res.errors && res.errors.length) showToast(`⚠ Не всё синхронизировано: ${res.errors[0]}`);
      else showToast('✓ Синхронизировано с сервером');
    }
    return res;
  }, [runSync, showToast]);

  // Initial sync + heartbeat + immediate sync on reconnect / resume (only when logged in)
  useEffect(() => {
    if (!authData) return undefined;
    handleSync(false);
    const syncIfVisible = () => { if (document.visibilityState !== 'hidden') handleSync(false); };
    const t = setInterval(syncIfVisible, HEARTBEAT_MS);
    window.addEventListener('online', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [authData, serverUrl, handleSync]);

  // Save locally, then push; returns whether the change really reached the server
  const commitAndSync = useCallback(async (res, okMsg) => {
    applyDeals(res.list);
    if (!res.ok) {
      showToast(`⚠ ${res.error}`);
      return { ok: false, synced: false, error: res.error };
    }
    const s = await runSync();
    const rec = (s.deals || []).find(d => String(d.id) === String(res.record?.id));
    const synced = !!(s.success && rec && !rec._dirty);
    const error = synced ? null : (s.error || (s.errors && s.errors[0]) || 'нет связи с сервером');
    if (okMsg) {
      showToast(synced ? `✓ ${okMsg} — отправлено на сервер` : `⚠ ${okMsg} — сохранено на телефоне, НЕ отправлено (${error})`);
    }
    return { ok: true, synced, error };
  }, [applyDeals, runSync, showToast]);

  const handleUpdateStatus = (dealId, newStatus, note) =>
    commitAndSync(updateDealStatus(dealId, newStatus, note, authorName), `Статус «${newStatus}»`);

  const handleSaveInspection = (dealId, inspectionData, opts) =>
    commitAndSync(saveInspectionReport(dealId, inspectionData, authorName, opts), 'Замеры сохранены');

  const handleScheduleVisit = (dealId, newDate, newTime) =>
    commitAndSync(updateDealSchedule(dealId, newDate, newTime, authorName), `Выезд на ${newDate} ${newTime}`);

  const handleAttachDefect = (dealId, report) =>
    commitAndSync(attachDefectReport(dealId, report, authorName), null);

  const handleAttachEstimate = (dealId, estimate) =>
    commitAndSync(attachEstimate(dealId, estimate, authorName), null);

  const handleUpdateServerUrl = (url) => {
    setSavedServerUrl(url);
    setServerUrl(getSavedServerUrl());
  };

  const handleLogout = () => {
    setSavedAuth(null);
    dealsStore.wipe({ keepUnsent: true }); // неотправленное дождётся этого же человека, остальное убираем
    setAuthData(null);
    setShowSettings(false);
    setSelectedDeal(null);
    setActiveTab('inspections');
    setSyncError(null);
    applyDeals([]);
  };

  const handleResetCache = async () => {
    applyDeals(resetCachedDeals());
    await handleSync(true);
  };

  // корзина очищается только после того, как её отнесли к объекту
  const handleAddProductToEstimate = (cart) => new Promise((resolve) => setSupply({ cart, resolve }));
  const closeSupply = () => { supply?.resolve(false); setSupply(null); };
  const handleSupplyTarget = async (dealId) => {
    const { cart, resolve } = supply;
    setSupply(null);
    const res = await commitAndSync(addMaterials(dealId, cart, authorName), 'Материалы добавлены в смету объекта');
    resolve(res.ok);
  };

  // замер не теряется от случайного «Назад» или крестика
  const inspectionDirty = useRef(false);
  const closeInspection = () => {
    if (inspectionDirty.current && !window.confirm('Закрыть без сохранения? Введённые данные замера пропадут.')) return;
    inspectionDirty.current = false;
    setSelectedDeal(null);
  };

  // кнопка «Назад» закрывает окно, затем возвращает к объектам
  useAndroidBack(() => {
    if (supply) { closeSupply(); return true; }
    if (showSettings) { setShowSettings(false); return true; }
    if (selectedDeal) { closeInspection(); return true; }
    if (activeTab !== 'inspections') { setActiveTab('inspections'); return true; }
    return false;
  }, !!authData);

  if (!authData) {
    return (
      <LoginScreen
        serverUrl={serverUrl}
        onUpdateServerUrl={handleUpdateServerUrl}
        onLoginSuccess={(auth) => {
          dealsStore.claim(ownerOf(auth), { login: true });
          applyDeals(getStoredDeals());
          setAuthData(auth);
        }}
      />
    );
  }

  const activeCount = deals.filter(d => d.status === 'Новые' || d.status === 'Выезд назначен' || d.status === 'На объекте').length;
  const todayStr = localDateISO();
  const todayCount = deals.filter(d => (d.date === todayStr || (!d.date && d.status === 'Выезд назначен')) && !isClosedDeal(d.status)).length;

  return (
    <div className="qz-app">
      <HeaderBar
        title={TITLES[activeTab] || 'QazGost Engineer'}
        showSearch={activeTab === 'inspections'}
        engineer={authData}
        isOnline={isOnline}
        onRefresh={() => handleSync(true)}
        isSyncing={isSyncing}
        onOpenSettings={() => setShowSettings(true)}
        searchOpen={searchOpen}
        onToggleSearch={() => setSearchOpen(!searchOpen)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <SyncBanner pending={pendingCount} error={syncError} onRetry={() => handleSync(true)} />

      {pendingApproval && <ApprovalNote />}

      {/* Main Content View */}
      <main className="qz-main">
        {activeTab === 'inspections' && (
          <InspectionListView
            deals={deals}
            onSelectDeal={(deal) => setSelectedDeal(deal)}
            searchQuery={searchQuery}
          />
        )}

        {activeTab === 'calendar' && (
          <EngineerCalendarView
            deals={deals}
            onSelectDeal={(deal) => setSelectedDeal(deal)}
            onScheduleVisit={handleScheduleVisit}
          />
        )}

        {activeTab === 'defects' && (
          <DefectInspectionView
            deals={deals}
            onAttachToDeal={handleAttachDefect}
          />
        )}

        {activeTab === 'estimates' && (
          <PhotoEstimateView
            deals={deals}
            onAttachToDeal={handleAttachEstimate}
          />
        )}

        {activeTab === 'marketplace' && (
          <MarketplaceView
            serverUrl={serverUrl}
            authHeaders={marketHeaders}
            addLabel="В смету"
            fallbackMaterials={FALLBACK_MATERIALS}
            fallbackEquipment={FALLBACK_EQUIPMENT}
            onAddItem={handleAddProductToEstimate}
          />
        )}

        {activeTab === 'tools' && (
          <EngineeringCalcView />
        )}
      </main>

      {/* Bottom Nav Bar with 6 core tabs */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
        }}
        activeCount={activeCount}
        todayCount={todayCount}
      />

      {/* Inspection Modal */}
      {selectedDeal && (
        <ObjectInspectionModal
          deal={selectedDeal}
          dirtyRef={inspectionDirty}
          onClose={closeInspection}
          onUpdateStatus={handleUpdateStatus}
          onSaveInspection={handleSaveInspection}
        />
      )}

      {supply && (
        <SupplyTargetSheet cart={supply.cart} targets={deals.filter(d => !isClosedDeal(d.status))} onPick={handleSupplyTarget} onClose={closeSupply} />
      )}

      {/* Settings Modal (from header) */}
      {showSettings && (
        <SettingsModal
          engineer={authData}
          serverUrl={serverUrl}
          onUpdateServerUrl={handleUpdateServerUrl}
          onLogout={handleLogout}
          onClose={() => setShowSettings(false)}
          onResetCache={handleResetCache}
        />
      )}

      <Toast message={toastMessage} />
    </div>
  );
}
