import { describe, expect, it } from 'vitest';
import { merchantKey, parseCsv, parseDanishDate, parseDanishNumber } from './csv';
import { buildTree, inRange, periodRange } from './aggregate';
import { findByPath } from './defaults';
import { buildAuthUrl, parseAuthHash } from './auth';
import { DEFAULT_SETTINGS } from './db';
import { hasKey } from './ai';
import type { Category, Tx } from './db';

const SAMPLE = `\uFEFFDato;Tekst;Beløb;Saldo;Afstemt;Kontonummer;Kontonavn;Hovedkategori;Kategori;Kommentar
11.12.2026;MobilePay CS MEGASTORE;-1.365,91;-9.762,23;;6737 1266023;MasterCard Private;Fritid;Fritid (Andet);
10.12.2026;MobilePay Netto;-217,55;-8.541,23;;6737 1266023;MasterCard Private;Mad og indkøb;Dagligvarer;
10.12.2026;MobilePay Netto;-217,55;-8.541,23;;6737 1266023;MasterCard Private;Mad og indkøb;Dagligvarer;
30.11.2026;MC KRONE SPA &amp; WEL;-45,00;-18.514,44;;6737 1266023;MasterCard Private;Sko, tøj og personlig pleje;Hår- og hudpleje;
01.12.2026;Fra 6737 1264960;14.396,52;-4.117,92;;6737 1266023;MasterCard Private;Lån og gæld;Lån og gæld (Andet);
`;

describe('csv', () => {
  it('parser danske tal og datoer', () => {
    expect(parseDanishNumber('-1.365,91')).toBe(-1365.91);
    expect(parseDanishDate('11.12.2026')).toBe('2026-12-11');
  });

  it('parser eksport med BOM, entities, dubletter og overførsler', () => {
    const { txs } = parseCsv(SAMPLE);
    expect(txs).toHaveLength(5);
    expect(txs[0]).toMatchObject({ date: '2026-12-11', amount: -1365.91, account: '6737 1266023' });
    expect(new Set(txs.map((t) => t.id)).size).toBe(5); // identiske linjer får unikke id'er
    expect(txs[3].text).toBe('MC KRONE SPA & WEL');
    expect(txs[4].transfer).toBe(true);
    expect(txs[1].transfer).toBe(false);
  });

  it('normaliserer forhandlernavne', () => {
    expect(merchantKey('MC McDonalds 20800052')).toBe('mcdonalds');
    expect(merchantKey('MobilePay Netto')).toBe('netto');
  });
});

describe('aggregate', () => {
  const cats: Category[] = [
    { id: 1, name: 'Dagligvarer', parentId: null, color: '#000' },
    { id: 2, name: 'Supermarked', parentId: 1, color: '#000' },
    { id: 3, name: 'Hus', parentId: null, color: '#000' },
  ];
  const tx = (id: string, date: string, amount: number, categoryId: number, transfer = false): Tx => ({
    id, date, amount, categoryId, transfer, text: id, merchant: id, balance: null, account: '', accountName: '', bankMain: '', bankSub: '', manual: false,
  });

  it('YTD starter 1. januar', () => {
    expect(periodRange('ytd', new Date(2026, 11, 11))).toEqual({ from: '2026-01-01', to: '2026-12-11' });
  });

  it('summerer udgifter i træ og udelader overførsler', () => {
    const txs = [tx('a', '2026-05-01', -100, 2), tx('b', '2026-05-02', -50, 1), tx('c', '2026-05-03', 999, 3, true), tx('d', '2025-01-01', -70, 3)];
    const tree = buildTree(cats, inRange(txs, { from: '2026-01-01', to: '2026-12-31' }));
    const dag = tree.find((n) => n.cat.id === 1)!;
    expect(dag.total).toBe(150);
    expect(dag.children[0].total).toBe(100);
    expect(tree.find((n) => n.cat.id === 3)!.total).toBe(0);
  });

  it('finder kategori via sti med fald tilbage til hovedkategori', () => {
    expect(findByPath('Dagligvarer > Supermarked', cats)?.id).toBe(2);
    expect(findByPath('Dagligvarer > Findes ikke', cats)?.id).toBe(1);
  });
});

describe('google login', () => {
  it('parser token fra hash og validerer state', () => {
    const h = '#access_token=abc&expires_in=3600&state=s1';
    expect(parseAuthHash(h, 's1', 0)).toEqual({ accessToken: 'abc', expiresAt: 3600_000 - 60_000 });
    expect(parseAuthHash(h, 'andet', 0)).toBeNull();
    expect(parseAuthHash(h, null, 0)).toBeNull();
  });
  it('bygger auth-url', () => {
    const u = new URL(buildAuthUrl('cid', 's', 'https://x/'));
    expect(u.searchParams.get('response_type')).toBe('token');
    expect(u.searchParams.get('client_id')).toBe('cid');
  });
  it('gemini-login tæller som nøgle indtil udløb', () => {
    const base = { ...DEFAULT_SETTINGS, provider: 'gemini' as const };
    expect(hasKey(base)).toBe(false);
    const on = { ...base, google: { clientId: 'c', token: { accessToken: 't', expiresAt: Date.now() + 10_000 } } };
    expect(hasKey(on)).toBe(true);
    expect(hasKey({ ...on, google: { clientId: 'c', token: { accessToken: 't', expiresAt: 1 } } })).toBe(false);
  });
});
