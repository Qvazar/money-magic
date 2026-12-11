import Dexie, { type Table } from 'dexie';

export interface Category {
  id?: number;
  name: string;
  parentId: number | null;
  color: string;
}

export interface Tx {
  id: string;
  date: string; // yyyy-mm-dd
  text: string;
  merchant: string;
  amount: number;
  balance: number | null;
  account: string;
  accountName: string;
  bankMain: string;
  bankSub: string;
  categoryId: number | null;
  manual: boolean;
  transfer: boolean; // interne overførsler indgår ikke i overblikket
}

export interface MerchantRule {
  merchant: string;
  categoryId: number;
  source: 'user' | 'ai';
}

export interface Budget {
  categoryId: number;
  amount: number;
  note?: string;
}

export type Provider = 'openai' | 'gemini' | 'claude';

export interface Settings {
  provider: Provider;
  keys: Record<Provider, string>;
  models: Record<Provider, string>;
  google: { clientId: string; token?: { accessToken: string; expiresAt: number } };
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'openai',
  keys: { openai: '', gemini: '', claude: '' },
  models: { openai: 'gpt-4o-mini', gemini: 'gemini-2.0-flash', claude: 'claude-3-5-haiku-latest' },
  google: { clientId: (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '' },
};

class MoneyDB extends Dexie {
  categories!: Table<Category, number>;
  txs!: Table<Tx, string>;
  merchants!: Table<MerchantRule, string>;
  budgets!: Table<Budget, number>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor(name = 'money-magic') {
    super(name);
    this.version(1).stores({
      categories: '++id,parentId',
      txs: 'id,date,categoryId,merchant',
      merchants: 'merchant',
      budgets: 'categoryId',
      kv: 'key',
    });
  }
}

export const db = new MoneyDB();

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  const v = (row?.value ?? {}) as Partial<Settings>;
  return {
    provider: v.provider ?? DEFAULT_SETTINGS.provider,
    keys: { ...DEFAULT_SETTINGS.keys, ...v.keys },
    models: { ...DEFAULT_SETTINGS.models, ...v.models },
    google: { ...DEFAULT_SETTINGS.google, ...v.google },
  };
}

export async function saveSettings(s: Settings) {
  await db.kv.put({ key: 'settings', value: s });
}
