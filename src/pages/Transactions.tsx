import { useMemo, useState, type ReactNode } from 'react';
import type { Category, Tx } from '../db';
import { inRange } from '../aggregate';
import TxList from '../components/TxList';

export default function Transactions({ cats, txs, range, period }: { cats: Category[]; txs: Tx[]; range: { from: string; to: string }; period: ReactNode }) {
  const [transfers, setTransfers] = useState(false);
  const list = useMemo(() => inRange(txs, range), [txs, range.from, range.to]);
  return (
    <section>
      <div className="head">
        <h1>Posteringer</h1>
        {period}
      </div>
      <label className="check">
        <input type="checkbox" checked={transfers} onChange={(e) => setTransfers(e.target.checked)} /> Vis interne overførsler
      </label>
      <div className="card">
        <TxList txs={list} cats={cats} showTransfers={transfers} />
      </div>
    </section>
  );
}
