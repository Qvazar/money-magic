import type { Tx } from './db';

export function parseDanishNumber(s: string): number {
  const t = s.trim().replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export function parseDanishDate(s: string): string | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Nøgle der grupperer ens forhandlere (fjerner præfikser og løbenumre). */
export function merchantKey(text: string): string {
  return decodeEntities(text)
    .toLowerCase()
    .replace(/^(mobilepay|mc|mob\.pay\*)\s*/, '')
    .replace(/\b[a-z]*\d{3,}[a-z0-9]*\b/g, ' ')
    .replace(/[^a-zæøåäöü0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isTransferText(text: string, bankMain: string): boolean {
  return /^fra \d{4} \d+/i.test(text.trim()) || bankMain === 'Lån og gæld';
}

function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === ';' && !q) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

export interface ParseResult {
  txs: Tx[];
  skipped: number;
}

export function parseCsv(input: string): ParseResult {
  const text = input.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) return { txs: [], skipped: 0 };
  const header = splitLine(lines[0]).map((h) => h.trim());
  const idx = (name: string) => header.indexOf(name);
  const col = {
    date: idx('Dato'),
    text: idx('Tekst'),
    amount: idx('Beløb'),
    balance: idx('Saldo'),
    account: idx('Kontonummer'),
    accountName: idx('Kontonavn'),
    main: idx('Hovedkategori'),
    sub: idx('Kategori'),
  };
  if (col.date < 0 || col.text < 0 || col.amount < 0) {
    throw new Error('Filen ligner ikke en CSV-eksport (mangler Dato, Tekst eller Beløb).');
  }
  const get = (f: string[], i: number) => (i >= 0 ? (f[i] ?? '').trim() : '');
  const txs: Tx[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const f = splitLine(decodeEntities(line)); // &amp; indeholder ';' og skal afkodes før opdeling
    const date = parseDanishDate(get(f, col.date));
    const amount = parseDanishNumber(get(f, col.amount));
    if (!date || Number.isNaN(amount)) {
      skipped++;
      continue;
    }
    const rawText = decodeEntities(get(f, col.text));
    const balanceRaw = get(f, col.balance);
    const balance = balanceRaw ? parseDanishNumber(balanceRaw) : null;
    const account = get(f, col.account);
    const bankMain = decodeEntities(get(f, col.main));
    const base = [account, date, rawText, amount, balance ?? ''].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    txs.push({
      id: n === 1 ? base : `${base}#${n}`,
      date,
      text: rawText,
      merchant: merchantKey(rawText),
      amount,
      balance: balance !== null && Number.isNaN(balance) ? null : balance,
      account,
      accountName: get(f, col.accountName),
      bankMain,
      bankSub: decodeEntities(get(f, col.sub)),
      categoryId: null,
      manual: false,
      transfer: isTransferText(rawText, bankMain),
    });
  }
  return { txs, skipped };
}
