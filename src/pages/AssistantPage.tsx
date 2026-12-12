import { useEffect, useState } from 'react';
import { dkk } from '../format';
import { db, type Category, type Tx } from '../db';
import { applyOps, describeOp, hasUndo, planChanges, undoLast, MAX_ROWS, affectedRows, searchTxs, type Plan, type SearchResult } from '../assistant';

const EXAMPLES = [
  'Flyt alle køb hos Netto og Rema til Dagligvarer',
  'Omdøb kategorien Diverse til Andet',
  'Markér alle overførsler mellem mine egne konti som interne overførsler',
  'Vis alle posteringer over 500 kr. i marts',
  'Sæt budgettet for Transport til 2500 kr. om måneden',
];

export default function AssistantPage({ cats, txs }: { cats: Category[]; txs: Tx[] }) {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [found, setFound] = useState<SearchResult | null>(null);
  const [undo, setUndo] = useState(false);

  useEffect(() => {
    hasUndo().then(setUndo);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const propose = () =>
    run(async () => {
      setPlan(null);
      const p = await planChanges(text, cats, txs, await db.budgets.toArray());
      setPlan(p);
      setPicked(p.ops.map(() => true));
    });

  const search = () =>
    run(async () => {
      setPlan(null);
      setFound(await searchTxs(text, cats, txs));
    });

  const apply = () =>
    run(async () => {
      if (!plan) return;
      const ops = plan.ops.filter((_, i) => picked[i]);
      await applyOps(ops);
      setDone(`${ops.length} ændring(er) udført.`);
      setPlan(null);
      setText('');
      setUndo(true);
    });

  const revert = () =>
    run(async () => {
      await undoLast();
      setDone('Seneste ændringer er fortrudt.');
      setUndo(false);
    });

  const tooMany = plan?.ops.some((o) => affectedRows(o, cats, txs) > MAX_ROWS);

  return (
    <section>
      <h1>AI-assistent</h1>
      <div className="card">
        <p className="muted">Søg i dine posteringer eller beskriv hvilke ændringer du vil lave i dine data. Du ser og godkender ændringerne, før de udføres.</p>
        <textarea rows={3} style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLES[0]} />
        <div className="row">
          {EXAMPLES.map((x) => (
            <button key={x} onClick={() => setText(x)}>
              {x}
            </button>
          ))}
        </div>
        <div className="row">
          <button className="primary" onClick={propose} disabled={busy || !text.trim()}>
            {busy ? 'AI arbejder…' : 'Foreslå ændringer'}
          </button>
          <button onClick={search} disabled={busy || !text.trim()}>
            Søg i posteringer
          </button>
          {undo && (
            <button onClick={revert} disabled={busy}>
              Fortryd seneste ændringer
            </button>
          )}
        </div>
        {error && <p className="error">{error}</p>}
        {done && <p>{done}</p>}
      </div>
      {found && (
        <div className="card">
          <h2>Søgeresultat</h2>
          {found.explanation && <p className="muted">{found.explanation}</p>}
          <p>
            {found.hits.length} posteringer, i alt {dkk(found.hits.reduce((s, t) => s + t.amount, 0))}
          </p>
          <table>
            <tbody>
              {found.hits.slice(0, 200).map((t) => (
                <tr key={t.id}>
                  <td>{t.date}</td>
                  <td>{t.text}</td>
                  <td>{cats.find((c) => c.id === t.categoryId)?.name ?? ''}</td>
                  <td>{dkk(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {found.hits.length > 200 && <p className="muted">Viser de første 200.</p>}
        </div>
      )}
      {plan && (
        <div className="card">
          <h2>Foreslåede ændringer</h2>
          {plan.explanation && <p className="muted">{plan.explanation}</p>}
          {plan.ops.length === 0 && <p>AI foreslog ingen ændringer.</p>}
          {plan.ops.map((o, i) => (
            <label key={i} className="row">
              <input type="checkbox" checked={picked[i] ?? false} onChange={(e) => setPicked(picked.map((v, j) => (j === i ? e.target.checked : v)))} />
              {describeOp(o, cats, txs)}
            </label>
          ))}
          {plan.warnings.map((w, i) => (
            <p key={i} className="error">
              {w}
            </p>
          ))}
          {tooMany && <p className="error">En ændring berører for mange posteringer og kan ikke udføres.</p>}
          {plan.ops.length > 0 && (
            <button className="primary" onClick={apply} disabled={busy || tooMany || !picked.some(Boolean)}>
              Udfør valgte ændringer
            </button>
          )}
        </div>
      )}
    </section>
  );
}
