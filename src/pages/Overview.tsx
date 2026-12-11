import { useMemo, useState, type ReactNode } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { Category, Tx } from '../db';
import { buildTree, inRange, type Node } from '../aggregate';
import { dkk } from '../format';
import TxList from '../components/TxList';

interface Props {
  cats: Category[];
  txs: Tx[];
  range: { from: string; to: string };
  period: ReactNode;
  goImport: () => void;
}

interface Row {
  key: string;
  node: Node;
  label: string;
  value: number;
  drill?: number;
}

function shade(hex: string, i: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = Math.min(0.6, i * 0.12);
  const mix = (c: number) => Math.round(c + (255 - c) * f);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export default function Overview({ cats, txs, range, period, goImport }: Props) {
  const [path, setPath] = useState<number[]>([]); // [hovedId, underId]
  const periodTxs = useMemo(() => inRange(txs, range), [txs, range.from, range.to]);
  const tree = useMemo(() => buildTree(cats, periodTxs), [cats, periodTxs]);

  if (txs.length === 0) {
    return (
      <section>
        <h1>Overblik</h1>
        <div className="card empty">
          <p>Du har ikke importeret nogen kontoudtog endnu.</p>
          <button className="primary" onClick={goImport}>
            Importér CSV-filer
          </button>
        </div>
      </section>
    );
  }

  const main = path[0] != null ? tree.find((n) => n.cat.id === path[0]) : undefined;
  const sub = main && path[1] != null ? main.children.find((n) => n.cat.id === path[1]) : undefined;
  const current: Node | undefined = sub ?? main;

  let rows: Row[] = [];
  if (!main) rows = tree.map((n) => ({ key: String(n.cat.id), node: n, label: n.cat.name, value: n.total, drill: n.cat.id }));
  else if (!sub) {
    rows = main.children.map((n) => ({ key: String(n.cat.id), node: n, label: n.cat.name, value: n.total, drill: n.cat.id }));
    if (main.own !== 0) rows.push({ key: 'own', node: main, label: `${main.cat.name} (øvrigt)`, value: main.own });
    rows.sort((a, b) => b.value - a.value);
  }

  const total = current ? current.total : tree.reduce((s, n) => s + n.total, 0);
  const fill = (r: Row, i: number) => (main ? shade(main.cat.color, i) : r.node.cat.color);
  const drillTo = (id: number) => setPath(main ? [main.cat.id!, id] : [id]);

  // Posteringer vises på bundniveau: valgt underkategori, eller hovedkategori uden underkategorier
  const txCat = sub ?? (main && main.children.length === 0 ? main : undefined);
  const ownOnly = main && !sub && main.children.length > 0 && main.own !== 0;
  const showTxs = !!txCat || ownOnly;
  const listTxs = showTxs ? periodTxs.filter((t) => t.categoryId === (txCat ?? main)!.cat.id) : [];
  const positive = rows.filter((r) => r.value > 0);

  return (
    <section>
      <div className="head">
        <h1>Overblik</h1>
        {period}
      </div>
      <div className="crumbs">
        <button className="link" onClick={() => setPath([])}>
          Alle kategorier
        </button>
        {main && (
          <>
            {' › '}
            <button className="link" onClick={() => setPath([main.cat.id!])}>
              {main.cat.name}
            </button>
          </>
        )}
        {sub && <> › {sub.cat.name}</>}
      </div>
      <div className="card total">
        <div className="muted">Udgifter{current ? ` – ${current.cat.name}` : ''}</div>
        <div className="big">{dkk(total)}</div>
        <div className="muted small">{range.from > '0001' ? `${range.from} til ${range.to}` : 'Alle datoer'}</div>
      </div>

      {positive.length > 0 && (
        <div className="grid">
          <div className="card chart">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={positive}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={60}
                  outerRadius={110}
                  onClick={(d: any) => d?.payload?.drill && drillTo(d.payload.drill)}
                >
                  {positive.map((r, i) => (
                    <Cell key={r.key} fill={fill(r, i)} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => dkk(Number(v))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="card">
            <ul className="bars">
              {rows.map((r, i) => (
                <li key={r.key}>
                  <button className="barrow" disabled={!r.drill} onClick={() => r.drill && drillTo(r.drill)}>
                    <span className="dot" style={{ background: fill(r, i) }} />
                    <span className="name">{r.label}</span>
                    <span className="val">{dkk(r.value)}</span>
                    <span className="pct muted">{total > 0 ? Math.round((r.value / total) * 100) : 0}%</span>
                  </button>
                  <div className="bar">
                    <div style={{ width: `${Math.max(0, total > 0 ? (r.value / total) * 100 : 0)}%`, background: fill(r, i) }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {positive.length === 0 && !showTxs && <p className="muted">Ingen udgifter i perioden.</p>}
      {showTxs && (
        <div className="card">
          <h2>Posteringer</h2>
          <TxList txs={listTxs} cats={cats} />
        </div>
      )}
    </section>
  );
}
