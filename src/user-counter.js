import { WINDOWS_ASSET_PATTERN } from './update-service.js';

export const DEFAULT_RELEASES_URL = 'https://api.github.com/repos/hit0ky/AO-Liana/releases?per_page=100';
export const USER_COUNTER_CACHE_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15000;

function isLocalHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(url.hostname);
  } catch { return false; }
}

function allowedUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.toString();
    if (isLocalHttpUrl(url.toString())) return url.toString();
  } catch { }
  return '';
}

function versionKey(name) {
  const match = String(name || '').match(/^AO-Liana-(.+)-Windows-x64\.zip$/i);
  return (match ? match[1] : String(name || '')).toLowerCase();
}

export function estimateWindowsUsers(releases) {
  if (!Array.isArray(releases)) throw new Error('Некорректный ответ GitHub');
  const seenReleases = new Set();
  const downloadsByVersion = new Map();
  for (const release of releases) {
    if (!release || typeof release !== 'object' || release.draft === true || release.prerelease === true) continue;
    const releaseKey = String(release.tag_name || release.id || '').toLowerCase();
    if (releaseKey) {
      if (seenReleases.has(releaseKey)) continue;
      seenReleases.add(releaseKey);
    }
    const assets = Array.isArray(release.assets) ? release.assets : [];
    for (const asset of assets) {
      if (!asset || typeof asset !== 'object') continue;
      const name = String(asset.name || '');
      if (!WINDOWS_ASSET_PATTERN.test(name)) continue;
      const count = Number(asset.download_count);
      if (!Number.isFinite(count) || count <= 0) continue;
      const key = versionKey(name);
      downloadsByVersion.set(key, Math.max(downloadsByVersion.get(key) || 0, Math.floor(count)));
    }
  }
  let total = 0;
  for (const count of downloadsByVersion.values()) total += count;
  return total;
}

export function createUserCounter(options = {}) {
  const releasesUrl = allowedUrl(options.releasesUrl || '') || DEFAULT_RELEASES_URL;
  const cacheMs = Number(options.cacheMs) > 0 ? Number(options.cacheMs) : USER_COUNTER_CACHE_MS;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  let cached = null;
  let failure = '';
  let inFlight = null;

  const snapshot = error => ({
    count: cached ? cached.count : null,
    updatedAt: cached ? cached.updatedAt : 0,
    refreshMs: cacheMs,
    error,
    stale: Boolean(cached && error)
  });

  async function refresh() {
    try {
      const response = await fetch(releasesUrl, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AO-Liana' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`GitHub API ${response.status}`);
      let payload;
      try { payload = await response.json(); }
      catch { throw new Error('Некорректный JSON от GitHub'); }
      const count = estimateWindowsUsers(payload);
      const updatedAt = now();
      cached = { count, updatedAt, fetchedAt: updatedAt };
      failure = '';
    } catch (error) {
      failure = error?.message || 'network error';
    }
  }

  async function get({ force = false } = {}) {
    const current = now();
    if (!force && cached && current - cached.fetchedAt < cacheMs) return snapshot('');
    if (!inFlight) {
      inFlight = refresh().finally(() => { inFlight = null; });
    }
    await inFlight;
    return snapshot(failure);
  }

  return { get, state: () => snapshot(failure) };
}
