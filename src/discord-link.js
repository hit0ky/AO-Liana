export const DEFAULT_DISCORD_URL = 'https://discord.gg/J4mpNpfyCP';
export const DEFAULT_DISCORD_FEED = 'https://raw.githubusercontent.com/hit0ky/AO-Liana/main/discord.json';
export const DISCORD_CACHE_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15000;

function isLocalHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(url.hostname);
  } catch { return false; }
}

function allowedFeedUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || isLocalHttpUrl(url.toString())) return url.toString();
  } catch { }
  return '';
}

export function normalizeDiscordUrl(value) {
  if (typeof value !== 'string') return '';
  let url;
  try { url = new URL(value.trim()); } catch { return ''; }
  if (url.protocol !== 'https:') return '';
  const host = url.hostname.toLowerCase();
  if (!['discord.gg', 'discord.com', 'www.discord.com', 'discordapp.com'].includes(host)) return '';
  if (!url.pathname || url.pathname === '/') return '';
  return url.toString();
}

export function createDiscordLink(options = {}) {
  const feedUrl = allowedFeedUrl(options.feedUrl || '') || DEFAULT_DISCORD_FEED;
  const cacheMs = Number(options.cacheMs) > 0 ? Number(options.cacheMs) : DISCORD_CACHE_MS;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  let current = { url: DEFAULT_DISCORD_URL, updatedAt: 0, source: 'default' };
  let fetchedAt = 0;
  let error = '';
  let inFlight = null;

  const snapshot = () => ({ ...current, error });

  async function refresh() {
    try {
      const response = await fetch(feedUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'AO-Liana' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let payload;
      try { payload = await response.json(); } catch { throw new Error('invalid-json'); }
      const candidate = normalizeDiscordUrl(typeof payload === 'string' ? payload : payload?.url || payload?.invite);
      if (!candidate) throw new Error('invalid-url');
      current = { url: candidate, updatedAt: now(), source: 'remote' };
      error = '';
    } catch (err) {
      error = err?.message || 'network-error';
    } finally {
      fetchedAt = now();
    }
  }

  async function get({ force = false } = {}) {
    const currentTime = now();
    if (!force && fetchedAt && currentTime - fetchedAt < cacheMs) return snapshot();
    if (!inFlight) inFlight = refresh().finally(() => { inFlight = null; });
    await inFlight;
    return snapshot();
  }

  return { get, state: () => snapshot() };
}
