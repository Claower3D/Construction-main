import React, { useState, useMemo } from 'react';
import { noPrepaymentLabel } from '../services/walletEngine';
import { createPlatformOrder } from '../services/orderSyncService';
import { getAuthToken, getStoredCurrentUser } from '../services/platformUtils';

export default function EarthworkVolumesPage({ onBack, hideHeader = false }) {
  // Input dimensions (meters)
  // Поля хранятся как текст: иначе, пока человек стирает старое число, поле само подставляло «1»
  const [lengthRaw, setLength] = useState('25');
  const [widthRaw, setWidth] = useState('15');
  const [depthRaw, setDepth] = useState('3.2');
  const [distanceRaw, setDistanceKm] = useState('18'); // плечо вывоза, км
  const toNum = (v, max) => Math.min(max, Math.max(0, Number(String(v).replace(',', '.')) || 0));
  const length = toNum(lengthRaw, 5000);
  const width = toNum(widthRaw, 5000);
  const depth = toNum(depthRaw, 60);
  const distanceKm = toNum(distanceRaw, 1000);
  const isValid = length > 0 && width > 0 && depth > 0;
  const [slopeAngle, setSlopeAngle] = useState('1:0.5'); // 'vertical' | '1:0.5' | '1:1' | '1:1.5'
  const [soilType, setSoilType] = useState('loam'); // 'sand' | 'loam' | 'clay' | 'rock'
  const [truckCapacityTons, setTruckCapacityTons] = useState(25); // 15 or 25 tons
  
  const [toastMessage, setToastMessage] = useState(null);

  // Soil parameters: density (t/m3), loosening factor (Кр), base excavation rate (₸/m3)
  const soilParams = {
    sand: { name: 'Песок / Супесь', density: 1.6, factor: 1.12, rateM3: 1350, icon: '🏖️' },
    loam: { name: 'Суглинок обыкновенный', density: 1.75, factor: 1.22, rateM3: 1650, icon: '⛏️' },
    clay: { name: 'Глина тяжелая', density: 1.95, factor: 1.28, rateM3: 2100, icon: '🧱' },
    rock: { name: 'Скальный / мерзлый грунт', density: 2.4, factor: 1.40, rateM3: 4500, icon: '🪨' }
  };

  const currentSoil = soilParams[soilType] || soilParams.loam;

  // Slope factor
  const slopeCoeff = slopeAngle === 'vertical' ? 0 : slopeAngle === '1:0.5' ? 0.5 : slopeAngle === '1:1' ? 1.0 : 1.5;

  // Calculation calculations
  const calculations = useMemo(() => {
    // Bottom area
    const bottomArea = length * width;
    
    // Top area with slopes
    const topLength = length + 2 * (depth * slopeCoeff);
    const topWidth = width + 2 * (depth * slopeCoeff);
    const topArea = topLength * topWidth;

    // Prismoidal formula for excavation volume
    // V = H/6 * (A_bottom + A_top + 4 * A_middle)
    const midLength = (length + topLength) / 2;
    const midWidth = (width + topWidth) / 2;
    const midArea = midLength * midWidth;
    const geometricVolumeM3 = (depth / 6) * (bottomArea + topArea + 4 * midArea);

    // Loosened volume for transport
    const transportVolumeM3 = geometricVolumeM3 * currentSoil.factor;
    // плотность — в природном залегании, поэтому масса считается от объёма выемки, а не от разрыхлённого
    const totalMassTons = geometricVolumeM3 * currentSoil.density;

    // Machinery required
    // рейс ограничен и грузоподъёмностью, и объёмом кузова (15 т — 10 м³, 25 т — 20 м³)
    const truckBodyM3 = Number(truckCapacityTons) >= 25 ? 20 : 10;
    const truckTripsCount = Math.ceil(Math.max(totalMassTons / truckCapacityTons, transportVolumeM3 / truckBodyM3));
    const excavatorBucketM3 = 1.2; // 1.2 m3 bucket
    const excavatorCyclesPerHour = 45; // ~54 m3/hour
    const excavatorHoursTotal = Math.ceil(geometricVolumeM3 / (excavatorBucketM3 * excavatorCyclesPerHour * 0.85));
    const excavatorShifts = Math.ceil(excavatorHoursTotal / 8);

    // Costs (Kazakhstan Standard Market Rates in KZT)
    const excavationCost = Math.round(geometricVolumeM3 * currentSoil.rateM3);
    const truckRatePerTrip = 12000 + (distanceKm * 450); // base + km tariff
    const transportCost = Math.round(truckTripsCount * truckRatePerTrip);
    const landfillDisposalRatePerTon = 1100; // ₸/тонна на официальном полигоне ТБО
    const disposalCost = Math.round(totalMassTons * landfillDisposalRatePerTon);
    const totalEstimatedCost = excavationCost + transportCost + disposalCost;

    return {
      bottomArea: Math.round(bottomArea),
      topArea: Math.round(topArea),
      geometricVolumeM3: Math.round(geometricVolumeM3),
      transportVolumeM3: Math.round(transportVolumeM3),
      totalMassTons: Math.round(totalMassTons),
      truckTripsCount,
      excavatorHoursTotal,
      excavatorShifts,
      excavationCost,
      transportCost,
      disposalCost,
      totalEstimatedCost
    };
  }, [length, width, depth, slopeAngle, soilType, distanceKm, truckCapacityTons, currentSoil]);

  // Здесь была кнопка «AI-анализ глубины»: через 1,8 с она показывала введённую пользователем
  // глубину со случайным отклонением ±5% и подпись «точность 98.4%». Измерения по фото не было —
  // блок убран. Глубину задаёт пользователь по проекту или замеру на месте.

  // Заявка на земляные работы. Онлайн-оплата не подключена — без аванса через платформу.
  const handleCreateEarthworkOrder = async () => {
    if (!isValid) {
      setToastMessage('Укажите длину, ширину и глубину больше нуля.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }
    const title = `[🚜 ЗЕМЛЯНЫЕ РАБОТЫ] Разработка котлована ${calculations.geometricVolumeM3} м³ (${currentSoil.name})`;
    const cost = calculations.totalEstimatedCost;
    // Имя и телефон — из профиля вошедшего (подставляет createPlatformOrder). Раньше в заявку
    // вписывались вымышленные «+7 (701) 555-44-33» и «сектор А-3»: менеджер звонил в никуда.
    const user = getStoredCurrentUser();
    const city = (user?.city || '').trim() || (() => { try { return localStorage.getItem('app_region') || ''; } catch { return ''; } })() || 'Алматы';

    try {
      createPlatformOrder({
        title,
        amount: cost,
        paymentMethod: noPrepaymentLabel(),
        type: 'earthworks',
        city,
        budget: `${cost.toLocaleString('ru-RU')} ₸`,
        totalSum: cost,
        description: `Выемка: ${calculations.geometricVolumeM3} м³, вывоз ${calculations.truckTripsCount} рейсов самосвалов (${truckCapacityTons} т), плечо ${distanceKm} км. Грунт: ${currentSoil.name}. Котлован ${length} × ${width} × ${depth} м.`,
        stages: [
          { id: 'STG-1', name: 'Этап 1: Снятие растительного слоя и планировка', status: 'pending', progress: 0, percent: 15, budget: Math.round(cost * 0.15) },
          { id: 'STG-2', name: 'Этап 2: Механизированная выемка грунта экскаватором', status: 'pending', progress: 0, percent: 50, budget: Math.round(cost * 0.50) },
          { id: 'STG-3', name: 'Этап 3: Погрузка, вывоз самосвалами и утилизация на полигоне', status: 'pending', progress: 0, percent: 35, budget: Math.round(cost * 0.35) }
        ]
      });

      setToastMessage(getAuthToken()
        ? 'Заявка на земляные работы отправлена менеджеру. Предоплата не списывается — оплату согласуете с подрядчиком.'
        : 'Заявка сохранена только на этом устройстве. Войдите в аккаунт, чтобы отправить её менеджеру.');
      setTimeout(() => setToastMessage(null), 6000);
    } catch (e) {
      setToastMessage('Не удалось создать заявку. Попробуйте ещё раз.');
      setTimeout(() => setToastMessage(null), 6000);
    }
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: hideHeader ? '0' : '1.5rem', color: '#fff' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 9999,
          background: 'linear-gradient(135deg, #10b981, #059669)',
          color: '#fff',
          padding: '1rem 1.5rem',
          borderRadius: '16px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
          fontWeight: 800,
          border: '1px solid rgba(255,255,255,0.3)',
          animation: 'fadeIn 0.3s ease'
        }}>
          {toastMessage}
        </div>
      )}

      {/* Header */}
      {!hideHeader && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.8rem', fontWeight: 900, color: '#fff' }}>
              📐 Геодезический 3D-расчёт выемки и насыпи грунта (ЭСН РК)
            </h1>
            <p style={{ margin: '0.4rem 0 0 0', color: '#a39cc2', fontSize: '0.9rem' }}>
              Точный инженерный расчёт объёмов котлована, коэффициентов разрыхления, смен экскаватора и рейсов самосвалов
            </p>
          </div>
          {onBack && (
            <button 
              onClick={onBack}
              style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', padding: '0.6rem 1.2rem', borderRadius: '12px', cursor: 'pointer', fontWeight: 700 }}
            >
              ← Назад
            </button>
          )}
        </div>
      )}

      {/* Main Grid: Parameters on Left, 3D Preview & Costs on Right */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem' }}>
        
        {/* Left Column: Dimensions & Soil Selection */}
        <div className="ep-panel" style={{ borderRadius: '20px', padding: '1.5rem' }}>
          <h3 style={{ margin: '0 0 1.2rem 0', fontSize: '1.15rem', color: '#b9a4ff', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>⛏️</span> 1. Геометрические параметры котлована
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
                Длина по дну (м):
              </label>
              <input 
                type="number" 
                aria-label="Длина по дну, м"
                value={lengthRaw} 
                onChange={e => setLength(e.target.value)}
                style={{ width: '100%', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', padding: '0.65rem 0.8rem', color: '#fff', fontWeight: 700 }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
                Ширина по дну (м):
              </label>
              <input 
                type="number" 
                aria-label="Ширина по дну, м"
                value={widthRaw} 
                onChange={e => setWidth(e.target.value)}
                style={{ width: '100%', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', padding: '0.65rem 0.8rem', color: '#fff', fontWeight: 700 }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.2rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
                Глубина котлована (м):
              </label>
              <input 
                type="number" 
                step="0.1"
                aria-label="Глубина котлована, м"
                value={depthRaw} 
                onChange={e => setDepth(e.target.value)}
                style={{ width: '100%', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', padding: '0.65rem 0.8rem', color: '#fff', fontWeight: 700 }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
                Крутизна откоса (СНиП):
              </label>
              <select 
                aria-label="Крутизна откоса"
                value={slopeAngle}
                onChange={e => setSlopeAngle(e.target.value)}
                style={{ width: '100%', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', padding: '0.65rem 0.8rem', color: '#fff', fontWeight: 700 }}
              >
                <option value="vertical">Вертикальный (с креплением 90°)</option>
                <option value="1:0.5">Откос 1:0.5 (Суглинок сухой)</option>
                <option value="1:1">Откос 1:1 (Глина / влажный)</option>
                <option value="1:1.5">Откос 1:1.5 (Песчаный грунт)</option>
              </select>
            </div>
          </div>

          <h3 style={{ margin: '1.2rem 0 0.8rem 0', fontSize: '1.15rem', color: '#b9a4ff', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>🧱</span> 2. Характеристики грунта и логистика
          </h3>

          <div style={{ marginBottom: '1rem' }}>
            <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
              Категория и тип грунта:
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              {Object.entries(soilParams).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSoilType(key)}
                  style={{
                    background: soilType === key ? 'rgba(185, 164, 255, 0.2)' : 'rgba(255,255,255,0.03)',
                    border: soilType === key ? '2px solid #b9a4ff' : '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    padding: '0.6rem',
                    color: '#fff',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '0.78rem',
                    fontWeight: 700
                  }}
                >
                  <div>{item.icon} {item.name}</div>
                  <div style={{ fontSize: '0.7rem', color: '#a39cc2', marginTop: '0.2rem' }}>Кр = {item.factor} • {item.density} т/м³</div>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.2rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
                Плечо вывоза (км):
              </label>
              <input 
                type="number" 
                aria-label="Плечо вывоза, км"
                value={distanceRaw} 
                onChange={e => setDistanceKm(e.target.value)}
                style={{ width: '100%', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', padding: '0.65rem 0.8rem', color: '#fff', fontWeight: 700 }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', color: '#cbc5e3', fontWeight: 700, display: 'block', marginBottom: '0.3rem' }}>
                Грузоподъемность самосвала:
              </label>
              <select 
                aria-label="Грузоподъёмность самосвала"
                value={truckCapacityTons}
                onChange={e => setTruckCapacityTons(Number(e.target.value))}
                style={{ width: '100%', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '10px', padding: '0.65rem 0.8rem', color: '#fff', fontWeight: 700 }}
              >
                <option value="15">КамАЗ 65115 (15 тонн / 10 м³)</option>
                <option value="25">Shacman / Howo (25 тонн / 20 м³)</option>
              </select>
            </div>
          </div>

        </div>

        {/* Right Column: 3D Visualization, Bill of Quantities & Order Action */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          
          {/* Engineering Calculations Summary Card */}
          <div className="ep-panel ep-panel--gold" style={{ borderRadius: '20px', padding: '1.5rem' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.25rem', color: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>📊 Сводка объемов (WBS СНиП РК)</span>
              <span style={{ fontSize: '0.8rem', color: '#a39cc2', fontWeight: 500 }}>ЭСН РК</span>
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '1.2rem' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.8rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                <small style={{ color: '#a39cc2', fontSize: '0.74rem', display: 'block' }}>Геометрический объём:</small>
                <strong style={{ fontSize: '1.2rem', color: '#b9a4ff' }}>{calculations.geometricVolumeM3.toLocaleString('ru-RU')} м³</strong>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.8rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                <small style={{ color: '#a39cc2', fontSize: '0.74rem', display: 'block' }}>Транспортный объём (Кр):</small>
                <strong style={{ fontSize: '1.2rem', color: '#f59e0b' }}>{calculations.transportVolumeM3.toLocaleString('ru-RU')} м³</strong>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem', marginBottom: '1.2rem' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.6rem', borderRadius: '10px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.7rem', color: '#a39cc2', display: 'block' }}>Вес грунта:</span>
                <strong style={{ fontSize: '1rem', color: '#fff' }}>{calculations.totalMassTons} т</strong>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.6rem', borderRadius: '10px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.7rem', color: '#a39cc2', display: 'block' }}>Рейсов самосвала:</span>
                <strong style={{ fontSize: '1rem', color: '#10b981' }}>{calculations.truckTripsCount}</strong>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.6rem', borderRadius: '10px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.7rem', color: '#a39cc2', display: 'block' }}>Смен экскаватора:</span>
                <strong style={{ fontSize: '1rem', color: '#b9a4ff' }}>{calculations.excavatorShifts}</strong>
              </div>
            </div>

            {/* Cost Breakdown */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#cbc5e3' }}>
                <span>⛏️ Выемка грунта экскаватором:</span>
                <strong>{calculations.excavationCost.toLocaleString('ru-RU')} ₸</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#cbc5e3' }}>
                <span>🚚 Вывоз самосвалами ({distanceKm} км):</span>
                <strong>{calculations.transportCost.toLocaleString('ru-RU')} ₸</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#cbc5e3' }}>
                <span>♻️ Утилизация на полигоне ТБО:</span>
                <strong>{calculations.disposalCost.toLocaleString('ru-RU')} ₸</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem', paddingTop: '0.8rem', borderTop: '1px solid rgba(246, 196, 83, 0.3)' }}>
                <span style={{ fontSize: '1rem', fontWeight: 800, color: '#fff' }}>Итого сметная стоимость:</span>
                <strong style={{ fontSize: '1.5rem', color: '#f2b84b' }}>{calculations.totalEstimatedCost.toLocaleString('ru-RU')} ₸</strong>
              </div>
            </div>

            {/* Action Button */}
            <button
              type="button"
              className="btn-save-primary"
              onClick={handleCreateEarthworkOrder}
              style={{
                marginTop: '1.2rem',
                width: '100%',
                background: 'linear-gradient(90deg, #f59e0b, #b9a4ff, #7c3aed)',
                border: 'none',
                borderRadius: '14px',
                padding: '1rem',
                color: '#fff',
                fontSize: '1rem',
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: '0 10px 25px rgba(185, 164, 255, 0.4)',
                transition: 'all 0.3s ease'
              }}
            >
              Отправить заявку на земляные работы →
            </button>
          </div>

          {/* Quick Machinery Recommendations */}
          <div className="ep-panel" style={{ borderRadius: '20px', padding: '1.2rem' }}>
            <h4 style={{ margin: '0 0 0.8rem 0', fontSize: '0.95rem', color: '#b9a4ff', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>🚜</span> Рекомендуемый парк техники на объекте:
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.3)', padding: '0.6rem 0.8rem', borderRadius: '10px' }}>
                <span style={{ fontSize: '0.85rem' }}>🚜 Экскаватор Hitachi ZX240 (ковш 1.2 м³)</span>
                <span style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 700 }}>25 000 ₸/час</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.3)', padding: '0.6rem 0.8rem', borderRadius: '10px' }}>
                <span style={{ fontSize: '0.85rem' }}>🚚 Самосвал Shacman F3000 (25 тонн)</span>
                <span style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 700 }}>18 000 ₸/час</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.3)', padding: '0.6rem 0.8rem', borderRadius: '10px' }}>
                <span style={{ fontSize: '0.85rem' }}>🚜 Бульдозер CAT D6R (планировка отвала)</span>
                <span style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 700 }}>32 000 ₸/час</span>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
