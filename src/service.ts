import { db, getSettings, type Category, type Tx } from './db';
import { askJson, hasKey } from './ai';
import { BANK_MAP, DEFAULT_CATEGORIES, PALETTE, fallbackCategory, findByPath, pathOf } from './defaults';
import { parseCsv } from './csv';

export async function seedIfEmpty() {
  if ((await db.categories.count()) > 0) return;
  for (const d of DEFAULT_CATEGORIES) {
    const id = await db.categories.add({ name: d.name, parentId: null, color: d.color });
    for (const s of d.subs) await db.categories.add({ name: s, parentId: id, color: d.color });
  }
}

export interface ImportSummary {
  added: number;
  duplicates: number;
  skipped: number;
}

export async function importCsvFiles(files: File[]): Promise<ImportSummary> {
  const sum: ImportSummary = { added: 0, duplicates: 0, skipped: 0 };
  for (const f of files) {
    const { txs, skipped } = parseCsv(await f.text());
    sum.skipped += skipped;
    const existing = new Set((await db.txs.bulkGet(txs.map((t) => t.id))).filter(Boolean).map((t) => t!.id));
    const fresh = txs.filter((t) => !existing.has(t.id));
    sum.duplicates += txs.length - fresh.length;
    sum.added += fresh.length;
    await db.txs.bulkAdd(fresh);
  }
  if (sum.added > 0) await recategorize({ scope: 'unassigned', ai: false });
  return sum;
}

interface RecatOptions {
  scope: 'all' | 'unassigned';
  ai: boolean;
  onProgress?: (msg: string) => void;
}

function ruleCategory(tx: Tx, cats: Category[]): Category | undefined {
  const path = BANK_MAP[tx.bankSub] ?? BANK_MAP[tx.bankMain];
  return path ? findByPath(path, cats) : undefined;
}

const AI_SYSTEM =
  'Du er en dansk privatøkonomisk assistent der kategoriserer kontoudtogsposter. ' +
  'Svar KUN med JSON på formen {"kategorier": {"<forhandler>": "<kategori-sti>"}}. ' +
  'Brug præcis én af de angivne kategori-stier for hver forhandler.';

async function aiCategorize(merchants: { name: string; hint: string }[], cats: Category[], onProgress?: (m: string) => void) {
  const settings = await getSettings();
  const paths = cats.map((c) => pathOf(c, cats));
  const result = new Map<string, Category>();
  const CHUNK = 60;
  for (let i = 0; i < merchants.length; i += CHUNK) {
    const chunk = merchants.slice(i, i + CHUNK);
    onProgress?.(`AI kategoriserer ${Math.min(i + CHUNK, merchants.length)} / ${merchants.length} forhandlere…`);
    const user =
      `Tilgængelige kategorier:\n${paths.join('\n')}\n\n` +
      `Forhandlere (med bankens egen kategori som hint):\n` +
      chunk.map((m) => `- ${m.name}${m.hint ? ` (hint: ${m.hint})` : ''}`).join('\n');
    const json = await askJson(settings, AI_SYSTEM, user);
    const map = (json.kategorier ?? json) as Record<string, string>;
    for (const m of chunk) {
      const p = map[m.name];
      const cat = typeof p === 'string' ? findByPath(p, cats) : undefined;
      if (cat) result.set(m.name, cat);
    }
  }
  return result;
}

export async function recategorize(opts: RecatOptions): Promise<number> {
  const cats = await db.categories.toArray();
  const fallback = fallbackCategory(cats);
  const rules = new Map((await db.merchants.toArray()).map((r) => [r.merchant, r]));
  let targets = (await db.txs.toArray()).filter((t) => !t.manual);
  if (opts.scope === 'unassigned') targets = targets.filter((t) => t.categoryId == null);

  const settings = await getSettings();
  let aiResult = new Map<string, Category>();
  if (opts.ai && hasKey(settings)) {
    const wanted = new Map<string, string>();
    for (const t of targets) {
      if (rules.get(t.merchant)?.source === 'user') continue;
      if (!wanted.has(t.merchant)) wanted.set(t.merchant, t.bankSub);
    }
    aiResult = await aiCategorize([...wanted].map(([name, hint]) => ({ name, hint })), cats, opts.onProgress);
    await db.merchants.bulkPut([...aiResult].map(([merchant, c]) => ({ merchant, categoryId: c.id!, source: 'ai' as const })));
    for (const [m, c] of aiResult) rules.set(m, { merchant: m, categoryId: c.id!, source: 'ai' });
  }

  const validIds = new Set(cats.map((c) => c.id));
  const updated = targets.map((t) => {
    const r = rules.get(t.merchant);
    let id: number | undefined = r && validIds.has(r.categoryId) ? r.categoryId : undefined;
    id ??= ruleCategory(t, cats)?.id ?? fallback?.id;
    return { ...t, categoryId: id ?? null };
  });
  await db.txs.bulkPut(updated);
  return updated.length;
}

export async function moveTxs(ids: string[], categoryId: number, remember: boolean) {
  await db.transaction('rw', db.txs, db.merchants, async () => {
    const txs = (await db.txs.bulkGet(ids)).filter(Boolean) as Tx[];
    await db.txs.bulkPut(txs.map((t) => ({ ...t, categoryId, manual: true })));
    if (!remember) return;
    const merchants = [...new Set(txs.map((t) => t.merchant))].filter(Boolean);
    await db.merchants.bulkPut(merchants.map((merchant) => ({ merchant, categoryId, source: 'user' as const })));
    for (const m of merchants) {
      const same = await db.txs.where('merchant').equals(m).toArray();
      await db.txs.bulkPut(same.filter((t) => !t.manual).map((t) => ({ ...t, categoryId })));
    }
  });
}

export async function addCategory(name: string, parentId: number | null): Promise<void> {
  const cats = await db.categories.toArray();
  const parent = parentId != null ? cats.find((c) => c.id === parentId) : undefined;
  const mains = cats.filter((c) => c.parentId == null).length;
  await db.categories.add({ name: name.trim(), parentId, color: parent?.color ?? PALETTE[mains % PALETTE.length] });
}

export async function renameCategory(id: number, name: string) {
  await db.categories.update(id, { name: name.trim() });
}

/** Sletter kategori (og underkategorier) og genfordeler de berørte posteringer. */
export async function deleteCategory(id: number, onProgress?: (m: string) => void): Promise<void> {
  const all = await db.categories.toArray();
  const gone = new Set([id, ...all.filter((c) => c.parentId === id).map((c) => c.id!)]);
  await db.transaction('rw', db.categories, db.txs, db.merchants, db.budgets, async () => {
    const affected = (await db.txs.toArray()).filter((t) => t.categoryId != null && gone.has(t.categoryId));
    await db.txs.bulkPut(affected.map((t) => ({ ...t, categoryId: null, manual: false })));
    for (const m of await db.merchants.toArray()) if (gone.has(m.categoryId)) await db.merchants.delete(m.merchant);
    await db.budgets.bulkDelete([...gone]);
    await db.categories.bulkDelete([...gone]);
  });
  const settings = await getSettings();
  await recategorize({ scope: 'unassigned', ai: hasKey(settings), onProgress });
}

export async function exportAll(): Promise<string> {
  const data = {
    categories: await db.categories.toArray(),
    txs: await db.txs.toArray(),
    merchants: await db.merchants.toArray(),
    budgets: await db.budgets.toArray(),
  };
  return JSON.stringify(data);
}

export async function importAll(json: string) {
  const d = JSON.parse(json);
  await db.transaction('rw', db.categories, db.txs, db.merchants, db.budgets, async () => {
    await Promise.all([db.categories.clear(), db.txs.clear(), db.merchants.clear(), db.budgets.clear()]);
    await db.categories.bulkAdd(d.categories);
    await db.txs.bulkAdd(d.txs);
    await db.merchants.bulkAdd(d.merchants ?? []);
    await db.budgets.bulkAdd(d.budgets ?? []);
  });
}

export async function deleteAllData() {
  await db.transaction('rw', db.categories, db.txs, db.merchants, db.budgets, async () => {
    await Promise.all([db.categories.clear(), db.txs.clear(), db.merchants.clear(), db.budgets.clear()]);
  });
  await seedIfEmpty();
}
