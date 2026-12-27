/* QazGost: зимнее оформление внутри всех приложений и на экране выбора.
   Снег и сосульки — с 1 декабря до конца февраля, гирлянда — до 14 января, потом всё убирается само.
   Кнопка-снежинка выключает оформление сразу во всех приложениях (память у них общая). */
(function () {
  if (window.__qzWinter) return;
  window.__qzWinter = true;
  var now = new Date(), m = now.getMonth() + 1, d = now.getDate();
  if (!(m === 12 || m <= 2)) return;
  var lights = m === 12 || (m === 1 && d <= 14);
  var KEY = 'qazgost_winter_off';
  var root = document.documentElement;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var off = false;
  try { off = localStorage.getItem(KEY) === '1'; } catch (e) { /* память недоступна */ }
  root.classList.toggle('qg-winter', !off);

  // ── снег ──
  var cv, ctx, w = 0, h = 0, flakes = [], raf = 0, last = 0, calm = false;
  function make(y) {
    return { x: Math.random() * w, y: y == null ? Math.random() * h : y, r: 0.9 + Math.pow(Math.random(), 2) * 2.4, v: 16 + Math.random() * 30, a: 0.3 + Math.random() * 0.45, p: Math.random() * 6.3, s: 6 + Math.random() * 14 };
  }
  function size() {
    if (!cv) return;
    var k = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth; h = window.innerHeight;
    cv.width = w * k; cv.height = h * k;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (!flakes.length) for (var i = 0; i < 24; i += 1) flakes.push(make());
  }
  function draw(t) {
    raf = requestAnimationFrame(draw);
    if (t - last < 40) return; // 25 кадров в секунду: плавно и бережёт батарею
    var dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    for (var i = 0; i < flakes.length; i += 1) {
      var f = flakes[i];
      f.y += f.v * dt; f.p += dt;
      if (f.y > h + 5) f = flakes[i] = make(-5);
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(f.x + Math.sin(f.p) * f.s, f.y, f.r, 0, 6.3); ctx.fill();
    }
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (!cv) return;
    var on = !off && !still && !calm && !document.hidden;
    cv.style.display = on ? '' : 'none';
    if (on) { last = performance.now(); raf = requestAnimationFrame(draw); }
  }

  // ── гирлянда и кнопка ──
  var bar, btn;
  function place() {
    var head = document.querySelector('.qz-header, .vb-head');
    bar.classList.toggle('is-top', !head);
    bar.style.transform = 'translateY(' + (head ? Math.max(0, Math.round(head.getBoundingClientRect().bottom)) : 0) + 'px)';
    // камера или открытое окно: снег не рисуем
    var c = !!document.querySelector('video, [role="dialog"]');
    if (c !== calm) { calm = c; run(); }
  }
  function show() {
    root.classList.toggle('qg-winter', !off);
    Array.prototype.forEach.call(bar.querySelectorAll('i'), function (i) { i.style.display = off || !lights ? 'none' : ''; });
    btn.className = 'wn-toggle' + (off ? ' is-off' : '');
    btn.setAttribute('aria-pressed', String(!off));
    btn.setAttribute('aria-label', off ? 'Включить зимнее оформление' : 'Выключить зимнее оформление');
    run();
  }
  function mount() {
    cv = document.createElement('canvas');
    cv.className = 'wn-snow';
    cv.setAttribute('aria-hidden', 'true');
    ctx = cv.getContext('2d');
    bar = document.createElement('div');
    bar.className = 'wn-garland';
    bar.innerHTML = '<i class="wn-wire"></i><i class="wn-glow wn-glow--a"></i><i class="wn-glow wn-glow--b"></i>' +
      '<button type="button"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.6 10.6L7 9.7l-.9-3.4M20.4 13.4l-3.4.9.9 3.4M3.6 13.4l3.4.9-.9 3.4M20.4 10.6L17 9.7l.9-3.4"/></svg></button>';
    btn = bar.querySelector('button');
    btn.addEventListener('click', function () {
      off = !off;
      try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) { /* память недоступна */ }
      show();
    });
    document.body.appendChild(cv);
    document.body.appendChild(bar);
    size(); place(); show();
    window.addEventListener('resize', function () { size(); place(); });
    document.addEventListener('visibilitychange', run);
    setInterval(function () { if (!document.hidden) place(); }, 500);
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
