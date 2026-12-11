import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { seedIfEmpty } from './service';
import { PERIOD_LABELS, periodRange, type PeriodKind } from './aggregate';
import Overview from './pages/Overview';
import Transactions from './pages/Transactions';
import Categories from './pages/Categories';
import BudgetPage from './pages/BudgetPage';
import ImportPage from './pages/ImportPage';
import AssistantPage from './pages/AssistantPage';
import SettingsPage from './pages/SettingsPage';

type Tab = 'overview' | 'transactions' | 'categories' | 'budget' | 'assistant' | 'import' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overblik', icon: '◔' },
  { id: 'transactions', label: 'Posteringer', icon: '☰' },
  { id: 'categories', label: 'Kategorier', icon: '▦' },
  { id: 'budget', label: 'Budget', icon: '₿' },
  { id: 'assistant', label: 'Assistent', icon: '✦' },
  { id: 'import', label: 'Import', icon: '⇪' },
  { id: 'settings', label: 'Indstillinger', icon: '⚙' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [kind, setKind] = useState<PeriodKind>('ytd');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true));
  }, []);

  const cats = useLiveQuery(() => db.categories.toArray(), []);
  const txs = useLiveQuery(() => db.txs.toArray(), []);
  if (!ready || !cats || !txs) return <div className="loading">Indlæser…</div>;

  const range = periodRange(kind, new Date(), custom);
  const period = (
    <div className="period">
      <select aria-label="Periode" value={kind} onChange={(e) => setKind(e.target.value as PeriodKind)}>
        {(Object.keys(PERIOD_LABELS) as PeriodKind[]).map((k) => (
          <option key={k} value={k}>
            {PERIOD_LABELS[k]}
          </option>
        ))}
      </select>
      {kind === 'custom' && (
        <>
          <input type="date" aria-label="Fra" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
          <input type="date" aria-label="Til" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
        </>
      )}
    </div>
  );

  return (
    <div className="app">
      <nav className="nav">
        <div className="brand">Money Magic</div>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            <span className="icon">{t.icon}</span>
            <span className="label">{t.label}</span>
          </button>
        ))}
      </nav>
      <main>
        {tab === 'overview' && <Overview cats={cats} txs={txs} range={range} period={period} goImport={() => setTab('import')} />}
        {tab === 'transactions' && <Transactions cats={cats} txs={txs} range={range} period={period} />}
        {tab === 'categories' && <Categories cats={cats} txs={txs} />}
        {tab === 'budget' && <BudgetPage cats={cats} txs={txs} />}
        {tab === 'assistant' && <AssistantPage cats={cats} txs={txs} />}
        {tab === 'import' && <ImportPage txCount={txs.length} />}
        {tab === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
