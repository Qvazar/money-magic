import { askJson } from './ai';
import { db, getSettings, type Budget, type Category, type Tx } from './db';
import { findByPath, pathOf } from './defaults';
import { addCategory, deleteCategory, exportAll, importAll, moveTxs, renameCategory } from './service';

export interface TxFilter {
  merchant?: string;
  category?: string;
  account?: string;
  from?: string;
  to?: string;
  minAmount?: number;
  maxAmount?: number;
}

export type Op =
  | { type: 'moveTransactions'; filter: TxFilter; category: string; remember: boolean }
  | { type: 'setTransfer'; filter: TxFilter; value: boolean }
  | { type: 'deleteTransactions'; filter: TxFilter }
  | { type: 'addCategory'; name: string; parent: string | null }
  | { type: 'renameCategory'; category: string; name: string }
  | { type: 'moveCategory'; category: string; parent: string | null }
  | { type: 'deleteCategory'; category: string }
  | { type: 'setBudget'; category: string; amount: number };

export const MAX_ROWS = 5000;

const num = (v: unknown) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function cleanFilter(f: any): TxFilter {
  return {
    merchant: str(f?.merchant),
    category: str(f?.category),
    account: str(f?.account),
    from: str(f?.from),
    to: str(f?.to),
    minAmount: num(f?.minAmount),
    maxAmount: num(f?.maxAmount),
  };
}

export function matchTxs(f: TxFilter, txs: Tx[], cats: Category[]): Tx[] {
  const m = f.merchant?.toLowerCase();
  const a = f.account?.toLowerCase();
  const cat = f.category ? findByPath(f.category, cats) : undefined;
  const catIds = cat ? new Set([cat.id, ...cats.filter((c) => c.parentId === cat.id).map((c) => c.id)]) : undefined;
  return txs.filter(
    (t) =>
      (!m || t.merchant.toLowerCase().includes(m) || t.text.toLowerCase().includes(m)) &&
      (!a || t.accountName.toLowerCase().includes(a) || t.account.includes(a)) &&
      (!f.from || t.date >= f.from) &&
      (!f.to || t.date <= f.to) &&
      (f.minAmount === undefined || t.amount >= f.minAmount) &&
      (f.maxAmount === undefined || t.amount <= f.maxAmount) &&
      (!catIds || (t.categoryId != null && catIds.has(t.categoryId))),
  );
}

/** Validerer AI-svaret. Kategorier der oprettes af tidligere operationer accepteres i senere. */
export function validateOps(raw: any, cats: Category[]): { ops: Op[]; warnings: string[] } {
  const ops: Op[] = [];
  const warnings: string[] = [];
  const norm = (p: string) => p.split('>').map((x) => x.trim().toLowerCase()).join(' > ');
  const known = new Set(cats.map((c) => norm(pathOf(c, cats))));
  const exists = (p: unknown) => typeof p === 'string' && (known.has(norm(p)) || (!p.includes('>') && !!findByPath(p, cats)));
  const list: any[] = Array.isArray(raw?.operationer) ? raw.operationer : Array.isArray(raw) ? raw : [];

  for (const o of list) {
    const skip = (why: string) => warnings.push(`Ignorerede "${o?.type}": ${why}`);
    switch (o?.type) {
      case 'moveTransactions':
        if (!exists(o.category)) skip(`ukendt kategori "${o.category}"`);
        else ops.push({ type: o.type, filter: cleanFilter(o.filter), category: o.category.trim(), remember: o.remember !== false });
        break;
      case 'setTransfer':
        ops.push({ type: o.type, filter: cleanFilter(o.filter), value: o.value !== false });
        break;
      case 'deleteTransactions': {
        const f = cleanFilter(o.filter);
        if (Object.values(f).every((v) => v === undefined)) skip('mangler filter');
        else ops.push({ type: o.type, filter: f });
        break;
      }
      case 'addCategory': {
        const name = str(o.name);
        const parent = str(o.parent) ?? null;
        if (!name) skip('mangler navn');
        else if (parent && !exists(parent)) skip(`ukendt overkategori "${parent}"`);
        else {
          ops.push({ type: o.type, name, parent });
          known.add(norm(parent ? `${parent} > ${name}` : name));
        }
        break;
      }
      case 'renameCategory':
        if (!exists(o.category) || !str(o.name)) skip('ukendt kategori eller navn');
        else ops.push({ type: o.type, category: o.category.trim(), name: o.name.trim() });
        break;
      case 'moveCategory': {
        const parent = str(o.parent) ?? null;
        if (!exists(o.category) || (parent && !exists(parent))) skip('ukendt kategori');
        else ops.push({ type: o.type, category: o.category.trim(), parent });
        break;
      }
      case 'deleteCategory':
        if (!exists(o.category)) skip(`ukendt kategori "${o.category}"`);
        else ops.push({ type: o.type, category: o.category.trim() });
        break;
      case 'setBudget': {
        const amount = num(o.amount);
        if (!exists(o.category) || amount === undefined) skip('ukendt kategori eller beløb');
        else ops.push({ type: o.type, category: o.category.trim(), amount: Math.max(0, Math.round(amount)) });
        break;
      }
      default:
        skip('ukendt operation');
    }
  }
  return { ops, warnings };
}

export function describeOp(op: Op, cats: Category[], txs: Tx[]): string {
  const n = (f: TxFilter) => matchTxs(f, txs, cats).length;
  switch (op.type) {
    case 'moveTransactions':
      return `Flyt ${n(op.filter)} posteringer til ${op.category}${op.remember ? ' (og husk forhandleren)' : ''}`;
    case 'setTransfer':
      return `Markér ${n(op.filter)} posteringer som ${op.value ? 'intern overførsel' : 'almindelige posteringer'}`;
    case 'deleteTransactions':
      return `Slet ${n(op.filter)} posteringer`;
    case 'addCategory':
      return `Opret kategori ${op.parent ? `${op.parent} > ` : ''}${op.name}`;
    case 'renameCategory':
      return `Omdøb ${op.category} til ${op.name}`;
    case 'moveCategory':
      return `Flyt kategori ${op.category} ${op.parent ? `under ${op.parent}` : 'til hovedkategori'}`;
    case 'deleteCategory':
      return `Slet kategori ${op.category} (posteringer genfordeles)`;
    case 'setBudget':
      return `Sæt månedsbudget for ${op.category} til ${op.amount} kr.`;
  }
}

/** Antal rækker en operation berører – bruges som sikkerhedsgrænse. */
export function affectedRows(op: Op, cats: Category[], txs: Tx[]): number {
  return 'filter' in op ? matchTxs(op.filter, txs, cats).length : 0;
}

const SYSTEM =
  'Du er en assistent i en dansk privatøkonomi-app. Brugeren beskriver ændringer af sine data på naturligt sprog. ' +
  'Oversæt dem til en liste af operationer. Svar KUN med JSON: {"operationer":[...], "forklaring":"<kort dansk forklaring>"}. ' +
  'Tilladte operationer (kategorier angives ALTID som sti præcis som i kategorilisten, fx "Hus > Husleje"):\n' +
  '{"type":"moveTransactions","filter":F,"category":"<sti>","remember":true|false}\n' +
  '{"type":"setTransfer","filter":F,"value":true|false}\n' +
  '{"type":"deleteTransactions","filter":F}\n' +
  '{"type":"addCategory","name":"<navn>","parent":"<hovedkategori-sti>"|null}\n' +
  '{"type":"renameCategory","category":"<sti>","name":"<nyt navn>"}\n' +
  '{"type":"moveCategory","category":"<sti>","parent":"<hovedkategori-sti>"|null}\n' +
  '{"type":"deleteCategory","category":"<sti>"}\n' +
  '{"type":"setBudget","category":"<hovedkategori>","amount":<heltal DKK pr. måned>}\n' +
  'F er et filter med valgfrie felter: merchant (tekst der indgår i forhandler/tekst), category (sti), account (kontonavn), ' +
  'from/to (yyyy-mm-dd), minAmount/maxAmount (udgifter er negative tal). Brug filtre så snævert som muligt. ' +
  'Hvis ønsket ikke kan udtrykkes med operationerne, returnér en tom liste og forklar hvorfor.';

export interface Plan {
  ops: Op[];
  warnings: string[];
  explanation: string;
}

export async function planChanges(instruction: string, cats: Category[], txs: Tx[], budgets: Budget[]): Promise<Plan> {
  const merchants = new Map<string, number>();
  for (const t of txs) if (t.merchant) merchants.set(t.merchant, (merchants.get(t.merchant) ?? 0) + 1);
  const top = [...merchants].sort((a, b) => b[1] - a[1]).slice(0, 150);
  const dates = txs.map((t) => t.date).sort();
  const user =
    `Kategorier:\n${cats.map((c) => pathOf(c, cats)).join('\n')}\n\n` +
    `Konti: ${[...new Set(txs.map((t) => t.accountName))].join(', ') || '–'}\n` +
    `Datoer: ${dates[0] ?? '–'} til ${dates[dates.length - 1] ?? '–'}\n` +
    `Eksisterende budget: ${budgets.map((b) => `${cats.find((c) => c.id === b.categoryId)?.name}=${b.amount}`).join(', ') || 'intet'}\n` +
    `Hyppigste forhandlere (antal): ${top.map(([m, c]) => `${m} (${c})`).join('; ')}\n\n` +
    `Ønske: ${instruction}`;
  const json = await askJson(await getSettings(), SYSTEM, user);
  const { ops, warnings } = validateOps(json, cats);
  return { ops, warnings, explanation: typeof json?.forklaring === 'string' ? json.forklaring : '' };
}

const SEARCH_SYSTEM =
  'Du er en søgeassistent i en dansk privatøkonomi-app. Oversæt brugerens søgning til ét filter. ' +
  'Svar KUN med JSON: {"filter":F,"forklaring":"<kort dansk forklaring>"}. ' +
  'F har valgfrie felter: merchant (tekst der indgår i forhandler/tekst), category (sti som "Hus > Husleje"), account (kontonavn), ' +
  'from/to (yyyy-mm-dd), minAmount/maxAmount (udgifter er negative tal). Udelad felter der ikke er nævnt.';

export interface SearchResult {
  filter: TxFilter;
  explanation: string;
  hits: Tx[];
}

export async function searchTxs(query: string, cats: Category[], txs: Tx[]): Promise<SearchResult> {
  const dates = txs.map((t) => t.date).sort();
  const user =
    `Kategorier:\n${cats.map((c) => pathOf(c, cats)).join('\n')}\n\n` +
    `Konti: ${[...new Set(txs.map((t) => t.accountName))].join(', ') || '–'}\n` +
    `Datoer: ${dates[0] ?? '–'} til ${dates[dates.length - 1] ?? '–'}\n` +
    `Dags dato: ${new Date().toISOString().slice(0, 10)}\n\nSøgning: ${query}`;
  const json = await askJson(await getSettings(), SEARCH_SYSTEM, user);
  const filter = cleanFilter(json?.filter ?? json);
  if (filter.category && !findByPath(filter.category, cats)) filter.category = undefined;
  const hits = matchTxs(filter, txs, cats).sort((a, b) => b.date.localeCompare(a.date));
  return { filter, explanation: typeof json?.forklaring === 'string' ? json.forklaring : '', hits };
}

export async function applyOps(ops: Op[]): Promise<void> {
  await db.kv.put({ key: 'undoSnapshot', value: await exportAll() });
  for (const op of ops) {
    const cats = await db.categories.toArray();
    const txs = await db.txs.toArray();
    const cat = (p: string) => {
      const c = findByPath(p, cats);
      if (!c) throw new Error(`Kategorien "${p}" findes ikke.`);
      return c;
    };
    switch (op.type) {
      case 'moveTransactions': {
        const ids = matchTxs(op.filter, txs, cats).map((t) => t.id);
        if (ids.length > MAX_ROWS) throw new Error('For mange posteringer berørt.');
        await moveTxs(ids, cat(op.category).id!, op.remember && !!op.filter.merchant);
        break;
      }
      case 'setTransfer': {
        const hit = matchTxs(op.filter, txs, cats);
        await db.txs.bulkPut(hit.map((t) => ({ ...t, transfer: op.value })));
        break;
      }
      case 'deleteTransactions':
        await db.txs.bulkDelete(matchTxs(op.filter, txs, cats).map((t) => t.id));
        break;
      case 'addCategory':
        await addCategory(op.name, op.parent ? cat(op.parent).id! : null);
        break;
      case 'renameCategory':
        await renameCategory(cat(op.category).id!, op.name);
        break;
      case 'moveCategory': {
        const c = cat(op.category);
        const parent = op.parent ? cat(op.parent) : undefined;
        if (parent && (parent.parentId != null || parent.id === c.id)) throw new Error('Kun to niveauer af kategorier understøttes.');
        if (parent && cats.some((x) => x.parentId === c.id)) throw new Error('Kategorier med underkategorier kan ikke flyttes ned.');
        await db.categories.update(c.id!, { parentId: parent?.id ?? null, ...(parent ? { color: parent.color } : {}) });
        break;
      }
      case 'deleteCategory':
        await deleteCategory(cat(op.category).id!);
        break;
      case 'setBudget': {
        const c = cat(op.category);
        const old = await db.budgets.get(c.id!);
        await db.budgets.put({ categoryId: c.id!, amount: op.amount, note: old?.note });
        break;
      }
    }
  }
}

export async function hasUndo(): Promise<boolean> {
  return !!(await db.kv.get('undoSnapshot'));
}

export async function undoLast(): Promise<void> {
  const row = await db.kv.get('undoSnapshot');
  if (!row) throw new Error('Intet at fortryde.');
  await importAll(row.value as string);
  await db.kv.delete('undoSnapshot');
}
