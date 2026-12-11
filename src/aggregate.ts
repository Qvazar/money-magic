import type { Category, Tx } from './db';

export type PeriodKind = 'ytd' | 'thisMonth' | 'lastMonth' | 'last3' | 'last12' | 'all' | 'custom';

export const PERIOD_LABELS: Record<PeriodKind, string> = {
  ytd: 'Hittil i år',
  thisMonth: 'Denne måned',
  lastMonth: 'Sidste måned',
  last3: 'Seneste 3 måneder',
  last12: 'Seneste 12 måneder',
  all: 'Alt',
  custom: 'Vælg periode',
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function periodRange(kind: PeriodKind, now: Date, custom?: { from: string; to: string }): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (kind) {
    case 'ytd':
      return { from: `${y}-01-01`, to: iso(now) };
    case 'thisMonth':
      return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
    case 'lastMonth':
      return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case 'last3':
      return { from: iso(new Date(y, m - 2, 1)), to: iso(now) };
    case 'last12':
      return { from: iso(new Date(y, m - 11, 1)), to: iso(now) };
    case 'custom':
      return custom && custom.from && custom.to ? custom : { from: '0000-01-01', to: '9999-12-31' };
    default:
      return { from: '0000-01-01', to: '9999-12-31' };
  }
}

export function inRange(txs: Tx[], r: { from: string; to: string }): Tx[] {
  return txs.filter((t) => t.date >= r.from && t.date <= r.to);
}

export interface Node {
  cat: Category;
  total: number; // udgifter (positivt tal), inkl. underkategorier
  own: number; // direkte på kategorien
  count: number;
  children: Node[];
}

/** Bygger kategoritræ med udgifter. Interne overførsler udelades. */
export function buildTree(cats: Category[], txs: Tx[]): Node[] {
  const own = new Map<number, { sum: number; count: number }>();
  for (const t of txs) {
    if (t.transfer || t.categoryId == null) continue;
    const o = own.get(t.categoryId) ?? { sum: 0, count: 0 };
    o.sum += -t.amount;
    o.count++;
    own.set(t.categoryId, o);
  }
  const mk = (c: Category): Node => {
    const o = own.get(c.id!) ?? { sum: 0, count: 0 };
    const children = cats.filter((x) => x.parentId === c.id).map(mk).sort((a, b) => b.total - a.total);
    return {
      cat: c,
      own: o.sum,
      total: o.sum + children.reduce((s, n) => s + n.total, 0),
      count: o.count + children.reduce((s, n) => s + n.count, 0),
      children,
    };
  };
  return cats.filter((c) => c.parentId == null).map(mk).sort((a, b) => b.total - a.total);
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

/** Udgifter pr. måned pr. hovedkategori. */
export function monthlyByMain(cats: Category[], txs: Tx[]): Map<string, Map<number, number>> {
  const mainOf = new Map<number, number>();
  for (const c of cats) mainOf.set(c.id!, c.parentId ?? c.id!);
  const out = new Map<string, Map<number, number>>();
  for (const t of txs) {
    if (t.transfer || t.categoryId == null) continue;
    const main = mainOf.get(t.categoryId);
    if (main == null) continue;
    const mk = monthKey(t.date);
    const m = out.get(mk) ?? new Map<number, number>();
    m.set(main, (m.get(main) ?? 0) - t.amount);
    out.set(mk, m);
  }
  return out;
}
