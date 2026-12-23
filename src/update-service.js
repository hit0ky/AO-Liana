import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

export const UPDATE_REPOSITORY = 'hit0ky/AO-Liana';
export const DEFAULT_FEED_URL = 'https://api.github.com/repos/hit0ky/AO-Liana/releases/latest';
export const DEFAULT_FALLBACK_URL = 'https://github.com/hit0ky/AO-Liana/releases.atom';
// Legacy folder name from earlier AO Liana builds; updates stay there so existing installs keep working.
export const LEGACY_DATA_DIR = 'AvalonAtlas';
export const UPDATE_CACHE_MS = 10 * 60 * 1000;
export const MAX_UPDATE_BYTES = 300 * 1024 * 1024;
export const WINDOWS_ASSET_PATTERN = /^AO-Liana-.+-Windows-x64\.zip$/i;

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const CHECK_TIMEOUT_MS = 15000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const EXTRACT_TIMEOUT_MS = 120000;
const APP_EXE = 'AO Liana.exe';

const TEXT = {
  'update-check-failed': 'Не удалось проверить обновления',
  'update-download-failed': 'Не удалось скачать обновление',
  'update-checksum-mismatch': 'Контрольная сумма обновления не совпала',
  'update-extract-failed': 'Не удалось распаковать обновление',
  'update-archive-missing': 'В релизе не найден установочный архив',
  'update-archive-invalid': 'Архив обновления повреждён или не соответствует версии',
  'update-no-checksum': 'В релизе не указана контрольная сумма',
  'update-not-writable': 'Недостаточно прав для установки обновления',
  'update-apply-failed': 'Не удалось запустить установку обновления',
  'update-not-ready': 'Обновление ещё не готово к установке',
  'update-not-found': 'Обновление не найдено',
  'update-desktop-only': 'Установка обновлений доступна только в настольной версии AO Liana.'
};

export class UpdateError extends Error {
  constructor(code, detail = '') {
    super(detail || TEXT[code] || code);
    this.name = 'UpdateError';
    this.code = code;
    this.detail = detail || '';
  }
}

export function parseVersion(value) {
  const match = String(value ?? '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/i);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a, b) {
  const left = Array.isArray(a) ? a : parseVersion(a);
  const right = Array.isArray(b) ? b : parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

export function findWindowsAsset(release, version) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const exact = `AO-Liana-${version}-Windows-x64.zip`;
  return assets.find(asset => asset && asset.name === exact) ||
    assets.find(asset => asset && WINDOWS_ASSET_PATTERN.test(String(asset.name || ''))) ||
    null;
}

export function digestFromAsset(asset) {
  const digest = typeof asset?.digest === 'string' ? asset.digest.trim() : '';
  const match = digest.match(/^sha256:([a-f0-9]{64})$/i);
  return match ? match[1].toLowerCase() : null;
}

export function digestFromReleaseBody(body, assetName) {
  if (typeof body !== 'string' || !body || !assetName) return null;
  const escaped = String(assetName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = body.match(new RegExp(escaped + '[^\\n\\r]*?\\b([a-fA-F0-9]{64})\\b'));
  return match ? match[1].toLowerCase() : null;
}

export function releaseNotesFromBody(body, limit = 6) {
  if (typeof body !== 'string' || !body) return [];
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const section = [];
  let inNotes = false;
  for (const raw of lines) {
    const line = raw.trim();
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (heading) {
      const title = heading[1].replace(/[*_`~]/g, '').trim().toLowerCase();
      if (/(что нового|what[’']?s new|changelog|neuigkeiten|novedades|изменения)/i.test(title)) {
        inNotes = true;
        continue;
      }
      if (inNotes) break;
      continue;
    }
    if (inNotes && line) section.push(line);
  }
  const bullets = section.length
    ? section
    : lines.filter(line => /^\s*(?:[-*+]|\d+[.)])\s+/.test(line)).map(line => line.trim());
  const notes = [];
  for (const item of bullets) {
    const text = item
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 240);
    if (!text || /^AO-Liana-\S+\.zip\b/i.test(text) || /^SHA-256\b/i.test(text)) continue;
    notes.push(text);
    if (notes.length >= limit) break;
  }
  return notes;
}

export function digestFromChecksums(text, assetName) {
  if (typeof text !== 'string' || !assetName) return null;
  const target = String(assetName).trim();
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const match = raw.trim().match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (!match) continue;
    const name = match[2].trim().replace(/^\.?\//, '');
    if (name === target || path.posix.basename(name) === target) return match[1].toLowerCase();
  }
  return null;
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => codepoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => codepoint(Number(dec)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function codepoint(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff ? String.fromCodePoint(value) : '';
}

export function htmlToText(html) {
  return decodeEntities(String(html || '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6]\b[^>]*>/gi, '\n### ')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|ul|ol|tr|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function releaseAtomEntries(xml) {
  if (typeof xml !== 'string' || !/<feed\b/i.test(xml)) throw new UpdateError('update-check-failed', 'Некорректный Atom-фид');
  const entries = [];
  const entryPattern = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryPattern.exec(xml))) {
    const block = match[1];
    const link = block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) ||
      block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["']/i) ||
      block.match(/<link\b[^>]*href=["']([^"']+)["']/i);
    const href = link ? decodeEntities(link[1]) : '';
    const tagMatch = href.match(/\/releases\/tag\/([^/?#]+)/i);
    if (!tagMatch) continue;
    let tag;
    try { tag = decodeURIComponent(tagMatch[1]); } catch { tag = tagMatch[1]; }
    const version = tag.replace(/^v/i, '');
    if (!parseVersion(version)) continue;
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const contentMatch = block.match(/<content\b[^>]*>([\s\S]*?)<\/content>/i);
    const updatedMatch = block.match(/<(?:updated|published)>([^<]+)<\/(?:updated|published)>/i);
    entries.push({
      tag,
      version,
      title: titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : tag,
      href,
      content: contentMatch ? decodeEntities(contentMatch[1]) : '',
      updated: updatedMatch ? updatedMatch[1].trim() : ''
    });
  }
  if (!entries.length) throw new UpdateError('update-check-failed', 'В Atom-фиде нет релизов');
  entries.sort((a, b) => compareVersions(b.version, a.version) || 0);
  return entries;
}

export function parseReleaseAtom(xml) {
  return releaseAtomEntries(xml)[0];
}

function releasesBase(fallbackUrl) {
  const url = new URL(fallbackUrl);
  const prefix = url.pathname.replace(/\/releases\.atom$/i, '').replace(/\/+$/, '');
  return `${url.origin}${prefix}`;
}

export function readReleaseInfo(release, currentVersion) {
  if (!release || typeof release !== 'object' || Array.isArray(release)) throw new UpdateError('update-check-failed', 'Некорректный ответ GitHub');
  const current = parseVersion(currentVersion);
  if (!current) throw new UpdateError('update-check-failed', 'Некорректная текущая версия');
  const tag = typeof release.tag_name === 'string' ? release.tag_name.trim() : '';
  const version = tag.replace(/^v/i, '');
  const parsed = parseVersion(version);
  if (!parsed || !tag) throw new UpdateError('update-check-failed', 'Некорректный тег релиза');
  const asset = findWindowsAsset(release, version);
  const eligible = release.draft !== true && release.prerelease !== true;
  const newer = eligible && compareVersions(parsed, current) > 0;
  const sha256 = asset ? (digestFromAsset(asset) || digestFromReleaseBody(release.body, asset.name)) : null;
  const htmlUrl = typeof release.html_url === 'string' && /^https:\/\/github\.com\//i.test(release.html_url)
    ? release.html_url
    : `https://github.com/${UPDATE_REPOSITORY}/releases/tag/${encodeURIComponent(tag)}`;
  return {
    updateAvailable: Boolean(newer),
    eligible,
    currentVersion,
    latestVersion: version,
    tagName: tag,
    releaseName: typeof release.name === 'string' && release.name.trim() ? release.name.trim() : tag,
    releaseUrl: htmlUrl,
    releaseNotes: releaseNotesFromBody(release.body),
    publishedAt: typeof release.published_at === 'string' ? release.published_at : '',
    asset: asset ? {
      name: String(asset.name),
      size: Number(asset.size) > 0 ? Number(asset.size) : 0,
      url: typeof asset.browser_download_url === 'string' ? asset.browser_download_url : '',
      sha256
    } : null
  };
}

function isLocalHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(url.hostname);
  } catch { return false; }
}

function allowedUrl(value, allowHttp) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.toString();
    if (allowHttp && isLocalHttpUrl(url.toString())) return url.toString();
  } catch { }
  return '';
}

function abortError() {
  const error = new Error('Операция отменена');
  error.name = 'AbortError';
  error.code = 'update-cancelled';
  return error;
}

export async function hashFile(filePath, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      callback(value);
    };
    const onAbort = () => {
      stream.destroy();
      finish(reject, abortError());
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    stream.on('error', error => finish(reject, signal?.aborted ? abortError() : error));
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => finish(resolve, hash.digest('hex')));
  });
}

function powershellPath() {
  const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  const full = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return existsSync(full) ? full : 'powershell.exe';
}

function quotePowerShell(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

async function removeTree(target) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try { await rm(target, { recursive: true, force: true }); return; } catch (error) {
      if (attempt === 9) throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
}

function extractArchive(zipPath, destination, signal, onChild) {
  const script = "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; " +
    "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
    'if (Test-Path -LiteralPath ' + quotePowerShell(destination) + ') { Remove-Item -LiteralPath ' + quotePowerShell(destination) + ' -Recurse -Force }; ' +
    '[System.IO.Compression.ZipFile]::ExtractToDirectory(' + quotePowerShell(zipPath) + ', ' + quotePowerShell(destination) + ')';
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    let child;
    try {
      child = spawn(powershellPath(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe']
      });
    } catch (error) { reject(error); return; }
    if (onChild) onChild(child);
    let stderr = '';
    let settled = false;
    let timer = null;
    let abortTimer = null;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (abortTimer) clearTimeout(abortTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (onChild) onChild(null);
      callback(value);
    };
    const onAbort = () => {
      try { child.kill(); } catch { }
      abortTimer = setTimeout(() => finish(reject, abortError()), 2000);
      if (abortTimer.unref) abortTimer.unref();
    };
    child.stderr.on('data', chunk => { stderr += String(chunk); });
    timer = setTimeout(() => {
      try { child.kill(); } catch { }
      finish(reject, new UpdateError('update-extract-failed', 'PowerShell timed out'));
    }, EXTRACT_TIMEOUT_MS);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    child.once('error', error => finish(reject, signal?.aborted ? abortError() : error));
    child.once('exit', code => {
      if (signal?.aborted) finish(reject, abortError());
      else if (code === 0) finish(resolve);
      else finish(reject, new UpdateError('update-extract-failed', stderr.trim().slice(0, 500) || `PowerShell exit ${code}`));
    });
  });
}

async function locateStagedRoot(extractDir, expectedVersion) {
  let rootDir = '';
  if (existsSync(path.join(extractDir, APP_EXE))) rootDir = extractDir;
  else {
    const entries = await readdir(extractDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(extractDir, entry.name);
      if (existsSync(path.join(candidate, APP_EXE))) { rootDir = candidate; break; }
    }
  }
  if (!rootDir) throw new UpdateError('update-archive-invalid', 'В архиве нет AO Liana.exe');
  const required = [APP_EXE, path.join('app', 'server.js'), path.join('runtime', 'node.exe'), path.join('app', 'package.json')];
  for (const rel of required) {
    if (!existsSync(path.join(rootDir, rel))) throw new UpdateError('update-archive-invalid', 'В архиве нет файла ' + rel);
  }
  let pkg;
  try { pkg = JSON.parse(await readFile(path.join(rootDir, 'app', 'package.json'), 'utf8')); }
  catch { throw new UpdateError('update-archive-invalid', 'Не удалось прочитать package.json из архива'); }
  if (expectedVersion && pkg.version !== expectedVersion) {
    throw new UpdateError('update-archive-invalid', `Версия архива ${pkg.version} не совпадает с ${expectedVersion}`);
  }
  return rootDir;
}

function readInstallError(updatesDir) {
  try {
    const value = readFileSync(path.join(updatesDir, 'install-error.txt'), 'utf8').trim();
    return value.slice(0, 500);
  } catch { return ''; }
}

function ensureWritableSync(directory) {
  const probe = path.join(directory, `.ao-liana-write-test-${process.pid}`);
  try {
    writeFileSync(probe, 'ok');
    rmSync(probe, { force: true });
  } catch {
    try { rmSync(probe, { force: true }); } catch { }
    throw new UpdateError('update-not-writable');
  }
}

export function createUpdateService(options = {}) {
  const appDir = options.appDir || moduleDir;
  const installRoot = options.installRoot || path.dirname(appDir);
  const localDataDir = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || moduleDir, 'AppData', 'Local');
  const updatesDir = options.updatesDir || path.join(localDataDir, LEGACY_DATA_DIR, 'updates');
  const desktopMode = options.desktopMode === true;
  const onSignal = typeof options.onSignal === 'function' ? options.onSignal : () => {};
  const feedUrl = options.feedUrl || DEFAULT_FEED_URL;
  const fallbackUrl = options.fallbackUrl !== undefined
    ? String(options.fallbackUrl || '')
    : (feedUrl === DEFAULT_FEED_URL ? DEFAULT_FALLBACK_URL : '');
  const allowHttp = options.allowHttp === true || isLocalHttpUrl(feedUrl) || isLocalHttpUrl(fallbackUrl);
  let currentVersion = options.currentVersion;
  if (!currentVersion) {
    try { currentVersion = JSON.parse(readFileSync(path.join(appDir, 'package.json'), 'utf8')).version; }
    catch { currentVersion = '0.0.0'; }
  }
  currentVersion = String(currentVersion || '0.0.0');
  const userAgent = `AO-Liana/${currentVersion}`;

  async function fetchFallbackRelease() {
    let response;
    try {
      response = await fetch(fallbackUrl, {
        headers: { Accept: 'application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1', 'User-Agent': userAgent },
        redirect: 'follow',
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
      });
    } catch (error) {
      throw new UpdateError('update-check-failed', error?.message || 'резервный источник недоступен');
    }
    if (!response.ok) throw new UpdateError('update-check-failed', `Atom ${response.status}`);
    let xml;
    try { xml = await response.text(); }
    catch { throw new UpdateError('update-check-failed', 'Не удалось прочитать Atom-фид'); }
    const entries = releaseAtomEntries(xml);
    const base = releasesBase(fallbackUrl);
    for (const entry of entries) {
      const assetName = `AO-Liana-${entry.version}-Windows-x64.zip`;
      const downloadBase = `${base}/releases/download/${encodeURIComponent(entry.tag)}`;
      const body = htmlToText(entry.content);
      let sha256 = null;
      try {
        const sums = await fetch(`${downloadBase}/SHA256SUMS.txt`, {
          headers: { Accept: 'text/plain', 'User-Agent': userAgent },
          redirect: 'follow',
          signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
        });
        if (sums.ok) sha256 = digestFromChecksums(await sums.text(), assetName);
      } catch { }
      if (!sha256) sha256 = digestFromReleaseBody(body, assetName);
      if (!sha256) continue;
      return {
        tag_name: entry.tag,
        name: entry.title || entry.tag,
        html_url: entry.href || `${base}/releases/tag/${encodeURIComponent(entry.tag)}`,
        published_at: entry.updated,
        draft: false,
        prerelease: false,
        body,
        assets: [{
          name: assetName,
          size: 0,
          browser_download_url: `${downloadBase}/${encodeURIComponent(assetName)}`,
          digest: `sha256:${sha256}`
        }]
      };
    }
    throw new UpdateError('update-check-failed', 'В Atom-фиде нет опубликованных релизов с контрольной суммой');
  }

  const state = {
    status: 'idle',
    updateAvailable: false,
    latestVersion: '',
    releaseName: '',
    releaseUrl: '',
    releaseNotes: [],
    publishedAt: '',
    assetName: '',
    assetSize: 0,
    downloaded: 0,
    progress: 0,
    error: '',
    errorDetail: '',
    checkedAt: 0,
    stagingPath: '',
    readyVersion: ''
  };
  let asset = null;
  let checking = false;
  let preparing = false;
  let activeRun = null;

  const snapshot = () => ({
    desktop: desktopMode,
    currentVersion,
    status: state.status,
    updateAvailable: state.updateAvailable,
    latestVersion: state.latestVersion,
    releaseName: state.releaseName,
    releaseUrl: state.releaseUrl,
    releaseNotes: state.releaseNotes,
    publishedAt: state.publishedAt,
    assetName: state.assetName,
    assetSize: state.assetSize,
    downloaded: state.downloaded,
    progress: state.progress,
    error: state.error,
    errorDetail: state.errorDetail,
    checkedAt: state.checkedAt,
    stagingPath: state.stagingPath,
    ready: state.status === 'ready',
    installError: readInstallError(updatesDir)
  });

  const setFailure = (code, detail = '') => {
    state.status = 'error';
    state.error = code;
    state.errorDetail = String(detail || '').slice(0, 500);
  };

  const busy = () => ['checking', 'downloading', 'verifying', 'extracting', 'installing'].includes(state.status);

  async function check({ force = false } = {}) {
    if (checking || preparing || state.status === 'installing') return snapshot();
    if (!force && state.checkedAt && Date.now() - state.checkedAt < UPDATE_CACHE_MS && state.status !== 'error') return snapshot();
    checking = true;
    state.status = 'checking';
    state.error = '';
    state.errorDetail = '';
    try {
      let info;
      try {
        let response;
        try {
          response = await fetch(feedUrl, {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': userAgent },
            signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
          });
        } catch (error) {
          throw new UpdateError('update-check-failed', error?.message || 'network error');
        }
        if (!response.ok) throw new UpdateError('update-check-failed', `GitHub API ${response.status}`);
        let payload;
        try { payload = await response.json(); }
        catch { throw new UpdateError('update-check-failed', 'Некорректный JSON от GitHub'); }
        info = readReleaseInfo(payload, currentVersion);
      } catch (primaryError) {
        if (!fallbackUrl) throw primaryError;
        try {
          info = readReleaseInfo(await fetchFallbackRelease(), currentVersion);
        } catch (fallbackError) {
          const first = primaryError?.detail || primaryError?.message || '';
          const second = fallbackError?.detail || fallbackError?.message || '';
          throw new UpdateError('update-check-failed', [first, second ? `резерв: ${second}` : ''].filter(Boolean).join('; '));
        }
      }
      state.checkedAt = Date.now();
      state.latestVersion = info.eligible ? info.latestVersion : currentVersion;
      state.releaseName = info.releaseName;
      state.releaseUrl = info.releaseUrl;
      state.releaseNotes = info.releaseNotes;
      state.publishedAt = info.publishedAt;
      state.assetName = info.asset?.name || '';
      state.assetSize = info.asset?.size || 0;
      state.updateAvailable = info.updateAvailable;
      asset = info.asset ? { ...info.asset, url: allowedUrl(info.asset.url, allowHttp) } : null;
      if (!info.updateAvailable) {
        state.status = 'up-to-date';
        state.stagingPath = '';
        state.readyVersion = '';
        state.downloaded = 0;
        state.progress = 0;
        state.error = '';
        state.errorDetail = '';
      } else if (!asset) {
        state.status = 'available';
        state.stagingPath = '';
        state.readyVersion = '';
      } else if (state.readyVersion === info.latestVersion && state.stagingPath && existsSync(path.join(state.stagingPath, APP_EXE))) {
        state.status = 'ready';
        state.error = '';
        state.errorDetail = '';
      } else {
        state.status = 'available';
        state.downloaded = 0;
        state.progress = 0;
        state.error = '';
        state.errorDetail = '';
      }
    } catch (error) {
      setFailure(error instanceof UpdateError ? error.code : 'update-check-failed', error?.detail || error?.message || '');
    } finally {
      checking = false;
    }
    return snapshot();
  }

  async function runPrepare(run) {
    const versionDir = path.join(updatesDir, state.latestVersion);
    const signal = run.controller.signal;
    let partPath = '';
    try {
      ensureWritableSync(installRoot);
      if (!asset || !asset.url) throw new UpdateError('update-archive-missing');
      if (!asset.sha256) throw new UpdateError('update-no-checksum');
      const safeName = path.basename(asset.name);
      if (!safeName || safeName !== asset.name) throw new UpdateError('update-archive-missing');
      if (signal.aborted) throw abortError();
      await removeTree(versionDir);
      const extractDir = path.join(versionDir, 'extract');
      await mkdir(extractDir, { recursive: true });
      const zipPath = path.join(versionDir, safeName);
      partPath = zipPath + '.part';

      if (signal.aborted) throw abortError();
      let response;
      try {
        response = await fetch(asset.url, {
          headers: { Accept: 'application/octet-stream', 'User-Agent': userAgent },
          redirect: 'follow',
          signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
        });
      } catch (error) {
        if (run.cancelled || signal.aborted) throw abortError();
        throw new UpdateError('update-download-failed', error?.message || 'network error');
      }
      if (!response.ok || !response.body) throw new UpdateError('update-download-failed', `HTTP ${response.status}`);
      const headerLength = Number(response.headers.get('content-length')) || 0;
      const expectedSize = asset.size > 0 ? asset.size : headerLength;
      if (expectedSize > MAX_UPDATE_BYTES) throw new UpdateError('update-download-failed', 'Архив слишком большой');
      state.assetSize = expectedSize;
      state.downloaded = 0;
      state.progress = 0;
      let downloaded = 0;
      const counter = new Transform({
        transform(chunk, encoding, callback) {
          downloaded += chunk.length;
          if (downloaded > MAX_UPDATE_BYTES || (expectedSize > 0 && downloaded > expectedSize)) {
            callback(new UpdateError('update-download-failed', 'Размер архива больше ожидаемого'));
            return;
          }
          state.downloaded = downloaded;
          state.progress = expectedSize > 0 ? Math.min(99, Math.floor(downloaded / expectedSize * 100)) : 0;
          callback(null, chunk);
        }
      });
      try {
        await pipeline(Readable.fromWeb(response.body), counter, createWriteStream(partPath), { signal });
      } catch (error) {
        if (run.cancelled || signal.aborted) throw abortError();
        if (error instanceof UpdateError) throw error;
        throw new UpdateError('update-download-failed', error?.message || 'stream error');
      }
      if (signal.aborted) throw abortError();
      if (expectedSize > 0 && downloaded !== expectedSize) {
        throw new UpdateError('update-download-failed', `Размер архива ${downloaded} не совпадает с ${expectedSize}`);
      }
      await rename(partPath, zipPath);
      partPath = '';

      state.status = 'verifying';
      state.progress = 100;
      const actual = await hashFile(zipPath, signal);
      if (signal.aborted) throw abortError();
      if (actual !== asset.sha256) {
        await rm(zipPath, { force: true }).catch(() => {});
        throw new UpdateError('update-checksum-mismatch', `Ожидалось ${asset.sha256}, получено ${actual}`);
      }

      state.status = 'extracting';
      try { await extractArchive(zipPath, extractDir, signal, child => { run.child = child; }); }
      catch (error) {
        if (run.cancelled || signal.aborted) throw abortError();
        if (error instanceof UpdateError) throw error;
        throw new UpdateError('update-extract-failed', error?.message || '');
      }
      if (signal.aborted) throw abortError();
      const stagedRoot = await locateStagedRoot(extractDir, state.latestVersion);
      if (signal.aborted) throw abortError();
      state.stagingPath = stagedRoot;
      state.readyVersion = state.latestVersion;
      state.downloaded = downloaded;
      state.progress = 100;
      state.error = '';
      state.errorDetail = '';
      state.status = 'ready';
    } catch (error) {
      if (partPath) await rm(partPath, { force: true }).catch(() => {});
      await removeTree(versionDir).catch(() => {});
      state.stagingPath = '';
      state.readyVersion = '';
      if (run.cancelled || signal.aborted) {
        state.status = state.updateAvailable ? 'available' : 'idle';
        state.downloaded = 0;
        state.progress = 0;
        state.error = '';
        state.errorDetail = '';
      } else {
        setFailure(error instanceof UpdateError ? error.code : 'update-prepare-failed', error?.detail || error?.message || '');
      }
    } finally {
      if (activeRun === run) activeRun = null;
      preparing = false;
    }
  }

  function prepare() {
    if (preparing) return snapshot();
    if (state.status === 'installing') return snapshot();
    if (!desktopMode) { setFailure('update-desktop-only'); return snapshot(); }
    if (state.readyVersion && state.readyVersion === state.latestVersion && state.stagingPath && existsSync(path.join(state.stagingPath, APP_EXE))) {
      state.status = 'ready';
      state.error = '';
      state.errorDetail = '';
      return snapshot();
    }
    if (state.status === 'downloading' || state.status === 'verifying' || state.status === 'extracting') return snapshot();
    if (!state.updateAvailable || !state.latestVersion) {
      setFailure('update-not-found');
      return snapshot();
    }
    if (!asset) {
      setFailure('update-archive-missing');
      return snapshot();
    }
    preparing = true;
    state.status = 'downloading';
    state.downloaded = 0;
    state.progress = 0;
    state.error = '';
    state.errorDetail = '';
    state.stagingPath = '';
    state.readyVersion = '';
    const run = { controller: new AbortController(), cancelled: false, child: null, promise: null };
    activeRun = run;
    run.promise = runPrepare(run);
    return snapshot();
  }

  async function cancel() {
    const run = activeRun;
    if (run) {
      run.cancelled = true;
      try { run.controller.abort(); } catch { }
      try { run.child?.kill(); } catch { }
      await run.promise;
      return snapshot();
    }
    if (state.status === 'ready') {
      const versionDir = state.latestVersion ? path.join(updatesDir, state.latestVersion) : '';
      if (versionDir) await removeTree(versionDir).catch(() => {});
      state.stagingPath = '';
      state.readyVersion = '';
      state.downloaded = 0;
      state.progress = 0;
      state.error = '';
      state.errorDetail = '';
      state.status = state.updateAvailable ? 'available' : 'idle';
    }
    return snapshot();
  }

  function apply() {
    if (state.status === 'installing') return snapshot();
    if (!desktopMode) { setFailure('update-desktop-only'); return snapshot(); }
    if (state.status !== 'ready' || !state.stagingPath || !existsSync(path.join(state.stagingPath, APP_EXE))) {
      setFailure('update-not-ready');
      return snapshot();
    }
    try {
      ensureWritableSync(installRoot);
      mkdirSync(updatesDir, { recursive: true });
      copyFileSync(path.join(moduleDir, 'update-install.ps1'), path.join(updatesDir, 'apply-update.ps1'));
      state.status = 'installing';
      state.error = '';
      state.errorDetail = '';
      onSignal('install:' + Buffer.from(state.stagingPath, 'utf8').toString('base64'));
      return snapshot();
    } catch (error) {
      setFailure(error instanceof UpdateError ? error.code : 'update-apply-failed', error?.detail || error?.message || '');
      return snapshot();
    }
  }

  return {
    state: snapshot,
    check,
    prepare,
    cancel,
    apply,
    text: code => TEXT[code] || code
  };
}
