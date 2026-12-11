import { useMemo } from 'react';
import { reportGaps, reportTotals, reportFromEstimate, emptyReport, fmtMoney } from '../services/closeReport';
import './CloseReportPanel.css';

// Учёт по сданной заявке: материалы, техника (госномер, часы), люди (кто, роль, часы).
// Заполняют менеджер и инженер, аналитик дозаполняет пробелы и закрывает заявку.

const STEP_TEXT = {
  report: 'Работы сданы. Менеджер и инженер вносят, что ушло на объект, и инженер передаёт заявку аналитику.',
  analyst_review: 'Заявка у аналитика: он проверяет учёт, дозаполняет пробелы и закрывает заявку.',
  closed: 'Заявка закрыта аналитиком. Выписка собрана автоматически.',
};

function Rows({ title, hint, cols, rows, editable, onChange, onAdd, addLabel }) {
  return (
    <section className="crp-block">
      <header className="crp-block-head">
        <h4>{title}</h4>
        {hint && <span>{hint}</span>}
      </header>
      <div className="crp-table" role="table">
        <div className="crp-row crp-row--head" role="row" style={{ gridTemplateColumns: cols.map((c) => c.w).join(' ') + (editable ? ' 28px' : '') }}>
          {cols.map((c) => <span key={c.key} role="columnheader" className={c.num ? 'num' : ''}>{c.label}</span>)}
          {editable && <span />}
        </div>
        {rows.length === 0 && <div className="crp-empty">Пока пусто</div>}
        {rows.map((r, i) => (
          <div key={i} className="crp-row" role="row" style={{ gridTemplateColumns: cols.map((c) => c.w).join(' ') + (editable ? ' 28px' : '') }}>
            {cols.map((c) => (editable ? (
              <input
                key={c.key}
                aria-label={c.label}
                className={c.num ? 'num' : ''}
                inputMode={c.num ? 'decimal' : undefined}
                value={r[c.key] ?? ''}
                placeholder={c.ph || ''}
                onChange={(e) => onChange(i, c.key, e.target.value)}
              />
            ) : (
              <span key={c.key} className={c.num ? 'num' : ''}>{c.fmt ? c.fmt(r) : (r[c.key] || '—')}</span>
            )))}
            {editable && <button type="button" className="crp-del" aria-label="Убрать строку" onClick={() => onChange(i, null)}>×</button>}
          </div>
        ))}
      </div>
      {editable && <button type="button" className="crp-add" onClick={onAdd}>+ {addLabel}</button>}
    </section>
  );
}

export default function CloseReportPanel({ report, onChange, editable, stage, estimateItems, role }) {
  const r = report || emptyReport();
  const gaps = useMemo(() => reportGaps(report), [report]);
  const totals = useMemo(() => reportTotals(r), [r]);

  const setList = (key) => (i, field, value) => {
    const list = [...(r[key] || [])];
    if (field === null) list.splice(i, 1);
    else list[i] = { ...list[i], [field]: value };
    onChange({ ...r, [key]: list });
  };
  const add = (key, row) => () => onChange({ ...r, [key]: [...(r[key] || []), row] });
  const fromEstimate = () => {
    const draft = reportFromEstimate(estimateItems);
    onChange({ ...r, materials: [...(r.materials || []), ...draft.materials], equipment: [...(r.equipment || []), ...draft.equipment] });
  };
  const hasEstimate = (estimateItems || []).length > 0;

  return (
    <div className="crp">
      <div className={`crp-step crp-step--${stage || 'none'}`}>
        <strong>{stage === 'closed' ? 'Заявка закрыта' : stage === 'analyst_review' ? 'Проверка аналитика' : 'Учёт по объекту'}</strong>
        <span>{STEP_TEXT[stage] || 'Учёт заполняют, когда исполнитель сдал работы: кнопка «Сдать объект».'}</span>
      </div>

      <div className="crp-totals">
        <div><span>Материалы</span><strong>{fmtMoney(totals.materialsSum)}</strong><em>{totals.materials} поз.</em></div>
        <div><span>Техника</span><strong>{totals.equipmentHours} ч</strong><em>{totals.equipment} ед.</em></div>
        <div><span>Работало людей</span><strong>{totals.people}</strong><em>{totals.manHours} чел.-ч</em></div>
        <div className={gaps.length ? 'crp-warn' : 'crp-ok'}><span>Пробелы</span><strong>{gaps.length || 'Нет'}</strong><em>{gaps.length ? 'нужно дозаполнить' : 'можно закрывать'}</em></div>
      </div>

      {gaps.length > 0 && stage && stage !== 'closed' && (
        <ul className="crp-gaps" aria-label="Чего не хватает">
          {gaps.slice(0, 8).map((g) => <li key={g}>{g}</li>)}
          {gaps.length > 8 && <li>…и ещё {gaps.length - 8}</li>}
        </ul>
      )}

      {editable && hasEstimate && !(r.materials || []).length && !(r.equipment || []).length && (
        <button type="button" className="crp-fill" onClick={fromEstimate}>Взять материалы и технику из сметы, потом поправить по факту</button>
      )}

      <Rows
        title="Материалы"
        hint="что ушло на объект по факту"
        editable={editable}
        rows={r.materials || []}
        onChange={setList('materials')}
        onAdd={add('materials', { name: '', unit: '', qty: '', price: '' })}
        addLabel="материал"
        cols={[
          { key: 'name', label: 'Наименование', w: 'minmax(140px,3fr)', ph: 'Бетон М350' },
          { key: 'unit', label: 'Ед.', w: 'minmax(48px,0.7fr)', ph: 'м³' },
          { key: 'qty', label: 'Кол-во', w: 'minmax(64px,1fr)', num: 1 },
          { key: 'price', label: 'Цена, ₸', w: 'minmax(80px,1.2fr)', num: 1, fmt: (x) => fmtMoney(x.price) },
        ]}
      />

      <Rows
        title="Техника"
        hint="госномер и отработанные часы"
        editable={editable}
        rows={r.equipment || []}
        onChange={setList('equipment')}
        onAdd={add('equipment', { name: '', plate: '', driver: '', hours: '' })}
        addLabel="технику"
        cols={[
          { key: 'name', label: 'Техника', w: 'minmax(120px,2.4fr)', ph: 'Автокран 25 т' },
          { key: 'plate', label: 'Госномер', w: 'minmax(96px,1.3fr)', ph: '123 ABC 09' },
          { key: 'driver', label: 'Водитель', w: 'minmax(96px,1.5fr)' },
          { key: 'hours', label: 'Часы', w: 'minmax(56px,0.8fr)', num: 1 },
        ]}
      />

      <Rows
        title="Люди"
        hint="кто работал и сколько часов"
        editable={editable}
        rows={r.people || []}
        onChange={setList('people')}
        onAdd={add('people', { name: '', role: '', hours: '' })}
        addLabel="работника"
        cols={[
          { key: 'name', label: 'ФИО', w: 'minmax(140px,2.6fr)', ph: 'Ержан Сапаров' },
          { key: 'role', label: 'Роль', w: 'minmax(96px,1.5fr)', ph: 'сварщик' },
          { key: 'hours', label: 'Часы', w: 'minmax(56px,0.8fr)', num: 1 },
        ]}
      />

      <section className="crp-block">
        <header className="crp-block-head"><h4>Рабочих дней и примечание</h4></header>
        <div className="crp-note">
          <label>
            <span>Рабочих дней</span>
            <input inputMode="decimal" disabled={!editable} value={r.workDays || ''} onChange={(e) => onChange({ ...r, workDays: e.target.value })} />
          </label>
          <label className="crp-note-text">
            <span>{role === 'analyst' ? 'Примечание (при возврате — что доработать)' : 'Примечание'}</span>
            <textarea rows={2} disabled={!editable} value={r.note || ''} onChange={(e) => onChange({ ...r, note: e.target.value })} />
          </label>
        </div>
      </section>

      {(r.filledBy || r.sentBy || r.closedBy) && (
        <p className="crp-who">
          {r.filledBy && <>Заполнял: {r.filledBy}. </>}
          {r.sentBy && <>Передал аналитику: {r.sentBy}. </>}
          {r.closedBy && <>Закрыл: {r.closedBy}{r.closedAt ? `, ${new Date(r.closedAt).toLocaleDateString('ru-RU')}` : ''}. </>}
          {r.number && <>Выписка № {r.number}.</>}
        </p>
      )}
    </div>
  );
}
