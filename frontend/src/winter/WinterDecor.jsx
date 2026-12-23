import React, { useEffect, useRef, useState } from 'react';
import { calmPath, winterSeason, WINTER_KEY } from './season';
import './winter.css';

const readOff = () => { try { return localStorage.getItem(WINTER_KEY) === '1'; } catch { return false; } };

function Snow() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv.getContext('2d');
    let w = 0, h = 0, flakes = [], raf = 0, last = 0;
    const make = (y) => ({ x: Math.random() * w, y: y ?? Math.random() * h, r: 0.9 + Math.random() ** 2 * 2.6, v: 16 + Math.random() * 34, a: 0.35 + Math.random() * 0.5, p: Math.random() * 6.3, s: 6 + Math.random() * 16 });
    const size = () => {
      const k = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth; h = window.innerHeight;
      cv.width = w * k; cv.height = h * k;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const n = w < 768 ? 26 : Math.min(80, Math.round(w / 20));
      while (flakes.length < n) flakes.push(make());
      flakes.length = n;
    };
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 32) return; // 30 кадров в секунду хватает, а батарею бережёт
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      if (calmPath(window.location.pathname)) return;
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.y += f.v * dt; f.p += dt;
        if (f.y > h + 5) Object.assign(f, make(-5));
        ctx.globalAlpha = f.a;
        ctx.beginPath(); ctx.arc(f.x + Math.sin(f.p) * f.s, f.y, f.r, 0, 6.3); ctx.fill();
      }
    };
    const toggle = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(draw); } };
    size(); toggle();
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', toggle);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); document.removeEventListener('visibilitychange', toggle); };
  }, []);
  return <canvas ref={ref} className="wn-snow" aria-hidden="true" />;
}

/** Гирлянда висит под шапкой той страницы, что открыта сейчас */
function Garland({ lights, off, onToggle }) {
  const ref = useRef(null);
  useEffect(() => {
    let raf = 0;
    const place = () => {
      raf = 0;
      const head = document.querySelector('.header-wrapper, .main-top-header');
      const y = head ? Math.max(0, Math.round(head.getBoundingClientRect().bottom)) : 0;
      if (ref.current) ref.current.style.transform = `translateY(${y}px)`;
    };
    const plan = () => { raf ||= requestAnimationFrame(place); };
    place();
    window.addEventListener('scroll', plan, { passive: true, capture: true });
    window.addEventListener('resize', plan);
    const timer = setInterval(plan, 700); // переход на страницу с другой шапкой
    return () => { cancelAnimationFrame(raf); clearInterval(timer); window.removeEventListener('scroll', plan, { capture: true }); window.removeEventListener('resize', plan); };
  }, []);
  const label = off ? 'Включить зимнее оформление' : 'Выключить зимнее оформление';
  return (
    <div ref={ref} className="wn-garland">
      {lights && !off && <><i className="wn-wire" /><i className="wn-glow wn-glow--a" /><i className="wn-glow wn-glow--b" /></>}
      <button type="button" className={`wn-toggle${off ? ' is-off' : ''}`} onClick={onToggle} aria-label={label} title={label} aria-pressed={!off}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.6 10.6L7 9.7l-.9-3.4M20.4 13.4l-3.4.9.9 3.4M3.6 13.4l3.4.9-.9 3.4M20.4 10.6L17 9.7l.9-3.4" />
        </svg>
      </button>
    </div>
  );
}

export default function WinterDecor() {
  const [season] = useState(() => winterSeason());
  const [off, setOff] = useState(readOff);
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const on = season.snow && !off;
  useEffect(() => {
    document.documentElement.classList.toggle('qg-winter', on);
    return () => document.documentElement.classList.remove('qg-winter');
  }, [on]);
  if (!season.snow) return null;
  const toggle = () => setOff((v) => { try { localStorage.setItem(WINTER_KEY, v ? '0' : '1'); } catch { /* хранилище недоступно */ } return !v; });
  return (
    <>
      {on && !still && <Snow />}
      <Garland lights={season.garland} off={off} onToggle={toggle} />
    </>
  );
}
