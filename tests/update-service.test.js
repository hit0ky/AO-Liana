import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createUpdateService,
  parseVersion,
  compareVersions,
  findWindowsAsset,
  digestFromAsset,
  digestFromReleaseBody,
  releaseNotesFromBody,
  digestFromChecksums,
  htmlToText,
  parseReleaseAtom,
  readReleaseInfo,
  UpdateError
} from '../src/update-service.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function removeDir(pathname) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try { rmSync(pathname, { recursive: true, force: true }); return; }
    catch (error) {
      if (attempt === 19) throw error;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function zipFor(version, extra = {}) {
  const folder = `AO Liana ${version}`;
  return buildZip({
    [`${folder}/AO Liana.exe`]: 'new-exe',
    [`${folder}/app/server.js`]: '// server',
    [`${folder}/runtime/node.exe`]: 'node',
    [`${folder}/app/package.json`]: JSON.stringify({ name: 'ao-liana', version }),
    [`${folder}/new-file.txt`]: 'fresh',
    ...extra
  });
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function startMockFeed(state) {
  const requests = [];
  const serveAsset = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': state.asset.length });
    if (state.delayMs > 0) {
      let offset = 0;
      const timer = setInterval(() => {
        if (res.destroyed) { clearInterval(timer); return; }
        if (offset >= state.asset.length) { clearInterval(timer); res.end(); return; }
        const next = Math.min(state.asset.length, offset + 32768);
        res.write(state.asset.subarray(offset, next));
        offset = next;
      }, state.delayMs);
      req.on('close', () => clearInterval(timer));
    } else {
      res.end(state.asset);
    }
  };
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    if (req.url === '/feed') {
      if (state.feedStatus) {
        res.writeHead(state.feedStatus);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(state.release));
      return;
    }
    if (req.url === '/releases.atom' && state.atom) {
      res.writeHead(200, { 'Content-Type': 'application/atom+xml; charset=utf-8' });
      res.end(state.atom);
      return;
    }
    if (req.url.startsWith('/releases/download/')) {
      if (req.url.endsWith('/SHA256SUMS.txt') && state.sums) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(state.sums);
        return;
      }
      if (state.asset && req.url.endsWith('.zip')) {
        serveAsset(req, res);
        return;
      }
    }
    if (req.url === '/asset.zip' && state.asset) {
      serveAsset(req, res);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    feedUrl: `${base}/feed`,
    assetUrl: `${base}/asset.zip`,
    requests,
    close: () => new Promise(resolve => server.close(resolve))
  };
}

function atomEntry(tag, base, bodyHtml, title = '') {
  const version = tag.replace(/^v/i, '');
  const escaped = String(bodyHtml)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `  <entry>
    <id>tag:github.com,2008:Repository/1/${tag}</id>
    <updated>2026-12-23T20:00:00Z</updated>
    <link rel="alternate" type="text/html" href="${base}/releases/tag/${tag}"/>
    <title>${title || `AO Liana ${version}`}</title>
    <content type="html">${escaped}</content>
  </entry>`;
}

function atomFor(tag, base, bodyHtml, { title = '', extraEntries = '' } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>tag:github.com,2008:Repository/1/releases</id>
  <title>Release notes from AO-Liana</title>
${atomEntry(tag, base, bodyHtml, title)}
${extraEntries}
</feed>`;
}

function releaseFor(tag, assetUrl, { digest = '', size = 0, name = '', draft = false, prerelease = false, body = '', assets = null } = {}) {
  const version = tag.replace(/^v/i, '');
  const assetName = name || `AO-Liana-${version}-Windows-x64.zip`;
  return {
    tag_name: tag,
    name: `AO Liana ${version}`,
    html_url: `https://github.com/hit0ky/AO-Liana/releases/tag/${tag}`,
    published_at: '2026-12-22T10:00:00Z',
    draft,
    prerelease,
    body,
    assets: assets !== null ? assets : [{
      name: assetName,
      size,
      browser_download_url: assetUrl,
      digest: digest ? `sha256:${digest}` : undefined
    }]
  };
}

async function waitFor(predicate, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return false;
}

test('update version helpers and release parsing', () => {
  assert.deepEqual(parseVersion('v2.5.0'), [2, 5, 0]);
  assert.deepEqual(parseVersion(' 2.4.10 '), [2, 4, 10]);
  assert.equal(parseVersion('2.5'), null);
  assert.equal(parseVersion(''), null);
  assert.equal(parseVersion(null), null);
  assert.equal(compareVersions('2.5.0', '2.4.9'), 1);
  assert.equal(compareVersions('v2.4.2', '2.4.2'), 0);
  assert.equal(compareVersions('2.4.1', '2.4.2'), -1);
  assert.equal(compareVersions('bad', '2.4.2'), null);

  const hash = 'a'.repeat(64);
  const release = releaseFor('v2.5.0', 'https://github.com/hit0ky/AO-Liana/releases/download/v2.5.0/AO-Liana-2.5.0-Windows-x64.zip', {
    digest: hash, size: 123
  });
  assert.equal(findWindowsAsset(release, '2.5.0').name, 'AO-Liana-2.5.0-Windows-x64.zip');
  assert.equal(findWindowsAsset({ assets: [{ name: 'AO-Liana-2.5.0-Windows-x64.zip' }] }, '9.9.9').name, 'AO-Liana-2.5.0-Windows-x64.zip');
  assert.equal(findWindowsAsset({ assets: [{ name: 'AO-Liana-2.5.0-Source.zip' }] }, '2.5.0'), null);

  const info = readReleaseInfo(release, '2.4.2');
  assert.equal(info.updateAvailable, true);
  assert.equal(info.eligible, true);
  assert.equal(info.latestVersion, '2.5.0');
  assert.equal(info.asset.sha256, hash);
  assert.equal(info.asset.size, 123);
  assert.match(info.releaseUrl, /^https:\/\/github\.com\//);

  const draft = readReleaseInfo({ ...release, draft: true }, '2.4.2');
  assert.equal(draft.updateAvailable, false);
  assert.equal(draft.eligible, false);
  const prerelease = readReleaseInfo({ ...release, prerelease: true }, '2.4.2');
  assert.equal(prerelease.updateAvailable, false);
  const same = readReleaseInfo(releaseFor('v2.4.2', 'https://github.com/x.zip', { digest: hash }), '2.4.2');
  assert.equal(same.updateAvailable, false);

  assert.equal(digestFromAsset({ digest: `sha256:${hash.toUpperCase()}` }), hash);
  assert.equal(digestFromAsset({ digest: `sha1:${hash}` }), null);
  assert.equal(digestFromReleaseBody(`AO-Liana-2.5.0-Windows-x64.zip — SHA256: ${hash}`, 'AO-Liana-2.5.0-Windows-x64.zip'), hash);
  assert.equal(digestFromReleaseBody('no checksum here', 'AO-Liana-2.5.0-Windows-x64.zip'), null);

  const fromBody = readReleaseInfo(releaseFor('v2.5.0', 'https://github.com/a.zip', {
    digest: '', body: `AO-Liana-2.5.0-Windows-x64.zip SHA-256 ${hash}`
  }), '2.4.2');
  assert.equal(fromBody.asset.sha256, hash);

  assert.deepEqual(releaseNotesFromBody('## AO Liana 2.5.3\n\n### Что нового\n- Первое **изменение**\n- Второе [изменение](https://example.com)\n\n### Установка\n- Не попадёт'), ['Первое изменение', 'Второе изменение']);
  assert.deepEqual(releaseNotesFromBody('### What’s new\n1. English note\n2. Second note\n### Install\n- skip', 1), ['English note']);
  assert.deepEqual(releaseNotesFromBody('', 3), []);
  assert.deepEqual(releaseNotesFromBody(null), []);
  const noted = readReleaseInfo(releaseFor('v2.5.0', 'https://github.com/a.zip', {
    digest: hash, body: '### Что нового\n- Короткое изменение\n### Установка\n- Не попадёт'
  }), '2.4.2');
  assert.deepEqual(noted.releaseNotes, ['Короткое изменение']);
  assert.deepEqual(info.releaseNotes, []);

  assert.throws(() => readReleaseInfo({ tag_name: 'oops' }, '2.4.2'), error => error instanceof UpdateError && error.code === 'update-check-failed');
  assert.throws(() => readReleaseInfo(null, '2.4.2'), error => error instanceof UpdateError && error.code === 'update-check-failed');
});

test('update service checks, downloads, verifies, extracts and applies an update', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-update-flow-'));
  const installRoot = path.join(dir, 'install');
  const appDir = path.join(installRoot, 'app');
  const updatesDir = path.join(dir, 'updates');
  mkdirSync(appDir, { recursive: true });
  const zip = zipFor('2.5.0');
  const hash = sha256(zip);
  const state = { asset: zip, release: null };
  const feed = await startMockFeed(state);
  state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: hash, size: zip.length, body: '### Что нового\n- Новый экран обновления\n- Переводы' });
  const signals = [];
  try {
    const service = createUpdateService({
      appDir, installRoot, updatesDir, desktopMode: true,
      feedUrl: feed.feedUrl, currentVersion: '2.4.2',
      onSignal: signal => signals.push(signal)
    });
    const initial = service.state();
    assert.equal(initial.status, 'idle');
    assert.equal(initial.desktop, true);
    assert.equal(initial.currentVersion, '2.4.2');
    assert.equal(initial.ready, false);
    assert.equal(initial.installError, '');
    assert.deepEqual(initial.releaseNotes, []);

    const available = await service.check({ force: true });
    assert.equal(available.status, 'available');
    assert.equal(available.updateAvailable, true);
    assert.equal(available.latestVersion, '2.5.0');
    assert.equal(available.assetName, 'AO-Liana-2.5.0-Windows-x64.zip');
    assert.equal(available.assetSize, zip.length);
    assert.match(available.releaseUrl, /releases\/tag\/v2\.5\.0/);
    assert.deepEqual(available.releaseNotes, ['Новый экран обновления', 'Переводы']);
    const feedCalls = feed.requests.filter(url => url === '/feed').length;
    assert.equal(feedCalls, 1);

    const cached = await service.check({ force: false });
    assert.equal(cached.status, 'available');
    assert.equal(feed.requests.filter(url => url === '/feed').length, 1);

    const started = service.prepare();
    assert.ok(['downloading', 'verifying', 'extracting', 'ready'].includes(started.status));
    assert.ok(await waitFor(() => service.state().status === 'ready'), 'update was not prepared');
    const ready = service.state();
    assert.equal(ready.ready, true);
    assert.equal(ready.progress, 100);
    assert.equal(ready.downloaded, zip.length);
    assert.ok(ready.stagingPath.includes(path.join(updatesDir, '2.5.0', 'extract')));
    assert.ok(existsSync(path.join(ready.stagingPath, 'AO Liana.exe')));
    assert.equal(readFileSync(path.join(ready.stagingPath, 'new-file.txt'), 'utf8'), 'fresh');

    const again = service.prepare();
    assert.equal(again.status, 'ready');
    assert.equal(signals.length, 0);

    const applied = service.apply();
    assert.equal(applied.status, 'installing');
    assert.equal(signals.length, 1);
    assert.match(signals[0], /^install:/);
    const decoded = Buffer.from(signals[0].slice('install:'.length), 'base64').toString('utf8');
    assert.equal(decoded, ready.stagingPath);
    const scriptPath = path.join(updatesDir, 'apply-update.ps1');
    assert.ok(existsSync(scriptPath));
    assert.match(readFileSync(scriptPath, 'utf8'), /robocopy/i);
  } finally {
    await feed.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('update service cancels preparation, cleans staged files and allows retry', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-update-cancel-'));
  const installRoot = path.join(dir, 'install');
  const appDir = path.join(installRoot, 'app');
  const updatesDir = path.join(dir, 'updates');
  mkdirSync(appDir, { recursive: true });
  const zip = zipFor('2.5.0', { 'padding.bin': Buffer.alloc(512 * 1024, 7) });
  const hash = sha256(zip);
  const state = { asset: zip, release: null, delayMs: 30 };
  const feed = await startMockFeed(state);
  state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: hash, size: zip.length });
  try {
    const service = createUpdateService({
      appDir, installRoot, updatesDir, desktopMode: true,
      feedUrl: feed.feedUrl, currentVersion: '2.4.2'
    });
    assert.equal((await service.check({ force: true })).status, 'available');
    service.prepare();
    assert.ok(await waitFor(() => service.state().downloaded > 0), 'download did not start');
    assert.equal(service.state().status, 'downloading');

    const cancelled = await service.cancel();
    assert.equal(cancelled.status, 'available');
    assert.equal(cancelled.ready, false);
    assert.equal(cancelled.downloaded, 0);
    assert.equal(cancelled.progress, 0);
    assert.equal(cancelled.stagingPath, '');
    assert.equal(cancelled.error, '');
    assert.equal(existsSync(path.join(updatesDir, '2.5.0')), false);

    state.delayMs = 0;
    const retried = service.prepare();
    assert.ok(['downloading', 'verifying', 'extracting', 'ready'].includes(retried.status));
    assert.ok(await waitFor(() => service.state().status === 'ready'), 'retry after cancel did not finish');
    assert.equal(existsSync(path.join(service.state().stagingPath, 'AO Liana.exe')), true);

    const discarded = await service.cancel();
    assert.equal(discarded.status, 'available');
    assert.equal(discarded.ready, false);
    assert.equal(discarded.stagingPath, '');
    assert.equal(existsSync(path.join(updatesDir, '2.5.0')), false);
  } finally {
    await feed.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('update service reports validation, checksum, archive and desktop errors', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-update-errors-'));
  const installRoot = path.join(dir, 'install');
  const appDir = path.join(installRoot, 'app');
  const updatesDir = path.join(dir, 'updates');
  mkdirSync(appDir, { recursive: true });
  const zip = zipFor('2.5.0');
  const hash = sha256(zip);
  const state = { asset: zip, release: null };
  const feed = await startMockFeed(state);
  const make = (extra = {}) => createUpdateService({
    appDir, installRoot, updatesDir, desktopMode: true,
    feedUrl: feed.feedUrl, currentVersion: '2.4.2', ...extra
  });
  try {
    const fresh = make();
    assert.equal(fresh.prepare().error, 'update-not-found');
    assert.equal(fresh.apply().error, 'update-not-ready');

    state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: hash, size: zip.length });
    const desktopOnly = make({ desktopMode: false });
    assert.equal((await desktopOnly.check({ force: true })).status, 'available');
    assert.equal(desktopOnly.prepare().error, 'update-desktop-only');
    assert.equal(desktopOnly.apply().error, 'update-desktop-only');

    const badChecksum = make();
    state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: '0'.repeat(64), size: zip.length });
    assert.equal((await badChecksum.check({ force: true })).status, 'available');
    badChecksum.prepare();
    assert.ok(await waitFor(() => badChecksum.state().status === 'error'));
    assert.equal(badChecksum.state().error, 'update-checksum-mismatch');
    assert.equal(badChecksum.state().stagingPath, '');
    assert.equal(existsSync(path.join(updatesDir, '2.5.0')), false);

    const noChecksum = make();
    state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: '', size: zip.length, body: 'no checksum' });
    assert.equal((await noChecksum.check({ force: true })).status, 'available');
    noChecksum.prepare();
    assert.ok(await waitFor(() => noChecksum.state().status === 'error'));
    assert.equal(noChecksum.state().error, 'update-no-checksum');

    const noAsset = make();
    state.release = releaseFor('v2.5.0', feed.assetUrl, { assets: [] });
    const noAssetState = await noAsset.check({ force: true });
    assert.equal(noAssetState.status, 'available');
    assert.equal(noAssetState.updateAvailable, true);
    assert.equal(noAssetState.assetName, '');
    noAsset.prepare();
    assert.ok(await waitFor(() => noAsset.state().status === 'error'));
    assert.equal(noAsset.state().error, 'update-archive-missing');

    const wrongVersionZip = zipFor('2.4.9');
    const wrongVersion = make();
    state.asset = wrongVersionZip;
    state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: sha256(wrongVersionZip), size: wrongVersionZip.length });
    assert.equal((await wrongVersion.check({ force: true })).status, 'available');
    wrongVersion.prepare();
    assert.ok(await waitFor(() => wrongVersion.state().status === 'error'));
    assert.equal(wrongVersion.state().error, 'update-archive-invalid');

    const prerelease = make();
    state.asset = zip;
    state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: hash, size: zip.length, prerelease: true });
    const pre = await prerelease.check({ force: true });
    assert.equal(pre.status, 'up-to-date');
    assert.equal(pre.updateAvailable, false);
    assert.equal(pre.latestVersion, '2.4.2');

    const offline = make({ feedUrl: 'http://127.0.0.1:1/feed', allowHttp: true });
    const failed = await offline.check({ force: true });
    assert.equal(failed.status, 'error');
    assert.equal(failed.error, 'update-check-failed');
  } finally {
    await feed.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('release atom feed and checksum parsing', () => {
  const hash = 'b'.repeat(64);
  assert.equal(digestFromChecksums(`${hash}  AO-Liana-2.5.0-Windows-x64.zip\n`, 'AO-Liana-2.5.0-Windows-x64.zip'), hash);
  assert.equal(digestFromChecksums(`${hash} *AO-Liana-2.5.0-Windows-x64.zip\r\n`, 'AO-Liana-2.5.0-Windows-x64.zip'), hash);
  assert.equal(digestFromChecksums(`${hash}  other.zip`, 'AO-Liana-2.5.0-Windows-x64.zip'), null);
  assert.equal(digestFromChecksums('bad', 'AO-Liana-2.5.0-Windows-x64.zip'), null);
  assert.equal(htmlToText('<h3>What&#39;s new</h3><ul><li>One &amp; two</li></ul>'), "### What's new\n\n- One & two");
  const atom = atomFor('v2.5.0', 'https://github.com/hit0ky/AO-Liana', "<h3>What's new</h3><ul><li>Fallback note</li></ul>");
  const entry = parseReleaseAtom(atom);
  assert.equal(entry.tag, 'v2.5.0');
  assert.equal(entry.version, '2.5.0');
  assert.equal(entry.title, 'AO Liana 2.5.0');
  assert.match(entry.href, /releases\/tag\/v2\.5\.0$/);
  assert.deepEqual(releaseNotesFromBody(htmlToText(entry.content)), ['Fallback note']);
  assert.throws(() => parseReleaseAtom('<feed></feed>'), /Atom/);
});

test('update service falls back to release Atom feed when GitHub API is rate limited', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-update-fallback-'));
  const installRoot = path.join(dir, 'install');
  const appDir = path.join(installRoot, 'app');
  const updatesDir = path.join(dir, 'updates');
  mkdirSync(appDir, { recursive: true });
  const zip = zipFor('2.5.0');
  const hash = sha256(zip);
  const assetName = 'AO-Liana-2.5.0-Windows-x64.zip';
  const state = { asset: zip, release: null, feedStatus: 403 };
  const feed = await startMockFeed(state);
  const assetPath = `/releases/download/v2.5.0/${assetName}`;
  state.sums = `${hash}  ${assetName}\n`;
  state.atom = atomFor('v2.5.0', feed.base, `<h3>What's new</h3><ul><li>Fallback update source</li></ul><p>${assetName}: ${hash}</p>`, {
    extraEntries: atomEntry('v2.5.1', feed.base, '<p>AO Liana 2.5.1</p>')
  });
  try {
    const service = createUpdateService({
      appDir, installRoot, updatesDir, desktopMode: true,
      feedUrl: feed.feedUrl, fallbackUrl: `${feed.base}/releases.atom`, currentVersion: '2.4.2'
    });
    const available = await service.check({ force: true });
    assert.equal(available.status, 'available');
    assert.equal(available.updateAvailable, true);
    assert.equal(available.latestVersion, '2.5.0');
    assert.equal(available.assetName, assetName);
    assert.equal(available.error, '');
    assert.match(available.releaseUrl, /releases\/tag\/v2\.5\.0/);
    assert.deepEqual(available.releaseNotes, ['Fallback update source']);
    assert.equal(feed.requests.includes('/releases.atom'), true);
    assert.equal(feed.requests.includes('/releases/download/v2.5.0/SHA256SUMS.txt'), true);
    assert.equal(feed.requests.includes(assetPath), false);

    service.prepare();
    assert.ok(await waitFor(() => service.state().status === 'ready'), 'fallback download did not finish');
    assert.equal(service.state().downloaded, zip.length);
    assert.equal(existsSync(path.join(service.state().stagingPath, 'AO Liana.exe')), true);
    assert.equal(feed.requests.includes(assetPath), true);
  } finally {
    await feed.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('update installer script replaces files, restarts the app and reports failures', async () => {
  const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  const hostExe = path.join(systemRoot, 'System32', 'hostname.exe');
  const powershell = existsSync(path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'))
    ? path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : 'powershell.exe';
  const scriptPath = path.join(root, 'src', 'update-install.ps1');
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-installer-'));
  try {
    const updatesDir = path.join(dir, 'updates');
    const versionDir = path.join(updatesDir, '2.5.0');
    const staging = path.join(versionDir, 'extract', 'AO Liana 2.5.0');
    const target = path.join(dir, 'install');
    mkdirSync(path.join(staging, 'app'), { recursive: true });
    mkdirSync(path.join(staging, 'runtime'), { recursive: true });
    mkdirSync(target, { recursive: true });
    if (existsSync(hostExe)) copyFileSync(hostExe, path.join(staging, 'AO Liana.exe'));
    else writeFileSync(path.join(staging, 'AO Liana.exe'), 'exe');
    writeFileSync(path.join(staging, 'app', 'server.js'), '// new server');
    writeFileSync(path.join(staging, 'runtime', 'node.exe'), 'node');
    writeFileSync(path.join(staging, 'new-file.txt'), 'fresh');
    writeFileSync(path.join(target, 'old-file.txt'), 'keep');
    const logPath = path.join(updatesDir, 'install.log');
    const errorPath = path.join(updatesDir, 'install-error.txt');

    const success = spawnSync(powershell, [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
      '-File', scriptPath,
      '-WaitPid', '2147483647',
      '-Source', staging,
      '-Target', target,
      '-ExeName', 'AO Liana.exe',
      '-LogPath', logPath,
      '-ErrorPath', errorPath
    ], { encoding: 'utf8', timeout: 60000 });
    assert.equal(success.status, 0, success.stderr || success.stdout);
    assert.equal(readFileSync(path.join(target, 'new-file.txt'), 'utf8'), 'fresh');
    assert.equal(readFileSync(path.join(target, 'app', 'server.js'), 'utf8'), '// new server');
    assert.equal(readFileSync(path.join(target, 'old-file.txt'), 'utf8'), 'keep');
    assert.equal(existsSync(versionDir), false);
    assert.equal(existsSync(errorPath), false);
    assert.match(readFileSync(logPath, 'utf8'), /update installed/);

    const failDir = mkdtempSync(path.join(tmpdir(), 'ao-liana-installer-fail-'));
    try {
      const failUpdates = path.join(failDir, 'updates');
      const failStaging = path.join(failUpdates, '2.5.0', 'extract', 'AO Liana 2.5.0');
      const failTarget = path.join(failDir, 'install');
      mkdirSync(failStaging, { recursive: true });
      mkdirSync(failTarget, { recursive: true });
      if (existsSync(hostExe)) copyFileSync(hostExe, path.join(failTarget, 'AO Liana.exe'));
      writeFileSync(path.join(failTarget, 'old-file.txt'), 'stays');
      const failLog = path.join(failUpdates, 'install.log');
      const failError = path.join(failUpdates, 'install-error.txt');
      const failure = spawnSync(powershell, [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
        '-File', scriptPath,
        '-WaitPid', '2147483647',
        '-Source', failStaging,
        '-Target', failTarget,
        '-ExeName', 'AO Liana.exe',
        '-LogPath', failLog,
        '-ErrorPath', failError
      ], { encoding: 'utf8', timeout: 60000 });
      assert.equal(failure.status, 1);
      assert.match(readFileSync(failError, 'utf8'), /Staged application was not found/);
      assert.match(readFileSync(failLog, 'utf8'), /update failed/);
      assert.equal(readFileSync(path.join(failTarget, 'old-file.txt'), 'utf8'), 'stays');
    } finally {
      await new Promise(resolve => setTimeout(resolve, 300));
      await removeDir(failDir);
    }
  } finally {
    await new Promise(resolve => setTimeout(resolve, 300));
    await removeDir(dir);
  }
});

test('update API checks, prepares and emits the install signal', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-update-api-'));
  const installRoot = path.join(dir, 'install');
  const appDir = path.join(installRoot, 'app');
  const updatesDir = path.join(dir, 'updates');
  mkdirSync(appDir, { recursive: true });
  const zip = zipFor('2.5.0', { 'padding.bin': Buffer.alloc(512 * 1024, 5) });
  const hash = sha256(zip);
  const state = { asset: zip, release: null, delayMs: 30 };
  const feed = await startMockFeed(state);
  state.release = releaseFor('v2.5.0', feed.assetUrl, { digest: hash, size: zip.length });
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      AO_LIANA_DESKTOP: '1',
      AO_LIANA_DESKTOP_CONFIG: path.join(dir, 'desktop.json'),
      AO_LIANA_UPDATES_DIR: updatesDir,
      AO_LIANA_INSTALL_ROOT: installRoot,
      AO_LIANA_UPDATE_FEED: feed.feedUrl,
      AO_LIANA_VERSION: '2.4.2'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += String(chunk); });
  child.stderr.on('data', chunk => { stderr += String(chunk); });
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server did not start: ' + stderr)), 8000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Server exited: ' + code + ' ' + stderr)); });
      const onData = chunk => {
        const match = String(chunk + stdout).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      };
      child.stdout.on('data', onData);
      onData('');
    });
    const post = (url, body, headers = {}) => fetch(address + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body || {})
    });

    const initial = await (await fetch(address + '/api/update/state')).json();
    assert.equal(initial.status, 'idle');
    assert.equal(initial.desktop, true);
    assert.equal(initial.currentVersion, '2.4.2');

    const checked = await (await post('/api/update/check', { force: true })).json();
    assert.equal(checked.status, 'available');
    assert.equal(checked.updateAvailable, true);
    assert.equal(checked.latestVersion, '2.5.0');

    const started = await (await post('/api/update/prepare', {})).json();
    assert.ok(['downloading', 'verifying', 'extracting', 'ready'].includes(started.status));
    let downloading = null;
    assert.ok(await waitFor(async () => {
      downloading = await (await fetch(address + '/api/update/state')).json();
      return downloading.status === 'downloading' && downloading.downloaded > 0;
    }, 5000), 'download did not start: ' + JSON.stringify(downloading));
    const cancelled = await (await post('/api/update/cancel', {})).json();
    assert.equal(cancelled.status, 'available');
    assert.equal(cancelled.downloaded, 0);
    assert.equal(cancelled.stagingPath, '');
    assert.equal(existsSync(path.join(updatesDir, '2.5.0')), false);
    assert.equal((await fetch(address + '/api/update/cancel')).status, 404);

    state.delayMs = 0;
    const restarted = await (await post('/api/update/prepare', {})).json();
    assert.ok(['downloading', 'verifying', 'extracting', 'ready'].includes(restarted.status));
    let ready = null;
    assert.ok(await waitFor(async () => {
      ready = await (await fetch(address + '/api/update/state')).json();
      return ready.status === 'ready';
    }, 20000), 'update was not ready: ' + JSON.stringify(ready));
    assert.equal(ready.ready, true);
    assert.ok(existsSync(path.join(ready.stagingPath, 'AO Liana.exe')));

    const applied = await (await post('/api/update/apply', {})).json();
    assert.equal(applied.status, 'installing');
    let signal = '';
    assert.ok(await waitFor(() => {
      const match = stdout.match(/AO-UPDATE:install:([A-Za-z0-9+/=]+)/);
      if (match) signal = match[1];
      return Boolean(signal);
    }, 5000), 'install signal was not emitted: ' + stdout);
    assert.equal(Buffer.from(signal, 'base64').toString('utf8'), ready.stagingPath);

    assert.equal((await fetch(address + '/api/update/state', { method: 'PUT' })).status, 405);
    assert.equal((await post('/api/update/check', {}, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post('/api/update/cancel', {}, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await fetch(address + '/api/update/unknown')).status, 404);
    assert.equal((await fetch(address + '/api/update/check', { method: 'GET' })).status, 404);
    assert.equal((await fetch(address + '/update-service.js')).status, 404);
    assert.equal((await fetch(address + '/update-install.ps1')).status, 404);
  } finally {
    if (child.exitCode === null) {
      await new Promise(resolve => {
        child.once('exit', resolve);
        child.kill();
      });
    }
    await feed.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
