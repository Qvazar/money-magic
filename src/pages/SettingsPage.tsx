import { useEffect, useState } from 'react';
import { getClientId, isEnabled, lastSyncAt, onAutoSync, setClientId, setEnabled, syncNow, type Resolution } from '../sync';
import { signOut } from '../gdrive';
import { DEFAULT_SETTINGS, getSettings, saveSettings, type Provider, type Settings } from '../db';

const NAMES: Record<Provider, string> = { openai: 'ChatGPT (OpenAI)', gemini: 'Gemini (Google)', claude: 'Claude (Anthropic)' };

function DriveSync() {
  const [clientId, setId] = useState(getClientId());
  const [on, setOn] = useState(isEnabled());
  const [at, setAt] = useState(lastSyncAt());
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);

  useEffect(() => onAutoSync(() => setAt(lastSyncAt())), []);

  const run = async (resolve?: Resolution) => {
    setBusy(true);
    setMsg('');
    try {
      setClientId(clientId);
      const action = await syncNow('normal', resolve);
      setEnabled(true);
      setOn(true);
      setAt(lastSyncAt());
      setConflict(action === 'conflict');
      if (action === 'pull') setMsg('Hentede nyere data fra Google Drive.');
      else if (action === 'push') setMsg('Uploadede data til Google Drive.');
      else if (action === 'none') setMsg('Allerede synkroniseret.');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h2>Google Drive</h2>
      <p className="muted small">
        Synkroniserer posteringer, kategorier, forhandlerregler og budgetter til en skjult app-mappe i dit Google Drive. API-nøgler synkroniseres ikke.
      </p>
      <label className="field">
        Google OAuth Client ID
        <input value={clientId} onChange={(e) => setId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" />
      </label>
      <button className="primary" disabled={busy || !clientId.trim()} onClick={() => run()}>
        {on ? 'Synkroniser nu' : 'Log ind med Google'}
      </button>{' '}
      {on && (
        <button
          onClick={() => {
            signOut();
            setEnabled(false);
            setOn(false);
            setConflict(false);
            setMsg('');
          }}
        >
          Afbryd
        </button>
      )}
      {conflict && (
        <p>
          Både denne enhed og Drive har ændringer. Hvilken version vil du beholde?{' '}
          <button onClick={() => run('local')}>Denne enhed</button> <button onClick={() => run('remote')}>Google Drive</button>
        </p>
      )}
      {msg && <p className="muted small">{msg}</p>}
      {on && at > 0 && <p className="muted small">Sidst synkroniseret {new Date(at).toLocaleString('da-DK')}</p>}
    </div>
  );
}

export default function SettingsPage() {
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getSettings().then(setS);
  }, []);

  const p = s.provider;
  return (
    <section>
      <h1>Indstillinger</h1>
      <div className="card">
        <h2>AI</h2>
        <label className="field">
          AI-udbyder
          <select value={p} onChange={(e) => setS({ ...s, provider: e.target.value as Provider })}>
            {(Object.keys(NAMES) as Provider[]).map((k) => (
              <option key={k} value={k}>
                {NAMES[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          API-nøgle til {NAMES[p]}
          <input type="password" autoComplete="off" value={s.keys[p]} onChange={(e) => setS({ ...s, keys: { ...s.keys, [p]: e.target.value } })} />
        </label>
        <label className="field">
          Model
          <input value={s.models[p]} onChange={(e) => setS({ ...s, models: { ...s.models, [p]: e.target.value } })} />
        </label>
        <button
          className="primary"
          onClick={async () => {
            await saveSettings(s);
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
          }}
        >
          Gem
        </button>
        {saved && <span className="ok"> Gemt</span>}
        <p className="muted small">
          Nøglen gemmes kun lokalt i denne browser og sendes kun til den valgte AI-udbyder. Ved kategorisering sendes forhandlernavne (fx "Netto") – ikke kontonumre eller saldo. Ved budget sendes beløb
          pr. kategori pr. måned.
        </p>
      </div>
      <DriveSync />
    </section>
  );
}
