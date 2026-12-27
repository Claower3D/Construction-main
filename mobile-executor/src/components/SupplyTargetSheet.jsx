import React, { useState } from 'react';
import { X, Package } from 'lucide-react';
import { EmptyState, formatMoney } from './ui/kit';

/** Куда отнести корзину маркета: заявка записывается в выбранный объект и уходит менеджеру. */
export default function SupplyTargetSheet({ cart, targets: all, onPick, onClose }) {
  const inWork = (o) => (/работе|на объекте/i.test(o.status || '') ? 0 : 1);
  const targets = [...all].sort((a, b) => inWork(a) - inWork(b)); // сначала те, где уже работают
  const [id, setId] = useState(targets.length === 1 ? targets[0].id : '');
  const items = cart.estimateItems || [];
  return (
    <div className="qz-scrim" onClick={onClose}>
      <div className="qz-sheet" role="dialog" aria-modal="true" aria-labelledby="supply-title" onClick={(e) => e.stopPropagation()}>
        <div className="qz-sheet-head">
          <div className="qz-grow">
            <h2 id="supply-title" className="qz-h2">Для какого объекта?</h2>
            <div className="qz-small qz-muted">Позиций: {items.length}, на {formatMoney(cart.budget)}</div>
          </div>
          <button type="button" className="qz-iconbtn" aria-label="Закрыть" onClick={onClose}><X size={22} /></button>
        </div>
        <div className="qz-sheet-body">
          {targets.length === 0 ? (
            <EmptyState icon={<Package size={28} />} title="Активных объектов нет" text="Корзина сохранится. Заявку можно отправить, когда появится объект." />
          ) : (
            <>
              <div role="radiogroup" aria-labelledby="supply-title" style={{ display: 'grid', gap: 6 }}>
                {targets.map((o) => {
                  const on = o.id === id;
                  return (
                    <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => setId(o.id)}
                      style={{ minHeight: 52, padding: '8px 12px', textAlign: 'left', borderRadius: 'var(--r-md)', color: 'var(--text)', border: `1px solid ${on ? 'var(--accent-line)' : 'var(--line)'}`, background: on ? 'var(--accent-soft)' : 'var(--surface)' }}>
                      <span className="qz-h3" style={{ display: 'block' }}>{o.title}</span>
                      <span className="qz-xs qz-faint">{[o.client, o.location].filter(Boolean).join(', ')}</span>
                    </button>
                  );
                })}
              </div>
              {id && <button type="button" className="qz-btn is-primary is-block" style={{ marginTop: 'var(--sp-3)', position: 'sticky', bottom: 0 }} onClick={() => onPick(id)}>Отправить заявку</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
