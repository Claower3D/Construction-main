// Зимнее оформление включается само: снег — с 1 декабря по конец февраля, гирлянда — с 1 декабря по 14 января.
export const WINTER_KEY = 'qazgost_winter_off';

export function winterSeason(now = new Date()) {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return { snow: m === 12 || m <= 2, garland: m === 12 || (m === 1 && d <= 14) };
}

/** Экраны, где падающий снег мешал бы: камера, фото дефектов, замеры и 3D. Украшения там остаются. */
export const calmPath = (path) => /scan|defect|lidar|plan-3d|redesign|photo/i.test(path || '');
