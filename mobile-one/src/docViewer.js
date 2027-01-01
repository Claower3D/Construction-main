import { onOpenDoc, patchWindow, printHtml } from './native.js';

// Сметы, акты и выписки сайт открывает «в новом окне» и пишет туда страницу. В телефоне окон нет,
// поэтому отдаём ему рамку внутри приложения: сверху «Закрыть» и «Печать / PDF».
let current = null;
export const closeDoc = () => { if (!current) return false; current.remove(); current = null; return true; };

export function installDocViewer() {
  onOpenDoc(() => {
    closeDoc();
    const box = document.createElement('div');
    box.className = 'qo-doc';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Документ');
    box.innerHTML = '<div class="qo-doc-bar"><button type="button" data-a="close">Закрыть</button><button type="button" data-a="size">Крупнее</button><button type="button" data-a="print" class="is-main">Печать или PDF</button></div><div class="qo-doc-body"></div>';
    const frame = document.createElement('iframe');
    frame.title = 'Документ';
    const body = box.querySelector('.qo-doc-body');
    body.appendChild(frame);
    document.body.appendChild(box);
    current = box;
    // документы свёрстаны под лист А4: на телефоне показываем лист целиком, «Крупнее» — обычный размер с прокруткой вбок
    let big = false;
    const size = box.querySelector('[data-a=size]');
    const fit = () => {
      const w = body.clientWidth;
      const sheet = Math.max(w, 760);
      const k = big ? 1 : w / sheet;
      frame.style.width = `${sheet}px`;
      frame.style.height = `${body.clientHeight / k}px`;
      frame.style.transform = k === 1 ? '' : `scale(${k})`;
      size.hidden = sheet === w;
      size.textContent = big ? 'Весь лист' : 'Крупнее';
    };
    size.onclick = () => { big = !big; fit(); };
    new ResizeObserver(fit).observe(body);
    fit();
    const win = frame.contentWindow;
    const doc = win.document;
    win.__qgPrint = win.print.bind(win);
    win.print = () => printHtml(win);
    win.close = closeDoc;
    patchWindow(win);
    // document.open() снимает обработчики нажатий — после записи документа ставим их снова
    const done = doc.close.bind(doc);
    doc.close = () => { done(); patchClicks(win); };
    box.querySelector('[data-a=close]').onclick = closeDoc;
    box.querySelector('[data-a=print]').onclick = () => printHtml(win);
    return win;
  });
}

function patchClicks(win) {
  // нажатие на ссылку внутри документа ведём через патч click(): он сам решит, скачать или открыть снаружи
  win.document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]');
    if (a && !e.defaultPrevented && !(a.getAttribute('href') || '').startsWith('#') && e.isTrusted) { e.preventDefault(); a.click(); }
  });
}
