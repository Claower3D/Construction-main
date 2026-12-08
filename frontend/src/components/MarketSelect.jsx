import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './MarketSelect.css';

export default function MarketSelect({
  value,
  onChange,
  options = [],
  ariaLabel,
  icon = null,
  variant = 'pill', // 'pill' | 'field'
  searchable = false,
  searchPlaceholder = 'Поиск…',
  className = '',
  align = 'left',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const listId = useId();

  const selected = useMemo(
    () => options.find((o) => String(o.value) === String(value)) || options[0] || null,
    [options, value]
  );

  const showSearch = searchable || options.length >= 8;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      String(o.label || '').toLowerCase().includes(q) ||
      String(o.meta || '').toLowerCase().includes(q)
    );
  }, [options, query]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minW = Math.max(rect.width, variant === 'field' ? rect.width : 240);
    const maxW = Math.min(340, window.innerWidth - 20);
    const width = Math.min(Math.max(minW, rect.width), maxW);

    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - 10) left = window.innerWidth - width - 10;
    if (left < 10) left = 10;

    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(180, Math.min(340, openUp ? spaceAbove : spaceBelow));

    setCoords({
      left,
      width,
      maxHeight,
      top: openUp ? undefined : rect.bottom + 8,
      bottom: openUp ? window.innerHeight - rect.top + 8 : undefined,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) {
      setQuery('');
      return undefined;
    }
    updatePosition();
    const onOutside = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onReposition = () => updatePosition();

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);

    const t = showSearch ? setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 20) : null;
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
      if (t) clearTimeout(t);
    };
  }, [open, showSearch]);

  const handleSelect = (val) => {
    setOpen(false);
    onChange?.(val);
  };

  return (
    <div className={`msel-root msel-root--${variant} ${open ? 'is-open' : ''} ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className="msel-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
      >
        {icon && <span className="msel-trigger-icon" aria-hidden="true">{icon}</span>}
        {selected?.img && (
          <img src={selected.img} alt="" className="msel-trigger-img" draggable="false" />
        )}
        <span className="msel-trigger-label">{selected ? selected.label : 'Выбрать'}</span>
        {selected?.meta && <span className="msel-trigger-meta">{selected.meta}</span>}
        <svg className="msel-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && coords && createPortal(
        <div
          ref={menuRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className={`msel-popover ${coords.openUp ? 'is-up' : ''}`}
          style={{
            left: `${coords.left}px`,
            width: `${coords.width}px`,
            top: coords.top !== undefined ? `${coords.top}px` : undefined,
            bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
          }}
        >
          {showSearch && (
            <div className="msel-search-wrap">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                ref={searchRef}
                type="text"
                className="msel-search-input"
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className="msel-search-clear" onClick={() => setQuery('')} aria-label="Очистить">✕</button>
              )}
            </div>
          )}

          <div className="msel-list" style={{ maxHeight: `${coords.maxHeight - (showSearch ? 52 : 12)}px` }}>
            {filtered.length === 0 ? (
              <div className="msel-empty">Ничего не найдено</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`msel-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => handleSelect(opt.value)}
                  >
                    {opt.img ? (
                      <img src={opt.img} alt="" className="msel-option-img" draggable="false" />
                    ) : opt.icon ? (
                      <span className="msel-option-icon" aria-hidden="true">{opt.icon}</span>
                    ) : null}
                    <span className="msel-option-label">{opt.label}</span>
                    {opt.meta && <span className="msel-option-meta">{opt.meta}</span>}
                    <span className="msel-option-check" aria-hidden="true">{isSelected ? '✓' : ''}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
