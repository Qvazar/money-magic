import { useMemo, useState } from 'react';
import type { Category, Tx } from '../db';
import { moveTxs } from '../service';
import { dateDa, dkk2 } from '../format';

export function CategorySelect({ cats, value, onChange, placeholder }: { cats: Category[]; value: number | null; onChange: (id: number) => void; placeholder?: string }) {
  const mains = cats.filter((c) => c.parentId == null);
  return (
    <select value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))}>
      {placeholder && <option value="">{placeholder}</option>}
      {mains.map((m) => {
        const subs = cats.filter((c) => c.parentId === m.id);
        return subs.length === 0 ? (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ) : (
          <optgroup key={m.id} label={m.name}>
            <option value={m.id}>{m.name} (generelt)</option>
            {subs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}

const PAGE = 100;

export default function TxList({ txs, cats, showTransfers = false }: { txs: Tx[]; cats: Category[]; showTransfers?: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remember, setRemember] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...txs]
      .filter((t) => (showTransfers || !t.transfer) && (!q || t.text.toLowerCase().includes(q) || t.accountName.toLowerCase().includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [txs, query, showTransfers]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const move = async (ids: string[], categoryId: number) => {
    if (!categoryId) return;
    await moveTxs(ids, categoryId, remember);
    setSelected(new Set());
  };

  return (
    <div className="txlist">
      <div className="toolbar">
        <input type="search" placeholder="Søg i posteringer…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Husk valg for samme forhandler
        </label>
        {selected.size > 0 && (
          <span className="bulk">
            {selected.size} valgt – flyt til: <CategorySelect cats={cats} value={null} placeholder="Vælg kategori…" onChange={(id) => move([...selected], id)} />
          </span>
        )}
      </div>
      {rows.length === 0 && <p className="muted">Ingen posteringer.</p>}
      <ul>
        {rows.slice(0, limit).map((t) => (
          <li key={t.id} className={t.transfer ? 'transfer' : ''}>
            <input type="checkbox" aria-label="Vælg" checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
            <div className="tx-main">
              <div className="tx-text">{t.text}</div>
              <div className="muted small">
                {dateDa(t.date)}
                {t.accountName || t.account ? ` · ${t.accountName || t.account}` : ''}
                {t.transfer ? ' · intern overførsel' : ''}
                {t.manual ? ' · manuelt flyttet' : ''}
              </div>
            </div>
            <div className={`amount ${t.amount < 0 ? 'neg' : 'pos'}`}>{dkk2(t.amount)}</div>
            <CategorySelect cats={cats} value={t.categoryId} onChange={(id) => move([t.id], id)} />
          </li>
        ))}
      </ul>
      {rows.length > limit && <button onClick={() => setLimit(limit + PAGE)}>Vis flere ({rows.length - limit})</button>}
    </div>
  );
}
