import React from 'react';

/* Значки кабинета «Застройщик».
   Один набор, нарисованный в одной манере: сетка 24 × 24, линия 1.7, скруглённые концы,
   главная форма залита тем же цветом вполсилы (класс d) — получается мягкий двухтонный рисунок.
   Раньше на кнопках стояли эмодзи и типографские знаки (＋ ⬆ 🗑): на каждом устройстве они
   выглядели по-своему и не совпадали по высоте с текстом. */
const P = {
  calendar: <><rect className="d" x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M8 14h2.5M13.5 14H16M8 17h2.5" /></>,
  fact: <><rect className="d" x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M8.6 15l2.2 2.2 4.6-4.9" /></>,
  team: <><circle className="d" cx="9" cy="8" r="3.2" /><path className="d" d="M3.2 19.5c0-3.2 2.6-5.4 5.8-5.4s5.8 2.2 5.8 5.4z" /><circle cx="17" cy="9.2" r="2.4" /><path d="M16.6 14.2c2.6.3 4.4 2.2 4.4 5.3" /></>,
  building: <><path className="d" d="M5 20.5V5a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 5v15.5z" /><path d="M3 20.5h18M9 8h1.6M13.4 8H15M9 11.8h1.6M13.4 11.8H15M10.3 20.5v-4.3h3.4v4.3" /></>,
  plus: <><circle className="d" cx="12" cy="12" r="8.5" /><path d="M12 8v8M8 12h8" /></>,
  ruler: <><path className="d" d="M4 20V5.5L18.5 20z" /><path d="M8 20v-1.8M11.5 20v-1.8M4 12.5h1.8M4 16h1.8M8 15.3V17h1.7" /></>,
  inspect: <><circle className="d" cx="10.5" cy="10.5" r="6.5" /><path d="M15.4 15.4L20.5 20.5M7.8 10.7l1.9 1.9 3.4-3.7" /></>,
  box: <><path className="d" d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5" /></>,
  doc: <><path className="d" d="M7 3.5h7l4.5 4.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" /><path d="M14 3.5V8h4.5M9 12.5h6M9 16h6" /></>,
  shield: <><path className="d" d="M12 3l7 2.6v5.2c0 4.6-2.9 8.2-7 10.2-4.1-2-7-5.6-7-10.2V5.6z" /><path d="M8.9 11.9l2.2 2.2 4-4.4" /></>,
  table: <><rect className="d" x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M3.5 9.8h17M3.5 14.4h17M9.5 5v14" /></>,
  chart: <><rect className="d" x="4.5" y="12" width="3.6" height="7.5" rx="1" /><rect className="d" x="10.2" y="7.5" width="3.6" height="12" rx="1" /><rect className="d" x="15.9" y="4" width="3.6" height="15.5" rx="1" /><path d="M3 20.5h18" /></>,
  upload: <><path className="d" d="M4.5 14.5v3A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-3z" /><path d="M12 15V4M8 8l4-4 4 4" /></>,
  download: <><path className="d" d="M4.5 14.5v3A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-3z" /><path d="M12 4v11M8 11l4 4 4-4" /></>,
  edit: <><path className="d" d="M4.5 19.5l1-4.2L16 4.8a2.1 2.1 0 0 1 3 3L8.6 18.4z" /><path d="M14.3 6.5l3 3M13 20h7" /></>,
  trash: <><path className="d" d="M6.3 7l1 12.2a1.5 1.5 0 0 0 1.5 1.3h6.4a1.5 1.5 0 0 0 1.5-1.3L17.7 7z" /><path d="M4.5 7h15M9.5 7V4.5h5V7M10.2 11v5.5M13.8 11v5.5" /></>,
  list: <><rect className="d" x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M10 9h6.5M10 12.5h6.5M10 16h4" /><path d="M7 9h.1M7 12.5h.1M7 16h.1" strokeWidth="2.4" /></>,
  progress: <><circle className="d" cx="12" cy="12" r="8.5" /><path d="M12 7.3V12l3.2 2" /></>,
  done: <><circle className="d" cx="12" cy="12" r="8.5" /><path d="M8 12.3l2.7 2.7 5.3-5.7" /></>,
  alert: <><path className="d" d="M12 4.2l8.8 15.3H3.2z" /><path d="M12 10v4.4" /><path d="M12 17h.1" strokeWidth="2.4" /></>,
  camera: <><path className="d" d="M4.5 8.5h2.8L8.8 6h6.4l1.5 2.5h2.8A1.5 1.5 0 0 1 21 10v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18v-8a1.5 1.5 0 0 1 1.5-1.5z" /><circle cx="12" cy="13.6" r="3.3" /></>,
  layers: <><path className="d" d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z" /><path d="M3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" /></>,
};

/**
 * Значок. name — что нарисовать; tone — цвет (gold, violet, cyan, mint, rose, slate);
 * badge — показать на плитке с мягкой заливкой того же цвета (для вкладок и плашек);
 * без badge значок встаёт в строку с текстом кнопки и берёт её цвет.
 */
export default function VipIcon({ name, tone = '', badge = false, className = '' }) {
  const svg = (
    <svg className={badge ? '' : `vip-ic ${className}`.trim()} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {P[name] || P.list}
    </svg>
  );
  if (!badge) return svg;
  return <span className={`vip-ico ${tone ? `t-${tone}` : ''} ${className}`.trim()} aria-hidden="true">{svg}</span>;
}

/**
 * Объёмная картинка для кнопки: сгенерированные изображения в одном стиле,
 * лежат в public/vip-icons (webp с прозрачным фоном, 160 × 160).
 * Рисованные значки выше остаются для мелких кнопок, где картинка в 16 пикселей не читается.
 */
export function VipPic({ name, size = 44, className = '' }) {
  return <img className={`vip-pic ${className}`.trim()} src={`${import.meta.env.BASE_URL}vip-icons/${name}.webp`} width={size} height={size} alt="" aria-hidden="true" decoding="async" draggable="false" />;
}
