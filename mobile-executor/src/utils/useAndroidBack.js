// Кнопка «Назад» на Android: сначала закрывает открытое окно, потом возвращает на первую вкладку,
// и только с неё — к выбору приложения. onBack() возвращает true, если ему было что закрыть.
// Одинаковая копия лежит в mobile-manager, mobile-engineer и mobile-executor (src/utils/useAndroidBack.js).
import { useEffect, useRef } from 'react';

const isGuard = (state) => !!(state && state.qzGuard);

export function useAndroidBack(onBack, enabled = true) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!enabled) return undefined;
    if (!isGuard(window.history.state)) window.history.pushState({ qzGuard: true }, '');
    const onPop = (e) => {
      if (isGuard(e.state)) return; // вернулись с более глубокого шага (например, живой камеры)
      if (ref.current()) window.history.pushState({ qzGuard: true }, '');
      else window.history.back();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [enabled]);
}
