import { useState } from 'react';
import type { Category, Tx } from '../db';
import { getSettings } from '../db';
import { hasKey } from '../ai';
import { addCategory, deleteCategory, recategorize, renameCategory } from '../service';

export default function Categories({ cats, txs }: { cats: Category[]; txs: Tx[] }) {
  const [name, setName] = useState('');
  const [parent, setParent] = useState<number | ''>('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const mains = cats.filter((c) => c.parentId == null);
  const count = (id: number) => txs.filter((t) => t.categoryId === id).length;

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    setBusy('Arbejder…');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const add = () =>
    run(async () => {
      if (!name.trim()) return;
      await addCategory(name, parent === '' ? null : parent);
      setName('');
      const ai = hasKey(await getSettings());
      if (ai && txs.length > 0 && confirm('Vil du lade AI genfordele posteringerne med den nye kategori? (Manuelt flyttede posteringer bevares)')) {
        await recategorize({ scope: 'all', ai: true, onProgress: setBusy });
      }
    });

  const remove = (c: Category) => {
    if (!confirm(`Slet "${c.name}"${c.parentId == null ? ' og dens underkategorier' : ''}? Posteringerne fordeles på de øvrige kategorier.`)) return;
    return run(() => deleteCategory(c.id!, setBusy));
  };

  const rename = (c: Category) => {
    const n = prompt('Nyt navn', c.name);
    if (n && n.trim()) return run(() => renameCategory(c.id!, n));
  };

  const redistribute = () => run(() => recategorize({ scope: 'all', ai: true, onProgress: setBusy }));

  return (
    <section>
      <h1>Kategorier</h1>
      <div className="card">
        <div className="row">
          <input placeholder="Navn på ny kategori" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <select value={parent} onChange={(e) => setParent(e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">Hovedkategori</option>
            {mains.map((m) => (
              <option key={m.id} value={m.id}>
                Under: {m.name}
              </option>
            ))}
          </select>
          <button className="primary" onClick={add} disabled={!!busy}>
            Tilføj
          </button>
        </div>
        <p className="muted small">Når du sletter en kategori, fordeles dens posteringer automatisk på de øvrige kategorier (med AI, hvis en nøgle er indtastet).</p>
        <button onClick={redistribute} disabled={!!busy}>
          Genfordel alle posteringer med AI
        </button>
        {busy && <p className="muted">{busy}</p>}
        {error && <p className="error">{error}</p>}
      </div>
      <div className="card">
        <ul className="cats">
          {mains.map((m) => (
            <li key={m.id}>
              <div className="catrow main">
                <span className="dot" style={{ background: m.color }} />
                <strong>{m.name}</strong>
                <span className="muted small">{count(m.id!)} direkte</span>
                <span className="spacer" />
                <button onClick={() => rename(m)}>Omdøb</button>
                <button className="danger" onClick={() => remove(m)}>
                  Slet
                </button>
              </div>
              <ul>
                {cats
                  .filter((c) => c.parentId === m.id)
                  .map((s) => (
                    <li key={s.id} className="catrow">
                      <span>{s.name}</span>
                      <span className="muted small">{count(s.id!)} posteringer</span>
                      <span className="spacer" />
                      <button onClick={() => rename(s)}>Omdøb</button>
                      <button className="danger" onClick={() => remove(s)}>
                        Slet
                      </button>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
