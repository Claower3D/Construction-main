import React, { useState, useEffect, useCallback } from 'react';
import { authHeaders, getAuthToken } from '../services/platformUtils';
import './AdminGeoAnalyticsPanel.css';

const PERIODS = [
  { days: 7, label: '7 дней' },
  { days: 14, label: '14 дней' },
  { days: 30, label: '30 дней' },
  { days: 90, label: '90 дней' },
];

const SOURCE_LABELS = {
  url: 'URL /?Город/',
  ip: 'По IP',
  manual: 'Выбор в шапке',
  auto: 'Автоопределение',
  geo: 'Геолокация',
  client: 'Клиент',
  unknown: 'Не определён',
};

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtShortDay(ymd) {
  if (!ymd || ymd.length < 10) return ymd || '';
  return `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}`;
}

function SimpleGroupBox({ title, items, emptyText }) {
  return (
    <div className="adm-geo-box">
      <h3 className="adm-geo-box-title">{title}</h3>
      {items.length === 0 ? (
        <div className="adm-geo-sub">{emptyText}</div>
      ) : (
        <div className="adm-geo-list">
          {items.map((item) => (
            <div className="adm-geo-row" key={item.name}>
              <div className="adm-geo-row-top">
                <span className="adm-geo-row-name" title={item.name}>{item.name}</span>
                <span className="adm-geo-row-meta">{item.count} ({item.percent}%)</span>
              </div>
              <div className="adm-geo-track">
                <div className="adm-geo-fill" style={{ width: `${Math.max(4, item.percent)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminGeoAnalyticsPanel() {
  const [days, setDays] = useState(30);
  const [filterCountry, setFilterCountry] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [state, setState] = useState({ status: 'idle', data: null, error: '' });

  const loadAnalytics = useCallback(() => {
    if (!getAuthToken()) {
      setState({ status: 'guest', data: null, error: '' });
      return;
    }
    setState((prev) => ({ ...prev, status: 'loading', error: '' }));
    const qs = new URLSearchParams({ days: String(days), limit: '40' });
    if (filterCountry) qs.set('country', filterCountry);
    if (filterCity) qs.set('city', filterCity);

    fetch(`/api/v1/admin/visits?${qs.toString()}`, { headers: authHeaders() })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        setState({ status: 'ready', data, error: '' });
      })
      .catch((err) => {
        setState({ status: 'error', data: null, error: err?.message || 'Ошибка загрузки аналитики' });
      });
  }, [days, filterCountry, filterCity]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const data = state.data || {};
  const perDay = Array.isArray(data.perDay) ? data.perDay : [];
  const maxDayCount = Math.max(1, ...perDay.map((d) => d.count || 0));
  const byCountry = Array.isArray(data.byCountry) ? data.byCountry : [];
  const byCity = Array.isArray(data.byCity) ? data.byCity : [];
  const byDevice = Array.isArray(data.byDevice) ? data.byDevice : [];
  const byBrowser = Array.isArray(data.byBrowser) ? data.byBrowser : [];
  const byOS = Array.isArray(data.byOs) ? data.byOs : [];
  const bySource = Array.isArray(data.bySource) ? data.bySource : [];
  const byPath = Array.isArray(data.byPath) ? data.byPath : [];
  const recent = Array.isArray(data.recent) ? data.recent : [];

  return (
    <div className="admin-tab-content adm-geo" data-testid="admin-geo-analytics">
      <div className="adm-geo-toolbar">
        <div>
          <h2 className="adm-geo-title">🌍 Аналитика заходов: страны, города и устройства</h2>
          <p className="adm-geo-sub">
            Реальная статистика посещений с сервера по IP-геолокации, URL (`/?Karaganda/`), браузерам и источникам.
          </p>
        </div>

        <div className="adm-geo-controls">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              className={`adm-geo-pill ${days === p.days ? 'active' : ''}`}
              onClick={() => setDays(p.days)}
            >
              {p.label}
            </button>
          ))}
          <button type="button" className="adm-geo-pill" onClick={loadAnalytics}>
            ↻ Обновить
          </button>
        </div>
      </div>

      {(filterCountry || filterCity) && (
        <div className="adm-geo-controls">
          {filterCountry && (
            <button type="button" className="adm-geo-filter-chip" onClick={() => setFilterCountry('')}>
              🌐 Страна: {filterCountry} ✕
            </button>
          )}
          {filterCity && (
            <button type="button" className="adm-geo-filter-chip" onClick={() => setFilterCity('')}>
              🏙️ Город: {filterCity} ✕
            </button>
          )}
        </div>
      )}

      {state.status === 'guest' && (
        <div className="adm-geo-box">
          Войдите под учётной записью администратора, чтобы просматривать аналитику посещений.
        </div>
      )}

      {state.status === 'loading' && !state.data && (
        <div className="adm-geo-box">Загружаем статистику посещений…</div>
      )}

      {state.status === 'error' && (
        <div className="adm-geo-box" style={{ color: '#fca5a5' }}>
          Не удалось загрузить аналитику ({state.error}). Проверьте подключение к серверу.
        </div>
      )}

      {state.data && (
        <>
          <div className="adm-geo-kpi-grid">
            <div className="adm-geo-kpi-card">
              <div className="adm-geo-kpi-lbl">👁️ Всего заходов ({days} дн.)</div>
              <div className="adm-geo-kpi-val">{(data.totalVisits || 0).toLocaleString('ru-RU')}</div>
              <div className="adm-geo-kpi-note">Зафиксированных переходов</div>
            </div>
            <div className="adm-geo-kpi-card">
              <div className="adm-geo-kpi-lbl">🧑 Уникальных посетителей</div>
              <div className="adm-geo-kpi-val">{(data.uniqueVisitors || 0).toLocaleString('ru-RU')}</div>
              <div className="adm-geo-kpi-note">По идентификатору браузера</div>
            </div>
            <div className="adm-geo-kpi-card">
              <div className="adm-geo-kpi-lbl">⚡ Заходов сегодня</div>
              <div className="adm-geo-kpi-val">{(data.todayVisits || 0).toLocaleString('ru-RU')}</div>
              <div className="adm-geo-kpi-note">С начала текущих суток</div>
            </div>
            <div className="adm-geo-kpi-card">
              <div className="adm-geo-kpi-lbl">🌍 География аудитории</div>
              <div className="adm-geo-kpi-val">
                {data.countriesCount || 0} / {data.citiesCount || 0}
              </div>
              <div className="adm-geo-kpi-note">Стран / Городов</div>
            </div>
          </div>

          <div className="adm-geo-box">
            <h3 className="adm-geo-box-title">
              <span>📈 Динамика заходов по дням</span>
              <span className="adm-geo-sub">Наведите на столбец для деталей</span>
            </h3>
            <div className="adm-geo-chart">
              {perDay.map((d, idx) => {
                const heightPct = Math.round(((d.count || 0) / maxDayCount) * 100);
                const showLbl = perDay.length <= 14 || idx === 0 || idx === perDay.length - 1 || idx % 5 === 0;
                return (
                  <div
                    key={d.date}
                    className="adm-geo-bar-col"
                    title={`${d.date}: ${d.count} заходов (${d.unique} уник.)`}
                  >
                    <div
                      className="adm-geo-bar"
                      style={{ height: d.count > 0 ? `${Math.max(8, heightPct)}%` : '3px', opacity: d.count > 0 ? 1 : 0.25 }}
                    />
                    <span className="adm-geo-bar-lbl">{showLbl ? fmtShortDay(d.date) : ''}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="adm-geo-two-col">
            <div className="adm-geo-box">
              <h3 className="adm-geo-box-title">
                <span>🌐 Заходы по странам</span>
                <span className="adm-geo-sub">Клик — фильтр</span>
              </h3>
              {byCountry.length === 0 ? (
                <div className="adm-geo-sub">Пока нет данных о странах.</div>
              ) : (
                <div className="adm-geo-list">
                  {byCountry.map((c) => (
                    <button
                      type="button"
                      key={`${c.code}-${c.name}`}
                      className="adm-geo-row clickable"
                      onClick={() => setFilterCountry((prev) => (prev === c.name ? '' : c.name))}
                    >
                      <div className="adm-geo-row-top">
                        <span className="adm-geo-row-name">
                          {c.code ? <span className="adm-geo-code">{c.code}</span> : null}
                          <span>{c.name}</span>
                        </span>
                        <span className="adm-geo-row-meta">
                          {c.count} ({c.unique} уник. · {c.percent}%)
                        </span>
                      </div>
                      <div className="adm-geo-track">
                        <div className="adm-geo-fill" style={{ width: `${Math.max(4, c.percent)}%` }} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="adm-geo-box">
              <h3 className="adm-geo-box-title">
                <span>🏙️ Заходы по городам</span>
                <span className="adm-geo-sub">Клик — фильтр</span>
              </h3>
              {byCity.length === 0 ? (
                <div className="adm-geo-sub">Пока нет данных о городах.</div>
              ) : (
                <div className="adm-geo-list">
                  {byCity.map((c) => (
                    <button
                      type="button"
                      key={`${c.name}-${c.country}`}
                      className="adm-geo-row clickable"
                      onClick={() => setFilterCity((prev) => (prev === c.name ? '' : c.name))}
                    >
                      <div className="adm-geo-row-top">
                        <span className="adm-geo-row-name">
                          <span>{c.name}</span>
                          <span className="adm-geo-sub">· {c.country}</span>
                        </span>
                        <span className="adm-geo-row-meta">
                          {c.count} ({c.unique} уник. · {c.percent}%)
                        </span>
                      </div>
                      <div className="adm-geo-track">
                        <div className="adm-geo-fill" style={{ width: `${Math.max(4, c.percent)}%` }} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="adm-geo-three-col">
            <SimpleGroupBox title="📱 Устройства" items={byDevice} emptyText="Нет данных" />
            <SimpleGroupBox title="💻 Операционные системы" items={byOS} emptyText="Нет данных" />
            <SimpleGroupBox title="🌐 Браузеры" items={byBrowser} emptyText="Нет данных" />
          </div>

          <div className="adm-geo-two-col">
            <SimpleGroupBox title="🔗 Источники переходов" items={bySource} emptyText="Нет данных" />
            <SimpleGroupBox title="🧭 Популярные разделы" items={byPath} emptyText="Нет данных" />
          </div>

          <div className="adm-geo-box">
            <h3 className="adm-geo-box-title">
              <span>📋 Журнал последних заходов</span>
              <span className="adm-geo-sub">Показано: {recent.length}</span>
            </h3>
            {recent.length === 0 ? (
              <div className="adm-geo-sub">За выбранный период заходы не найдены.</div>
            ) : (
              <div className="adm-geo-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Время</th>
                      <th>Страна</th>
                      <th>Город</th>
                      <th>Источник города</th>
                      <th>Раздел</th>
                      <th>Откуда</th>
                      <th>Устройство / Браузер</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((row) => (
                      <tr key={row.id}>
                        <td>{fmtDateTime(row.visitedAt)}</td>
                        <td>
                          {row.countryCode ? <span className="adm-geo-code" style={{ marginRight: 6 }}>{row.countryCode}</span> : null}
                          {row.country}
                        </td>
                        <td><strong>{row.city}</strong></td>
                        <td>
                          <span className="adm-geo-src-badge">
                            {SOURCE_LABELS[row.citySource] || row.citySource || '—'}
                          </span>
                        </td>
                        <td><code>{row.path}</code></td>
                        <td>{row.referrer || 'Прямой заход'}</td>
                        <td>{[row.deviceType, row.os, row.browser].filter(Boolean).join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
