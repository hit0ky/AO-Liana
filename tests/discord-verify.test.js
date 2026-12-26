import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createDiscordVerifier, DISCORD_OAUTH_CLIENT_ID, DISCORD_OAUTH_REDIRECT_URI,
  DISCORD_VERIFY_TTL_MS
} from '../src/discord-verify.js';
import { DISCORD_GUILD_ID } from '../src/discord-link.js';

const defaultGuildId = DISCORD_GUILD_ID;

function jsonResponse(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

function makeFetch({ member = true, tokenOk = true, guildsOk = true, pages = null } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    const body = options.body ? String(options.body) : '';
    calls.push({ url: target, method: options.method || 'GET', headers: options.headers || {}, body });
    const parsed = new URL(target);
    if (parsed.pathname.endsWith('/oauth2/token')) {
      return tokenOk ? jsonResponse({ access_token: 'test-access-token', token_type: 'Bearer' }) : jsonResponse({ error: 'invalid_grant' }, false, 401);
    }
    if (parsed.pathname.endsWith('/oauth2/token/revoke')) return jsonResponse({});
    if (parsed.pathname.endsWith('/users/@me/guilds')) {
      if (!guildsOk) return jsonResponse({ error: 'nope' }, false, 503);
      if (Array.isArray(pages)) {
        const index = Number(parsed.searchParams.get('after') || '0') === 0 ? 0 : 1;
        return jsonResponse(pages[index] || []);
      }
      return jsonResponse(member ? [{ id: '111' }, { id: defaultGuildId }] : [{ id: '111' }]);
    }
    throw new Error('unexpected url ' + target);
  };
  return { fetchImpl, calls };
}

function busyRandom(length) {
  return Buffer.alloc(length, 7);
}

test('Discord verifier builds a PKCE authorization URL and checks guild membership', async () => {
  const { fetchImpl, calls } = makeFetch({ member: true });
  const verifier = createDiscordVerifier({
    fetchImpl,
    randomBytesImpl: busyRandom,
    now: () => 1000,
    redirectUri: DISCORD_OAUTH_REDIRECT_URI
  });
  const started = verifier.start();
  assert.match(started.url, /^https:\/\/discord\.com\/oauth2\/authorize\?/);
  const url = new URL(started.url);
  assert.equal(url.searchParams.get('client_id'), DISCORD_OAUTH_CLIENT_ID);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), DISCORD_OAUTH_REDIRECT_URI);
  assert.equal(url.searchParams.get('scope'), 'guilds');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('prompt'), 'consent');
  const state = url.searchParams.get('state');
  const challenge = url.searchParams.get('code_challenge');
  assert.ok(state && state.length >= 20);
  assert.ok(challenge && challenge.length >= 40);

  const result = await verifier.complete({ code: 'oauth-code', state });
  assert.deepEqual(result, { member: true });

  const tokenCall = calls.find(call => call.url.endsWith('/oauth2/token'));
  assert.ok(tokenCall);
  assert.equal(tokenCall.method, 'POST');
  assert.match(tokenCall.headers['Content-Type'], /application\/x-www-form-urlencoded/);
  const tokenBody = new URLSearchParams(tokenCall.body);
  assert.equal(tokenBody.get('client_id'), DISCORD_OAUTH_CLIENT_ID);
  assert.equal(tokenBody.get('grant_type'), 'authorization_code');
  assert.equal(tokenBody.get('code'), 'oauth-code');
  assert.equal(tokenBody.get('redirect_uri'), DISCORD_OAUTH_REDIRECT_URI);
  const codeVerifier = tokenBody.get('code_verifier');
  assert.ok(codeVerifier);
  assert.equal(createHash('sha256').update(codeVerifier).digest('base64url'), challenge);

  const guildCall = calls.find(call => call.url.includes('/users/@me/guilds'));
  assert.equal(guildCall.headers.Authorization, 'Bearer test-access-token');
  const revokeCall = calls.find(call => call.url.endsWith('/oauth2/token/revoke'));
  assert.ok(revokeCall);
  const revokeBody = new URLSearchParams(revokeCall.body);
  assert.equal(revokeBody.get('client_id'), DISCORD_OAUTH_CLIENT_ID);
  assert.equal(revokeBody.get('token'), 'test-access-token');

  await assert.rejects(verifier.complete({ code: 'again', state }), error => error.code === 'invalid_state');
});

test('Discord verifier reports non-members and follows guild pagination', async () => {
  const nonMember = makeFetch({ member: false });
  const verifier = createDiscordVerifier({
    fetchImpl: nonMember.fetchImpl,
    randomBytesImpl: busyRandom,
    now: () => 2000
  });
  const first = new URL(verifier.start().url);
  assert.deepEqual(await verifier.complete({ code: 'code', state: first.searchParams.get('state') }), { member: false });
  assert.ok(nonMember.calls.some(call => call.url.endsWith('/oauth2/token/revoke')));

  const firstPage = Array.from({ length: 200 }, (_, index) => ({ id: String(100000 + index) }));
  const secondPage = [{ id: defaultGuildId }];
  const paged = makeFetch({ pages: [firstPage, secondPage] });
  const pagedVerifier = createDiscordVerifier({
    fetchImpl: paged.fetchImpl,
    randomBytesImpl: busyRandom,
    now: () => 3000
  });
  const second = new URL(pagedVerifier.start().url);
  assert.deepEqual(await pagedVerifier.complete({ code: 'code', state: second.searchParams.get('state') }), { member: true });
  const guildCalls = paged.calls.filter(call => call.url.includes('/users/@me/guilds'));
  assert.equal(guildCalls.length, 2);
  assert.match(guildCalls[1].url, /after=100199/);
});

test('Discord verifier rejects invalid, expired, cancelled and failed OAuth flows', async () => {
  const invalid = createDiscordVerifier({ fetchImpl: makeFetch().fetchImpl, randomBytesImpl: busyRandom });
  await assert.rejects(invalid.complete({ code: 'x', state: 'missing' }), error => error.code === 'invalid_state');
  await assert.rejects(invalid.complete({ error: 'access_denied', state: 'missing' }), error => error.code === 'cancelled');

  let clock = 5000;
  const expiring = createDiscordVerifier({
    fetchImpl: makeFetch().fetchImpl,
    randomBytesImpl: busyRandom,
    now: () => clock
  });
  const expiredState = new URL(expiring.start().url).searchParams.get('state');
  clock += DISCORD_VERIFY_TTL_MS + 1;
  await assert.rejects(expiring.complete({ code: 'x', state: expiredState }), error => error.code === 'expired');

  const cancelling = createDiscordVerifier({ fetchImpl: makeFetch().fetchImpl, randomBytesImpl: busyRandom, now: () => 100 });
  const cancelState = new URL(cancelling.start().url).searchParams.get('state');
  await assert.rejects(cancelling.complete({ error: 'access_denied', state: cancelState }), error => error.code === 'cancelled');

  const missingCode = createDiscordVerifier({ fetchImpl: makeFetch().fetchImpl, randomBytesImpl: busyRandom, now: () => 100 });
  const missingState = new URL(missingCode.start().url).searchParams.get('state');
  await assert.rejects(missingCode.complete({ state: missingState }), error => error.code === 'missing_code');

  const tokenFailure = makeFetch({ tokenOk: false });
  const tokenVerifier = createDiscordVerifier({ fetchImpl: tokenFailure.fetchImpl, randomBytesImpl: busyRandom, now: () => 100 });
  const tokenState = new URL(tokenVerifier.start().url).searchParams.get('state');
  await assert.rejects(tokenVerifier.complete({ code: 'x', state: tokenState }), error => error.code === 'token_failed');
  assert.equal(tokenFailure.calls.some(call => call.url.endsWith('/oauth2/token/revoke')), false);

  const guildFailure = makeFetch({ guildsOk: false });
  const guildVerifier = createDiscordVerifier({ fetchImpl: guildFailure.fetchImpl, randomBytesImpl: busyRandom, now: () => 100 });
  const guildState = new URL(guildVerifier.start().url).searchParams.get('state');
  await assert.rejects(guildVerifier.complete({ code: 'x', state: guildState }), error => error.code === 'guilds_failed');
  assert.equal(guildFailure.calls.filter(call => call.url.endsWith('/oauth2/token/revoke')).length, 1);
});
