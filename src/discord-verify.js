import { createHash, randomBytes } from 'node:crypto';
import { DEFAULT_DISCORD_API_BASE, DISCORD_GUILD_ID } from './discord-link.js';

export const DISCORD_OAUTH_CLIENT_ID = '1586446473695068352';
export const DISCORD_OAUTH_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
export const DISCORD_OAUTH_REDIRECT_URI = 'http://127.0.0.1:4179/api/discord/gate/callback';
export const DISCORD_VERIFY_TTL_MS = 10 * 60 * 1000;
export const DISCORD_VERIFY_MAX_PENDING = 8;

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function isLocalHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(url.hostname);
  } catch { return false; }
}

function normalizeApiBase(value) {
  try {
    const text = String(value || '').trim();
    if (!text) return DEFAULT_DISCORD_API_BASE;
    const url = new URL(text);
    if (url.protocol !== 'https:' && !isLocalHttpUrl(url.toString())) return DEFAULT_DISCORD_API_BASE;
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/+$/, '');
  } catch { return DEFAULT_DISCORD_API_BASE; }
}

function normalizeClientId(value) {
  const text = String(value || '').trim();
  return /^\d{15,25}$/.test(text) ? text : DISCORD_OAUTH_CLIENT_ID;
}

function normalizeGuildId(value) {
  const text = String(value || '').trim();
  return /^\d{5,25}$/.test(text) ? text : DISCORD_GUILD_ID;
}

function randomToken(bytes, randomBytesImpl) {
  return Buffer.from(randomBytesImpl(bytes)).toString('base64url');
}

function pkceChallenge(verifier) {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function createDiscordVerifier({
  clientId = DISCORD_OAUTH_CLIENT_ID,
  guildId = DISCORD_GUILD_ID,
  redirectUri = DISCORD_OAUTH_REDIRECT_URI,
  authorizeUrl = DISCORD_OAUTH_AUTHORIZE_URL,
  apiBase = DEFAULT_DISCORD_API_BASE,
  fetchImpl = fetch,
  now = () => Date.now(),
  randomBytesImpl = randomBytes,
  ttlMs = DISCORD_VERIFY_TTL_MS,
  timeoutMs = 15000
} = {}) {
  const oauthClientId = normalizeClientId(clientId);
  const targetGuildId = normalizeGuildId(guildId);
  const base = normalizeApiBase(apiBase);
  const authorizeEndpoint = String(authorizeUrl || DISCORD_OAUTH_AUTHORIZE_URL);
  const pending = new Map();

  function resolveRedirectUri() {
    const raw = typeof redirectUri === 'function' ? redirectUri() : redirectUri;
    const text = String(raw || '').trim();
    return text || DISCORD_OAUTH_REDIRECT_URI;
  }

  function pruneExpired() {
    const current = now();
    for (const [state, session] of pending) {
      if (current - session.createdAt > ttlMs) pending.delete(state);
    }
    while (pending.size >= DISCORD_VERIFY_MAX_PENDING) {
      pending.delete(pending.keys().next().value);
    }
  }

  async function request(url, options = {}) {
    const requestOptions = {
      ...options,
      headers: { Accept: 'application/json', 'User-Agent': 'AO-Liana', ...(options.headers || {}) }
    };
    try { requestOptions.signal = AbortSignal.timeout(timeoutMs); } catch { }
    return fetchImpl(url, requestOptions);
  }

  async function exchangeCode(code, verifier) {
    const body = new URLSearchParams({
      client_id: oauthClientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: resolveRedirectUri(),
      code_verifier: verifier
    });
    let response;
    try {
      response = await request(`${base}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
    } catch { throw fail('token_failed'); }
    if (!response || !response.ok) throw fail('token_failed');
    let payload = null;
    try { payload = await response.json(); } catch { throw fail('token_failed'); }
    const token = payload && typeof payload.access_token === 'string' ? payload.access_token.trim() : '';
    if (!token) throw fail('token_failed');
    return token;
  }

  async function checkGuildMembership(token) {
    let after = '0';
    for (let page = 0; page < 20; page++) {
      const endpoint = `${base}/users/@me/guilds?limit=200&after=${encodeURIComponent(after)}`;
      let response;
      try {
        response = await request(endpoint, { headers: { Authorization: `Bearer ${token}` } });
      } catch { throw fail('guilds_failed'); }
      if (!response || !response.ok) throw fail('guilds_failed');
      let guilds = null;
      try { guilds = await response.json(); } catch { throw fail('guilds_failed'); }
      if (!Array.isArray(guilds)) throw fail('guilds_failed');
      if (guilds.some(guild => guild && String(guild.id) === targetGuildId)) return true;
      if (guilds.length < 200) return false;
      const last = String(guilds[guilds.length - 1] && guilds[guilds.length - 1].id || '');
      if (!/^\d{5,25}$/.test(last) || last === after) return false;
      after = last;
    }
    return false;
  }

  async function revokeToken(token) {
    try {
      await request(`${base}/oauth2/token/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: oauthClientId, token })
      });
    } catch { }
  }

  return {
    start() {
      pruneExpired();
      const state = randomToken(24, randomBytesImpl);
      const verifier = randomToken(48, randomBytesImpl);
      pending.set(state, { verifier, createdAt: now() });
      const params = new URLSearchParams({
        client_id: oauthClientId,
        response_type: 'code',
        redirect_uri: resolveRedirectUri(),
        scope: 'guilds',
        state,
        code_challenge: pkceChallenge(verifier),
        code_challenge_method: 'S256',
        prompt: 'consent'
      });
      return { url: `${authorizeEndpoint}?${params.toString()}` };
    },

    async complete({ code = '', state = '', error = '' } = {}) {
      const stateText = String(state || '').trim();
      const errorText = String(error || '').trim();
      const session = stateText ? pending.get(stateText) : null;
      if (!session) {
        if (errorText) throw fail(errorText === 'access_denied' ? 'cancelled' : 'oauth_failed');
        throw fail('invalid_state');
      }
      pending.delete(stateText);
      if (now() - session.createdAt > ttlMs) throw fail('expired');
      if (errorText) throw fail(errorText === 'access_denied' ? 'cancelled' : 'oauth_failed');
      const codeText = String(code || '').trim();
      if (!codeText) throw fail('missing_code');
      const token = await exchangeCode(codeText, session.verifier);
      try {
        const member = await checkGuildMembership(token);
        return { member };
      } finally {
        await revokeToken(token);
      }
    }
  };
}
