import { getSettings, saveSettings } from './db';

const SCOPE = 'https://www.googleapis.com/auth/generative-language';
const STATE_KEY = 'google-oauth-state';

export function redirectUri(): string {
  return location.origin + location.pathname;
}

export function buildAuthUrl(clientId: string, state: string, redirect: string): string {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: 'token',
    scope: SCOPE,
    state,
    include_granted_scopes: 'true',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export function parseAuthHash(hash: string, expectedState: string | null, now = Date.now()) {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const token = q.get('access_token');
  if (!token || !expectedState || q.get('state') !== expectedState) return null;
  const secs = Number(q.get('expires_in')) || 3600;
  return { accessToken: token, expiresAt: now + secs * 1000 - 60_000 };
}

export function startGoogleLogin(clientId: string) {
  const state = crypto.randomUUID();
  sessionStorage.setItem(STATE_KEY, state);
  location.assign(buildAuthUrl(clientId.trim(), state, redirectUri()));
}

export async function completeLoginFromHash() {
  const expected = sessionStorage.getItem(STATE_KEY);
  if (!expected || !location.hash.includes('access_token')) return;
  const token = parseAuthHash(location.hash, expected);
  sessionStorage.removeItem(STATE_KEY);
  history.replaceState(null, '', redirectUri() + location.search);
  if (!token) return;
  const s = await getSettings();
  await saveSettings({ ...s, provider: 'gemini', google: { ...s.google, token } });
}

export async function logoutGoogle() {
  const s = await getSettings();
  await saveSettings({ ...s, google: { ...s.google, token: undefined } });
}
