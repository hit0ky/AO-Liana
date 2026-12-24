export const DEFAULT_DISCORD_URL = 'https://discord.gg/J4mpNpfyCP';
export const DISCORD_GUILD_ID = '1468636499082744028';
export const DEFAULT_DISCORD_API_BASE = 'https://discord.com/api/v10';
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

function allowedApiBase(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && !isLocalHttpUrl(url.toString())) return '';
    url.hash = '';
    url.search = '';
    return url.toString().replace(/\/+$/, '');
  } catch { return ''; }
}

function allowedGuildId(value) {
  const text = String(value || '').trim();
  return /^\d{5,25}$/.test(text) ? text : '';
}

export function inviteCode(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { return ''; }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let code = '';
  if (host === 'discord.gg') code = parts[0] || '';
  else if (['discord.com', 'www.discord.com', 'discordapp.com'].includes(host)) {
    const index = parts.findIndex(part => part.toLowerCase() === 'invite');
    if (index >= 0) code = parts[index + 1] || '';
  }
  return /^[A-Za-z0-9-]{2,64}$/.test(code) ? code : '';
}

export function normalizeDiscordUrl(value) {
  if (typeof value !== 'string') return '';
  let url;
  try { url = new URL(value.trim()); } catch { return ''; }
  if (url.protocol !== 'https:') return '';
  const host = url.hostname.toLowerCase();
  if (!['discord.gg', 'discord.com', 'www.discord.com', 'discordapp.com'].includes(host)) return '';
  if (!inviteCode(url.toString())) return '';
  return url.toString();
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'AO-Liana' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  try { return await response.json(); } catch { throw new Error('invalid-json'); }
}

export function createDiscordLink(options = {}) {
  const feedUrl = allowedFeedUrl(options.feedUrl || '') || DEFAULT_DISCORD_FEED;
  const apiBase = allowedApiBase(options.apiBase || '') || DEFAULT_DISCORD_API_BASE;
  const guildId = allowedGuildId(options.guildId || '') || DISCORD_GUILD_ID;
  const cacheMs = Number(options.cacheMs) > 0 ? Number(options.cacheMs) : DISCORD_CACHE_MS;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  let current = { url: DEFAULT_DISCORD_URL, updatedAt: 0, source: 'default' };
  let fetchedAt = 0;
  let error = '';
  let inFlight = null;

  const snapshot = () => ({ ...current, error });

  async function validateInvite(candidate, source) {
    const url = normalizeDiscordUrl(candidate);
    const code = inviteCode(url);
    if (!url || !code) throw new Error('invalid-url');
    const payload = await fetchJson(`${apiBase}/invites/${encodeURIComponent(code)}?with_expiration=true`);
    if (payload?.guild?.id && String(payload.guild.id) !== guildId) throw new Error('wrong-guild');
    if (payload?.expires_at) {
      const expires = Date.parse(payload.expires_at);
      if (!Number.isFinite(expires) || expires <= now()) throw new Error('invite-expired');
    }
    return { url, source };
  }

  async function discover() {
    const errors = [];
    const seen = new Set();
    const tryInvite = async (candidate, source) => {
      const normalized = normalizeDiscordUrl(candidate);
      if (!normalized || seen.has(normalized)) return null;
      seen.add(normalized);
      try {
        return await validateInvite(normalized, source);
      } catch (err) {
        errors.push(err?.message || 'invalid-invite');
        return null;
      }
    };

    try {
      const widget = await fetchJson(`${apiBase}/guilds/${encodeURIComponent(guildId)}/widget.json`);
      const found = await tryInvite(widget?.instant_invite, 'widget');
      if (found) return found;
      if (!normalizeDiscordUrl(widget?.instant_invite)) errors.push('widget-no-invite');
    } catch (err) {
      errors.push(err?.message || 'widget-error');
    }

    const fallback = await tryInvite(DEFAULT_DISCORD_URL, 'default');
    if (fallback) return fallback;

    try {
      const payload = await fetchJson(feedUrl);
      const candidate = normalizeDiscordUrl(typeof payload === 'string' ? payload : payload?.url || payload?.invite);
      const fromFeed = await tryInvite(candidate, 'feed');
      if (fromFeed) return fromFeed;
      if (!candidate) errors.push('invalid-url');
    } catch (err) {
      errors.push(err?.message || 'feed-error');
    }

    throw new Error([...new Set(errors)].join('; ') || 'no-valid-invite');
  }

  async function refresh() {
    try {
      current = { ...(await discover()), updatedAt: now() };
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
