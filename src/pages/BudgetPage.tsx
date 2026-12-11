import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Category, type Tx } from '../db';
import { aiBudget, averagePerMain, historyMonths, saveBudget } from '../budget';
import { buildTree, inRange, periodRange } from '../aggregate';
import { dkk } from '../format';

export default function BudgetPage({ cats, txs }: { cats: Category[]; txs: Tx[] }) {
  const budgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const now = new Date();
  const mains = cats.filter((c) => c.parentId == null);
  const months = useMemo(() => historyMonths(txs, new Date()), [txs]);
  const avg = useMemo(() => averagePerMain(cats, txs, months), [cats, txs, months]);
  const actual = useMemo(() => {
    const tree = buildTree(cats, inRange(txs, periodRange('thisMonth', new Date())));
    return new Map(tree.map((n) => [n.cat.id!, n.total]));
  }, [cats, txs]);
  const byCat = new Map(budgets.map((b) => [b.categoryId, b]));
  const totalBudget = budgets.reduce((s, b) => s + b.amount, 0);

  const generate = async () => {
    setBusy(true);
    setError('');
    try {
      await saveBudget(await aiBudget(cats, txs, now));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const useAverage = () => saveBudget(mains.map((c) => ({ categoryId: c.id!, amount: avg.get(c.id!) ?? 0, note: `Gennemsnit af ${months.length} måneder` })));

  const setAmount = (id: number, amount: number) => db.budgets.put({ categoryId: id, amount: Math.max(0, amount), note: byCat.get(id)?.note });

  return (
    <section>
      <h1>Månedligt budget</h1>
      <div className="card">
        <p className="muted">Lad AI foreslå et månedsbudget ud fra dine udgifter de seneste {months.length} afsluttede måneder.</p>
        <div className="row">
          <button className="primary" onClick={generate} disabled={busy || txs.length === 0}>
            {busy ? 'AI arbejder…' : 'Lav budget med AI'}
          </button>
          <button onClick={useAverage} disabled={months.length === 0}>
            Brug gennemsnit
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
      <div className="card">
        <table className="budget">
          <thead>
            <tr>
              <th>Kategori</th>
              <th>Gns./md.</th>
              <th>Budget</th>
              <th>Denne måned</th>
            </tr>
          </thead>
          <tbody>
            {mains.map((c) => {
              const b = byCat.get(c.id!);
              const a = actual.get(c.id!) ?? 0;
              const over = b && a > b.amount;
              return (
                <tr key={c.id}>
                  <td>
                    <span className="dot" style={{ background: c.color }} /> {c.name}
                    {b?.note && <div className="muted small">{b.note}</div>}
                  </td>
                  <td>{dkk(avg.get(c.id!) ?? 0)}</td>
                  <td>
                    <input type="number" min={0} step={50} value={b?.amount ?? ''} placeholder="–" onChange={(e) => setAmount(c.id!, Number(e.target.value))} />
                  </td>
                  <td>
                    {dkk(a)}
                    {b && b.amount > 0 && (
                      <div className="bar">
                        <div style={{ width: `${Math.min(100, (a / b.amount) * 100)}%`, background: over ? '#dc2626' : '#16a34a' }} />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>Samlet</td>
              <td>{dkk([...avg.values()].reduce((s, v) => s + v, 0))}</td>
              <td>{dkk(totalBudget)}</td>
              <td>{dkk([...actual.values()].reduce((s, v) => s + v, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
