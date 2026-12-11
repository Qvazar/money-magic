import { useEffect, useState } from 'react';
import { googleToken } from '../ai';
import { logoutGoogle, redirectUri, startGoogleLogin } from '../auth';
import { DEFAULT_SETTINGS, getSettings, saveSettings, type Provider, type Settings } from '../db';

const NAMES: Record<Provider, string> = { openai: 'ChatGPT (OpenAI)', gemini: 'Gemini (Google)', claude: 'Claude (Anthropic)' };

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
        {p === 'gemini' && (
          <div className="field">
            {googleToken(s) ? (
              <div>
                <span className="ok">Logget ind med Google</span>{' '}
                <button
                  onClick={async () => {
                    await logoutGoogle();
                    setS(await getSettings());
                  }}
                >
                  Log ud
                </button>
              </div>
            ) : (
              <div>
                <label className="field">
                  Google OAuth-klient-ID
                  <input value={s.google.clientId} onChange={(e) => setS({ ...s, google: { ...s.google, clientId: e.target.value } })} />
                </label>
                <button
                  className="primary"
                  disabled={!s.google.clientId.trim()}
                  onClick={async () => {
                    await saveSettings(s);
                    startGoogleLogin(s.google.clientId);
                  }}
                >
                  Log ind med Google
                </button>
                <p className="muted small">Omdirigerings-URI: {redirectUri()}. Eller brug en API-nøgle nedenfor.</p>
              </div>
            )}
          </div>
        )}
        <label className="field">
          {p === 'gemini' ? 'Alternativ: API-nøgle til' : 'API-nøgle til'} {NAMES[p]}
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
          Nøgle/login-token gemmes kun lokalt i denne browser og sendes kun til den valgte AI-udbyder. Ved kategorisering sendes forhandlernavne (fx "Netto") – ikke kontonumre eller saldo. Ved budget sendes beløb
          pr. kategori pr. måned.
        </p>
      </div>
    </section>
  );
}
