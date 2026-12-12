import { db } from './db';
import { download, findFile, signIn, upload } from './gdrive';
import { exportAll, importAll } from './service';

export type SyncAction = 'none' | 'push' | 'pull' | 'conflict';

export interface SyncState {
  localModified: number; // seneste lokale ændring
  syncedLocal: number; // lokal ændring ved sidste sync
  syncedRemote: string | null; // Drive modifiedTime ved sidste sync
}

export function decide(state: SyncState, remote: { modifiedTime: string } | null): SyncAction {
  const localChanged = state.localModified > state.syncedLocal;
  if (!remote) return 'push';
  const remoteChanged = remote.modifiedTime !== state.syncedRemote;
  if (remoteChanged && localChanged) return 'conflict';
  if (remoteChanged) return 'pull';
  if (localChanged) return 'push';
  return 'none';
}

const K = { client: 'mm.gdrive.clientId', mod: 'mm.localModified', sl: 'mm.syncedLocal', sr: 'mm.syncedRemote', on: 'mm.gdrive.enabled', at: 'mm.lastSync' };
const num = (k: string) => Number(localStorage.getItem(k) ?? 0);

export const getClientId = () => localStorage.getItem(K.client) ?? '';
export const setClientId = (v: string) => localStorage.setItem(K.client, v.trim());
export const isEnabled = () => localStorage.getItem(K.on) === '1';
export const lastSyncAt = () => num(K.at);
export function setEnabled(v: boolean) {
  if (v) localStorage.setItem(K.on, '1');
  else for (const k of [K.on, K.sl, K.sr, K.at]) localStorage.removeItem(k);
}

function state(): SyncState {
  return { localModified: num(K.mod), syncedLocal: num(K.sl), syncedRemote: localStorage.getItem(K.sr) };
}

let suppress = false;
export async function untracked<T>(fn: () => Promise<T>): Promise<T> {
  suppress = true;
  try {
    return await fn();
  } finally {
    suppress = false;
  }
}
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
export const onAutoSync = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function startTracking() {
  for (const t of [db.categories, db.txs, db.merchants, db.budgets]) {
    const touch = () => {
      if (suppress) return;
      localStorage.setItem(K.mod, String(Date.now()));
      if (isEnabled()) {
        clearTimeout(timer);
        timer = setTimeout(() => autoSync(), 5000);
      }
    };
    t.hook('creating', () => void touch());
    t.hook('updating', () => void touch());
    t.hook('deleting', () => void touch());
  }
}

async function autoSync() {
  try {
    await syncNow('push-only');
  } catch {
    /* ignoreres; brugeren kan synkronisere manuelt */
  }
  listeners.forEach((f) => f());
}

export type Resolution = 'local' | 'remote';

// 'silent' logger ind uden popup og henter/uploader; 'push-only' bruges til automatisk sync: konflikter og pulls overlades til brugeren.
export async function syncNow(mode: 'normal' | 'silent' | 'push-only' = 'normal', resolve?: Resolution): Promise<SyncAction> {
  await signIn(getClientId(), mode === 'normal');
  const remote = await findFile();
  let action = decide(state(), remote);
  if (action === 'conflict' && resolve) action = resolve === 'local' ? 'push' : 'pull';
  if (mode === 'push-only' && action !== 'push' && action !== 'none') return action;
  if (action === 'push') {
    const file = await upload(await exportAll(), remote?.id);
    localStorage.setItem(K.sr, file.modifiedTime);
    localStorage.setItem(K.sl, String(num(K.mod)));
  } else if (action === 'pull' && remote) {
    suppress = true;
    try {
      await importAll(await download(remote.id));
    } finally {
      suppress = false;
    }
    localStorage.setItem(K.sr, remote.modifiedTime);
    localStorage.setItem(K.sl, String(num(K.mod)));
  }
  if (action !== 'conflict') localStorage.setItem(K.at, String(Date.now()));
  return action;
}
