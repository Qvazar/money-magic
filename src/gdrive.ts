// Minimal Google Drive client (appDataFolder) using Google Identity Services token flow.
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'money-magic.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string }): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string }) => void }): TokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

export interface RemoteFile {
  id: string;
  modifiedTime: string;
}

let token: { value: string; expires: number } | null = null;

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Kunne ikke indlæse Google-login'));
    document.head.appendChild(s);
  });
}

export function isSignedIn() {
  return !!token && token.expires > Date.now();
}

export async function signIn(clientId: string, interactive = true): Promise<void> {
  if (isSignedIn()) return;
  await loadGis();
  await new Promise<void>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error ?? 'Login mislykkedes'));
        token = { value: r.access_token, expires: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 };
        resolve();
      },
      error_callback: (e) => reject(new Error(`Login mislykkedes (${e.type})`)),
    });
    client.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

export function signOut() {
  if (token) window.google?.accounts.oauth2.revoke(token.value);
  token = null;
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!isSignedIn()) throw new Error('Ikke logget ind på Google');
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token!.value}` } });
  if (!res.ok) throw new Error(`Google Drive fejlede (${res.status})`);
  return res;
}

export async function findFile(): Promise<RemoteFile | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}'`);
  const res = await call(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`);
  const { files } = (await res.json()) as { files: RemoteFile[] };
  return files[0] ?? null;
}

export async function download(id: string): Promise<string> {
  return (await call(`${API}/files/${id}?alt=media`)).text();
}

export async function upload(content: string, existingId?: string): Promise<RemoteFile> {
  const boundary = 'mm' + Math.random().toString(36).slice(2);
  const meta = existingId ? {} : { name: FILE_NAME, parents: ['appDataFolder'] };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const url = existingId ? `${UPLOAD}/files/${existingId}?uploadType=multipart&fields=id,modifiedTime` : `${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`;
  const res = await call(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return (await res.json()) as RemoteFile;
}
