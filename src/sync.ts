import { mergeData, parseData, serialize, type Data } from './store';

/**
 * Sync via a private GitHub Gist: free, no server, and the data is a readable JSON file in your
 * own GitHub account. Each device pulls the gist, merges it with local data (mergeData is
 * commutative + idempotent), and pushes the result back if anything changed.
 *
 * The token (classic PAT, `gist` scope only) is kept in its own localStorage key. It is never
 * part of exported or synced data.
 */
const CONFIG_KEY = 'cw-trainer:sync';
export const GIST_FILE = 'cw-trainer.json';
export const GIST_DESCRIPTION = 'CW Trainer sync data';
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=CW%20Trainer%20sync';
const API = 'https://api.github.com';

export interface SyncConfig {
  token: string;
  gistId?: string;
  lastSync?: string;
}

export function loadSyncConfig(): SyncConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    return raw ? (JSON.parse(raw) as SyncConfig) : null;
  } catch {
    return null;
  }
}

export function saveSyncConfig(c: SyncConfig | null): void {
  if (c) localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  else localStorage.removeItem(CONFIG_KEY);
}

async function gh<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    cache: 'no-store',
  });
  if (res.status === 401) throw new Error('GitHub rejected the token (expired or revoked?)');
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${(await res.text()).slice(0, 120)}`);
  return (await res.json()) as T;
}

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}
interface Gist {
  id: string;
  description: string | null;
  files: Record<string, GistFile | undefined>;
}

/** Find the existing sync gist (so a second device attaches to the same one) or create it. */
async function findOrCreateGist(token: string, local: Data): Promise<string> {
  for (let page = 1; page <= 10; page++) {
    const gists = await gh<Gist[]>(token, `/gists?per_page=100&page=${page}`);
    const hit = gists.find((g) => g.files[GIST_FILE]);
    if (hit) return hit.id;
    if (gists.length < 100) break;
  }
  const created = await gh<Gist>(token, '/gists', {
    method: 'POST',
    body: JSON.stringify({ description: GIST_DESCRIPTION, public: false, files: { [GIST_FILE]: { content: serialize(local) } } }),
  });
  return created.id;
}

async function readGist(token: string, id: string): Promise<Data | null> {
  const g = await gh<Gist>(token, `/gists/${id}`);
  const f = g.files[GIST_FILE];
  if (!f) return null;
  let text = f.content ?? '';
  if (f.truncated && f.raw_url) text = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  return text ? parseData(JSON.parse(text)) : null;
}

export interface SyncResult {
  data: Data;
  pushed: boolean;
}

/** Pull, merge, push. Returns the merged data for the caller to adopt locally. */
export async function syncNow(local: Data): Promise<SyncResult> {
  const cfg = loadSyncConfig();
  if (!cfg) throw new Error('Sync not set up');
  const gistId = cfg.gistId ?? (await findOrCreateGist(cfg.token, local));
  const remote = await readGist(cfg.token, gistId);
  const merged = remote ? mergeData(local, remote) : local;
  const mergedText = serialize(merged);
  const pushed = !remote || serialize(remote) !== mergedText;
  if (pushed) {
    await gh(cfg.token, `/gists/${gistId}`, {
      method: 'PATCH',
      body: JSON.stringify({ files: { [GIST_FILE]: { content: mergedText } } }),
    });
  }
  saveSyncConfig({ ...cfg, gistId, lastSync: new Date().toISOString() });
  return { data: merged, pushed };
}
