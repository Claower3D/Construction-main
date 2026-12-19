// Документ кабинета «Студия» (планер, задачи, календарь, команда): загрузка, сохранение на сервер, отмена.
// Сервер — /api/v1/studio/doc с версией; если он недоступен, работаем с копией в браузере и говорим об этом.
import { useCallback, useEffect, useRef, useState } from 'react';
import { authHeaders } from '../../services/platformUtils';
import { normalizeDoc } from '../../analyst/planner';

const CACHE = 'qazgost_studio_doc';
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { return null; } };
const writeCache = (data) => { try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch { /* копия в браузере не обязательна */ } };

export default function useStudioDoc(onNote) {
  const [doc, setDoc] = useState(() => normalizeDoc(readCache()));
  const [status, setStatus] = useState('loading'); // loading | ready | local
  const s = useRef({ doc, version: 0, local: false, saving: false, dirty: false, timer: null, undo: null, note: onNote });
  s.current.note = onNote;

  const show = (d) => { s.current.doc = d; setDoc(d); writeCache(d); };

  const pull = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/studio/doc', { headers: authHeaders() });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      s.current.version = body.version || 0;
      s.current.local = false;
      if (body.data) show(normalizeDoc(body.data));
      else if (s.current.doc.people.length || s.current.doc.sessions.length || s.current.doc.tasks.length) s.current.dirty = true; // на сервере пусто, а в браузере есть — отправим
      setStatus('ready');
      if (s.current.dirty) push(); // eslint-disable-line no-use-before-define
    } catch {
      s.current.local = true;
      setStatus('local');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const push = useCallback(async () => {
    const st = s.current;
    writeCache(st.doc);
    if (st.local) return;
    if (st.saving) { st.dirty = true; return; }
    st.saving = true; st.dirty = false;
    try {
      const res = await fetch('/api/v1/studio/doc', { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ version: st.version, data: st.doc }) });
      if (res.status === 409) {
        const body = await res.json();
        st.version = body.version || 0; st.undo = null; st.dirty = false;
        show(normalizeDoc(body.data));
        if (st.note) st.note('Данные изменили с другого устройства — показываю свежие. Повторите последнее действие.');
      } else if (!res.ok) {
        throw new Error(String(res.status));
      } else {
        st.version = (await res.json()).version;
      }
    } catch {
      if (st.note) st.note('Не удалось сохранить на сервере: изменения пока только в этом браузере.');
    } finally {
      st.saving = false;
      if (st.dirty) push();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { pull(); return () => clearTimeout(s.current.timer); }, [pull]);

  /** Меняет документ: mutator(prev) → next. Последнее изменение можно отменить через undo(). */
  const apply = useCallback((mutator) => {
    const st = s.current;
    const next = normalizeDoc(mutator(st.doc));
    st.undo = st.doc;
    show(next);
    clearTimeout(st.timer);
    st.timer = setTimeout(push, 450);
    return next;
  }, [push]);

  const undo = useCallback(() => {
    const st = s.current;
    if (!st.undo) return false;
    const prev = st.undo; st.undo = null;
    show(prev);
    clearTimeout(st.timer);
    st.timer = setTimeout(push, 200);
    return true;
  }, [push]);

  return { doc, status, apply, undo, reload: pull };
}
