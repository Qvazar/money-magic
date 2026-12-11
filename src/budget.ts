import { askJson } from './ai';
import { db, getSettings, type Category, type Tx } from './db';
import { monthKey, monthlyByMain } from './aggregate';

export interface BudgetSuggestion {
  categoryId: number;
  amount: number;
  note: string;
}

/** Fuldt afsluttede måneder (uden indeværende) til historik. */
export function historyMonths(txs: Tx[], now: Date, max = 12): string[] {
  const current = monthKey(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
  return [...new Set(txs.map((t) => monthKey(t.date)))].filter((m) => m < current).sort().slice(-max);
}

export function averagePerMain(cats: Category[], txs: Tx[], months: string[]): Map<number, number> {
  const monthly = monthlyByMain(cats, txs);
  const out = new Map<number, number>();
  for (const c of cats.filter((c) => c.parentId == null)) {
    const sum = months.reduce((s, m) => s + (monthly.get(m)?.get(c.id!) ?? 0), 0);
    out.set(c.id!, months.length ? Math.max(0, Math.round(sum / months.length)) : 0);
  }
  return out;
}

export async function saveBudget(list: BudgetSuggestion[]) {
  await db.budgets.clear();
  await db.budgets.bulkPut(list);
}

export async function aiBudget(cats: Category[], txs: Tx[], now: Date): Promise<BudgetSuggestion[]> {
  const months = historyMonths(txs, now);
  if (months.length === 0) throw new Error('Der er ikke nok data til at lave et budget (mindst én afsluttet måned).');
  const monthly = monthlyByMain(cats, txs);
  const mains = cats.filter((c) => c.parentId == null);
  const lines = mains.map((c) => {
    const vals = months.map((m) => Math.round(monthly.get(m)?.get(c.id!) ?? 0));
    const subs = cats.filter((s) => s.parentId === c.id).map((s) => s.name).join(', ');
    return `${c.name}${subs ? ` (underkategorier: ${subs})` : ''}: ${vals.join('; ')}`;
  });
  const system =
    'Du er en dansk privatøkonomisk rådgiver (i stil med Luksusfælden). Lav et realistisk, men stramt månedligt udgiftsbudget i DKK ud fra historiske udgifter. ' +
    'Svar KUN med JSON: {"budget":[{"kategori":"<hovedkategori>","beloeb":<heltal>,"begrundelse":"<kort forklaring på dansk>"}]}. ' +
    'Medtag alle hovedkategorier.';
  const user = `Måneder (ældst først): ${months.join(', ')}\nUdgifter pr. måned pr. hovedkategori (DKK):\n${lines.join('\n')}`;
  const json = await askJson(await getSettings(), system, user);
  const out: BudgetSuggestion[] = [];
  for (const b of json.budget ?? []) {
    const cat = mains.find((c) => c.name.toLowerCase() === String(b.kategori).trim().toLowerCase());
    const amount = Number(b.beloeb);
    if (cat && Number.isFinite(amount)) out.push({ categoryId: cat.id!, amount: Math.max(0, Math.round(amount)), note: String(b.begrundelse ?? '') });
  }
  if (out.length === 0) throw new Error('AI returnerede intet brugbart budget.');
  return out;
}
