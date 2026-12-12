// Google Drive (appDataFolder) via gapi.client.drive + Google Identity Services token flow.
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'money-magic.json';

export interface RemoteFile {
  id: string;
  modifiedTime: string;
}

let token: { expires: number } | null = null;
let gapiReady: Promise<void> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Kunne ikke indlæse Google-bibliotek'));
    document.head.appendChild(s);
  });
}

function loadGapi(): Promise<void> {
  gapiReady ??= (async () => {
    await Promise.all([loadScript('https://apis.google.com/js/api.js'), loadScript('https://accounts.google.com/gsi/client')]);
    await new Promise<void>((resolve, reject) => gapi.load('client', { callback: resolve, onerror: () => reject(new Error('gapi kunne ikke indlæses')) }));
    await gapi.client.load('drive', 'v3');
  })().catch((e) => {
    gapiReady = null;
    throw e;
  });
  return gapiReady;
}

export function isSignedIn() {
  return !!token && token.expires > Date.now();
}

export async function signIn(clientId: string, interactive = true): Promise<void> {
  if (isSignedIn()) return;
  await loadGapi();
  await new Promise<void>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error ?? 'Login mislykkedes'));
        gapi.client.setToken({ access_token: r.access_token });
        token = { expires: Date.now() + ((Number(r.expires_in) || 3600) - 60) * 1000 };
        resolve();
      },
      error_callback: (e) => reject(new Error(`Login mislykkedes (${e.type})`)),
    });
    client.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

export function signOut() {
  const t = gapi.client?.getToken();
  if (t) google.accounts.oauth2.revoke(t.access_token, () => {});
  gapi.client?.setToken(null);
  token = null;
}

function assertSignedIn() {
  if (!isSignedIn()) throw new Error('Ikke logget ind på Google');
}

export async function findFile(): Promise<RemoteFile | null> {
  assertSignedIn();
  const res = await gapi.client.drive.files.list({ spaces: 'appDataFolder', q: `name='${FILE_NAME}'`, fields: 'files(id,modifiedTime)' });
  const f = res.result.files?.[0];
  return f ? { id: f.id!, modifiedTime: f.modifiedTime! } : null;
}

export async function download(id: string): Promise<string> {
  assertSignedIn();
  const res = await gapi.client.drive.files.get({ fileId: id, alt: 'media' });
  return res.body;
}

// gapi's generated drive methods have no media upload, so use the raw multipart endpoint.
export async function upload(content: string, existingId?: string): Promise<RemoteFile> {
  assertSignedIn();
  const boundary = 'mm' + Math.random().toString(36).slice(2);
  const meta = existingId ? {} : { name: FILE_NAME, parents: ['appDataFolder'] };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const res = await gapi.client.request({
    path: `/upload/drive/v3/files${existingId ? `/${existingId}` : ''}`,
    method: existingId ? 'PATCH' : 'POST',
    params: { uploadType: 'multipart', fields: 'id,modifiedTime' },
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return res.result as RemoteFile;
}
