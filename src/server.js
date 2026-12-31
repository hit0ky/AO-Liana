import http from 'node:http';
import os from 'node:os';
import { existsSync } from 'node:fs';
import { createReadStream, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDataSync } from './data-sync.js';
import { createCaptureService } from './capture-service.js';
import { createNpcapInstaller } from './npcap-install.js';
import { createOverlayService } from './overlay-service.js';
import { createTradeHistory } from './trade-history.js';
import { createKillDetailService } from './kill-detail.js';
import { createDesktopSettings } from './desktop-settings.js';
import { createMacroSettings } from './macro-settings.js';
import { createUpdateService } from './update-service.js';
import { createDiscordLink } from './discord-link.js';
import { createDiscordPresence } from './discord-presence.js';
import { createDiscordGate } from './discord-gate.js';
import { createMetaBuildsService, normalizeWeapon, FILTERS as META_FILTERS } from './meta-builds.js';
import { createRoutePlannerService, createTraversalRecorder } from './route-planner.js';
import { createReplayService, parseByteRange, ReplayError } from './replay-service.js';
import { collectBuffAlerts, buffAlertText } from './buff-alert.js';
import { normalizeLanguage } from './i18n.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = existsSync(path.join(root, 'package.json')) ? root : path.resolve(root, '..');
const sync=createDataSync({disabled:process.env.AVALON_DISABLE_REFRESH==='1'});
const localDataDir=process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
// Legacy folder name from earlier AO Liana builds, kept for backward compatibility with existing user data.
const LEGACY_DATA_DIR='AvalonAtlas';
const legacyDataPath=(...parts)=>path.join(localDataDir, LEGACY_DATA_DIR, ...parts);
const namesCachePath=process.env.AO_LIANA_NAMES_CACHE || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('capture-names.json'));
const tradeHistoryPath=process.env.AO_LIANA_TRADE_HISTORY || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('trade-history.json'));
const captureStatsPath=process.env.AO_LIANA_CAPTURE_STATS || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('capture-stats.json'));
const capturePreferencePath=process.env.AO_LIANA_CAPTURE_CONFIG || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('capture-adapter.json'));
const tradeHistory=createTradeHistory({filePath:tradeHistoryPath});
let traversalRecorder=null;
const capture=createCaptureService({rootDir:projectRoot,namesCachePath,statsPath:captureStatsPath,preferencePath:capturePreferencePath,onTrade:trade=>tradeHistory.record(trade),onClusterChange:()=>{if(traversalRecorder)traversalRecorder.clusterChange();}});
const npcapInstaller=createNpcapInstaller({
  dataDir: process.env.AO_LIANA_NPCAP_DIR || legacyDataPath(),
  scriptPath: path.join(root, 'npcap-install.ps1'),
  checkInstalled: async () => {
    try { return (await capture.adapters()).ok === true; } catch { return false; }
  },
  onInstalled: () => {
    const current = capture.state();
    if (current.status === 'running' || current.status === 'starting') return;
    if (current.backendMode === 'windivert' && needsManualWindivertFix(current.error)) capture.setBackend('npcap');
    void capture.start().catch(() => {});
  }
});
const withNpcap = payload => ({ ...payload, npcap: npcapInstaller.state(), npcapInstallAvailable: canInstallNpcap() });
function canInstallNpcap() {
  if (process.platform !== 'win32') return false;
  try { return existsSync(capture.helperPath); } catch { return false; }
}
const overlay=createOverlayService({
  configPath: process.env.AO_LIANA_OVERLAY_CONFIG || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('overlay.json')),
  onSignal: line => console.log('AO-OVERLAY:' + line)
});
const savedOverlay=overlay.get();
if(savedOverlay.enabled) overlay.update({ enabled: false });
const desktop=createDesktopSettings({
  configPath: process.env.AO_LIANA_DESKTOP_CONFIG || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('desktop.json')),
  onSignal: line => console.log('AO-DESKTOP:' + line)
});
const macroSettings=createMacroSettings({
  configPath: process.env.AO_LIANA_MACRO_CONFIG || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('macros.json')),
  onSignal: line => console.log('AO-DESKTOP:' + line)
});
let macroRecording={recording:false,count:0};
const MACRO_COMMANDS=['start-record','stop-record','play','stop'];
const updates=createUpdateService({
  appDir: projectRoot,
  installRoot: process.env.AO_LIANA_INSTALL_ROOT || undefined,
  updatesDir: process.env.AO_LIANA_UPDATES_DIR || undefined,
  desktopMode: process.env.AO_LIANA_DESKTOP === '1',
  feedUrl: process.env.AO_LIANA_UPDATE_FEED || undefined,
  currentVersion: process.env.AO_LIANA_VERSION || undefined,
  onSignal: line => console.log('AO-UPDATE:' + line)
});
const discord = createDiscordLink({
  feedUrl: process.env.AO_LIANA_DISCORD_FEED || undefined,
  apiBase: process.env.AO_LIANA_DISCORD_API_BASE || undefined,
  guildId: process.env.AO_LIANA_DISCORD_GUILD_ID || undefined
});
const discordPresence = createDiscordPresence();
const discordPresenceOverride = process.env.AO_LIANA_DISCORD_PRESENCE;
async function discordPresenceState() {
  if (discordPresenceOverride === '1' || discordPresenceOverride === '0') {
    return { running: discordPresenceOverride === '1', checked: true, checkedAt: Date.now(), error: '' };
  }
  return discordPresence.check();
}
const discordGate = createDiscordGate({
  configPath: process.env.AO_LIANA_DISCORD_GATE || (process.env.AVALON_DISABLE_REFRESH === '1' ? '' : legacyDataPath('discord-gate.json')),
  checkPresence: discordPresenceState,
  onSignal: line => console.log('AO-GATE:' + line)
});
let captureRetryAt = 0;
// Fame and session stats depend on packet capture, so keep it running even with the overlay off.
const captureAutoSetting = process.env.AO_LIANA_CAPTURE_AUTOSTART;
const captureAutoStart = captureAutoSetting === '0' ? false : captureAutoSetting === '1' ? true : process.env.AVALON_DISABLE_REFRESH !== '1';
let captureDesired = captureAutoStart;
let clientLanguage = 'ru';
const DESKTOP_MODE = process.env.AO_LIANA_DESKTOP === '1';
function needsManualWindivertFix(code) {
  const value = String(code || '');
  return value === 'windivert_missing' || value === 'windivert_unavailable' || value === 'windivert_bad_arch' ||
    value === 'windivert_driver_missing' || value === 'windivert_driver_blocked' || value === 'windivert_driver_conflict' ||
    value === 'windivert_no_admin' || value === 'windivert_access_denied' ||
    value === 'windivert_elevation_cancelled' || value === 'windivert_elevation_failed';
}
function ensureCapture(force = false) {
  const current = capture.state();
  const status = current.status;
  if (status === 'starting' || status === 'running') return;
  if (status === 'error') {
    // WinDivert setup errors need the user (UAC prompt, driver conflict, missing files); retrying
    // every few seconds would spam UAC dialogs and logs.
    if (!force && current.backendMode === 'windivert' && needsManualWindivertFix(current.error)) return;
    const now = Date.now();
    if (!force && now < captureRetryAt) return;
    captureRetryAt = now + 8000;
  }
  void capture.start().catch(() => {});
}
const regions = {
  eu: { game: 'https://gameinfo-ams.albiononline.com/api/gameinfo', market: 'https://europe.albion-online-data.com/api/v2' },
  west: { game: 'https://gameinfo.albiononline.com/api/gameinfo', market: 'https://west.albion-online-data.com/api/v2' },
  east: { game: 'https://gameinfo-sgp.albiononline.com/api/gameinfo', market: 'https://east.albion-online-data.com/api/v2' }
};
const killDetail=createKillDetailService({
  regions,
  killboardBase: process.env.AO_LIANA_KILLBOARD_BASE || 'https://killboard-1.com',
  waitMinutes: 5
});
const metaBuilds=createMetaBuildsService({regions});
const avalonZoneNames=(()=>{try{return Object.keys(JSON.parse(readFileSync(path.join(root,'data','zones.json'),'utf8'))||{});}catch{return [];}})();
const routePlanner=createRoutePlannerService({
  filePath: process.env.AO_LIANA_ROUTES || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('routes.json')),
  zones: avalonZoneNames.length ? avalonZoneNames : null
});
traversalRecorder=createTraversalRecorder({planner:routePlanner});
const replay=createReplayService({
  rootDir:projectRoot,
  configPath:process.env.AO_LIANA_REPLAY_CONFIG || (process.env.AVALON_DISABLE_REFRESH==='1' ? '' : legacyDataPath('replay.json'))
});
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/production.js', ['production.js', 'text/javascript; charset=utf-8']],
  ['/i18n.js', ['i18n.js', 'text/javascript; charset=utf-8']],
  ['/item-search.js', ['item-search.js', 'text/javascript; charset=utf-8']],
  ['/craft-saves.js', ['craft-saves.js', 'text/javascript; charset=utf-8']],
  ['/player-stats.js', ['player-stats.js', 'text/javascript; charset=utf-8']],
  ['/valuation.js', ['valuation.js', 'text/javascript; charset=utf-8']],
  ['/loot-split.js', ['loot-split.js', 'text/javascript; charset=utf-8']],
  ['/split-view.js', ['split-view.js', 'text/javascript; charset=utf-8']],
  ['/capture-view.js', ['capture-view.js', 'text/javascript; charset=utf-8']],
  ['/trade-view.js', ['trade-view.js', 'text/javascript; charset=utf-8']],
  ['/kill-view.js', ['kill-view.js', 'text/javascript; charset=utf-8']],
  ['/mascot.js', ['mascot.js', 'text/javascript; charset=utf-8']],
  ['/buff-alert.js', ['buff-alert.js', 'text/javascript; charset=utf-8']],
  ['/settings-view.js', ['settings-view.js', 'text/javascript; charset=utf-8']],
  ['/perf.js', ['perf.js', 'text/javascript; charset=utf-8']],
  ['/meta-view.js', ['meta-view.js', 'text/javascript; charset=utf-8']],
  ['/route-view.js', ['route-view.js', 'text/javascript; charset=utf-8']],
  ['/market-view.js', ['market-view.js', 'text/javascript; charset=utf-8']],
  ['/macro-view.js', ['macro-view.js', 'text/javascript; charset=utf-8']],
  ['/zone-map.js', ['zone-map.js', 'text/javascript; charset=utf-8']],
  ['/overlay', ['overlay.html', 'text/html; charset=utf-8']],
  ['/overlay.js', ['overlay.js', 'text/javascript; charset=utf-8']],
  ['/overlay-view.js', ['overlay-view.js', 'text/javascript; charset=utf-8']],
  ['/discord-gate', ['discord-gate.html', 'text/html; charset=utf-8']],
  ['/discord-gate-page.js', ['discord-gate-page.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/data/zones.json', ['data/zones.json', 'application/json']],
  ['/data/recipes.json', ['data/recipes-source.json', 'application/json']],
  ['/data/names.json', ['data/names-source.json', 'application/json']],
  ['/data/item-names.json', ['data/item-names.json', 'application/json']],
  ['/data/dragon.json', ['data/dragon-data.json', 'application/json']]
  ,['/data/extra-recipes.json', ['data/extra-recipes.json', 'application/json']]
  ,['/data/city-bonuses.json', ['data/city-bonuses.json', 'application/json']]
  ,['/data/spells.json', ['data/spell-effects.json', 'application/json']]
  ,['/data/world-zones.json', ['data/world-zones.json', 'application/json']]
  ,['/replay-view.js', ['replay-view.js', 'text/javascript; charset=utf-8']]
]);
const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};
const sendImage = (res, body) => {
  res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
  res.end(body);
};
const staticCache = new Map();
async function cachedFile(relative) {
  const full = path.join(root, relative);
  const info = await stat(full);
  const hit = staticCache.get(relative);
  if (hit && hit.mtimeMs === info.mtimeMs && hit.size === info.size) return hit.body;
  const body = await readFile(full);
  staticCache.set(relative, { mtimeMs: info.mtimeMs, size: info.size, body });
  return body;
}
const imageCache = new Map();
const imageInflight = new Map();
const IMAGE_CACHE_LIMIT = 200;
function rememberImage(key, body) {
  if (body.length > 512 * 1024) return;
  if (imageCache.size >= IMAGE_CACHE_LIMIT) imageCache.delete(imageCache.keys().next().value);
  imageCache.set(key, body);
}
async function loadImage(key, url) {
  const hit = imageCache.get(key);
  if (hit) return hit;
  let pending = imageInflight.get(key);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) return null;
      const body = Buffer.from(await response.arrayBuffer());
      rememberImage(key, body);
      return body;
    })().finally(() => imageInflight.delete(key));
    imageInflight.set(key, pending);
  }
  return pending;
}
async function upstream(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Внешний сервис вернул ${response.status}`);
  return response.json();
}
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 65536) { reject(new Error('Слишком большой запрос')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(value && typeof value === 'object' && !Array.isArray(value) ? value : {});
      } catch { reject(new Error('Некорректный JSON')); }
    });
    req.on('error', reject);
  });
}
function readBinaryBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', chunk => {
      if (done) return;
      size += chunk.length;
      if (size > limit) { done = true; reject(new Error('too_large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
    req.on('error', error => { if (!done) { done = true; reject(error); } });
  });
}
function sendReplayError(res, error) {
  const code = typeof error?.code === 'string' ? error.code : 'replay_failed';
  const status = Number.isInteger(error?.status) ? error.status : 500;
  return send(res, status, { ok: false, error: code, message: String(error?.message || '') });
}
function decodeReplayId(segment) {
  try { return decodeURIComponent(segment); } catch { throw new ReplayError('invalid_id', 'Некорректный идентификатор клипа', 400); }
}
function sendReplayFile(req, res, id) {
  let file;
  try { file = replay.clipFile(id); }
  catch (error) { return sendReplayError(res, error); }
  const range = parseByteRange(req.headers.range, file.size);
  const baseHeaders = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store'
  };
  if (range.type === 'unsatisfiable') {
    res.writeHead(416, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Content-Range': `bytes */${file.size}` });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ ok: false, error: 'range_not_satisfiable', message: 'Недопустимый диапазон' }));
    return;
  }
  const partial = range.type === 'range';
  const start = partial ? range.start : 0;
  const end = partial ? range.end : Math.max(0, file.size - 1);
  const length = file.size === 0 ? 0 : end - start + 1;
  const headers = { ...baseHeaders, 'Content-Length': String(length) };
  if (partial) headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`;
  res.writeHead(partial ? 206 : 200, headers);
  if (req.method === 'HEAD' || file.size === 0) { res.end(); return; }
  const stream = createReadStream(file.file, { start, end });
  stream.on('error', () => { try { res.destroy(); } catch {} });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const isCapture = url.pathname.startsWith('/api/capture/');
    const isOverlay = url.pathname.startsWith('/api/overlay/');
    const isTrades = url.pathname === '/api/trades' || url.pathname.startsWith('/api/trades/');
    const isDesktop = url.pathname.startsWith('/api/desktop/');
    const isUpdate = url.pathname.startsWith('/api/update/');
    const isRoutes = url.pathname === '/api/routes' || url.pathname.startsWith('/api/routes/');
    const isClient = url.pathname.startsWith('/api/client/');
    const isDiscordGate = url.pathname === '/api/discord/gate' || url.pathname.startsWith('/api/discord/gate/');
    const isReplay = url.pathname === '/api/replay' || url.pathname.startsWith('/api/replay/');
    const replayExtra = isReplay && (req.method === 'HEAD' || req.method === 'DELETE');
    if (req.method !== 'GET' && !(req.method === 'POST' && (isCapture || isOverlay || isTrades || isDesktop || isUpdate || isRoutes || isClient || isDiscordGate || isReplay)) && !replayExtra) return send(res, 405, { error: 'Метод не поддерживается' });
    if (isCapture || isOverlay || isTrades || isDesktop || isUpdate || isRoutes || isClient || isDiscordGate || isReplay) {
      if (req.method === 'POST') {
        const site = req.headers['sec-fetch-site'];
        if (site && site !== 'same-origin' && site !== 'none') return send(res, 403, { error: 'Доступ запрещён' });
        if (url.pathname === '/api/capture/install-npcap-file') {
          if (!canInstallNpcap()) return send(res, 409, { error: 'helper_missing', npcap: npcapInstaller.state(), npcapInstallAvailable: false });
          if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/octet-stream')) {
            return send(res, 415, { error: 'Нужен application/octet-stream' });
          }
          if (npcapInstaller.state().busy) return send(res, 409, { error: 'busy', npcap: npcapInstaller.state(), npcapInstallAvailable: true });
          let upload;
          try { upload = await readBinaryBody(req, 32 * 1024 * 1024); }
          catch { return send(res, 400, { error: 'installer_too_large' }); }
          if (upload.length < 100000) return send(res, 400, { error: 'installer_too_small' });
          const target = npcapInstaller.setupPath;
          const temp = target + '.upload';
          try {
            await mkdir(path.dirname(target), { recursive: true });
            await writeFile(temp, upload);
            await rm(target, { force: true });
            await rename(temp, target);
          } catch {
            await rm(temp, { force: true }).catch(() => {});
            return send(res, 500, { error: 'upload_failed' });
          }
          npcapInstaller.startPrepared();
          return send(res, 200, withNpcap(capture.state()));
        }
        if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
          return send(res, 415, { error: 'Нужен application/json' });
        }
      }
      let body = {};
      if (req.method === 'POST') {
        try { body = await readJsonBody(req); }
        catch (error) { return send(res, 400, { error: error.message }); }
      }
      if (isClient) {
        if (req.method === 'GET' && url.pathname === '/api/client/state') return send(res, 200, { language: clientLanguage, desktop: DESKTOP_MODE });
        if (req.method === 'POST' && url.pathname === '/api/client/language') {
          clientLanguage = normalizeLanguage(body.language, 'ru');
          return send(res, 200, { language: clientLanguage });
        }
        return send(res, 404, { error: 'Маршрут не найден' });
      }
      if (isDiscordGate) {
        if (req.method === 'GET' && url.pathname === '/api/discord/gate') return send(res, 200, discordGate.state());
        if (req.method === 'POST' && url.pathname === '/api/discord/gate/dismiss') return send(res, 200, discordGate.dismiss());
        if (req.method === 'POST' && url.pathname === '/api/discord/gate/confirm') return send(res, 200, discordGate.confirm());
        return send(res, 404, { error: 'Маршрут не найден' });
      }
      if (isReplay) {
        try {
          if (req.method === 'GET' && url.pathname === '/api/replay/state') return send(res, 200, await replay.state());
          if (req.method === 'GET' && url.pathname === '/api/replay/devices') return send(res, 200, await replay.devices());
          if (req.method === 'POST' && url.pathname === '/api/replay/settings') return send(res, 200, await replay.updateSettings(body));
          if (req.method === 'POST' && url.pathname === '/api/replay/start') return send(res, 200, await replay.start());
          if (req.method === 'POST' && url.pathname === '/api/replay/stop') return send(res, 200, await replay.stop());
          if (req.method === 'POST' && url.pathname === '/api/replay/save') {
            const saved = await replay.saveClip(body.durationSec);
            return send(res, 200, { ok: true, clip: saved.clip, state: saved.state });
          }
          if (req.method === 'GET' && url.pathname === '/api/replay/clips') return send(res, 200, { clips: await replay.listClips() });
          if (req.method === 'POST' && url.pathname === '/api/replay/clips/merge') {
            const merged = await replay.mergeClips(body.ids, body.name);
            return send(res, 200, { ok: true, clip: merged.clip, clips: merged.clips });
          }
          if (req.method === 'POST' && url.pathname === '/api/replay/choose-folder') return send(res, 200, await replay.chooseFolder());
          if (req.method === 'POST' && url.pathname === '/api/replay/open-folder') return send(res, 200, await replay.openFolder(body.path));
          const replayFile = url.pathname.match(/^\/api\/replay\/clips\/([^/]+)\/file$/);
          if (replayFile && (req.method === 'GET' || req.method === 'HEAD')) return sendReplayFile(req, res, decodeReplayId(replayFile[1]));
          const replayTrim = url.pathname.match(/^\/api\/replay\/clips\/([^/]+)\/trim$/);
          if (replayTrim && req.method === 'POST') {
            const trimmed = await replay.trimClip(decodeReplayId(replayTrim[1]), body);
            return send(res, 200, { ok: true, clip: trimmed.clip, clips: trimmed.clips });
          }
          const replayClip = url.pathname.match(/^\/api\/replay\/clips\/([^/]+)$/);
          if (replayClip && req.method === 'DELETE') {
            const removed = await replay.deleteClip(decodeReplayId(replayClip[1]));
            return send(res, 200, { ok: true, clips: removed.clips });
          }
          return send(res, 404, { ok: false, error: 'not_found', message: 'Маршрут не найден' });
        } catch (error) {
          return sendReplayError(res, error);
        }
      }
      if (isDesktop) {
        if (req.method === 'GET' && url.pathname === '/api/desktop/settings') return send(res, 200, desktop.get());
        if (req.method === 'POST' && url.pathname === '/api/desktop/settings') return send(res, 200, desktop.update(body));
        if (req.method === 'GET' && url.pathname === '/api/desktop/macros') return send(res, 200, macroSettings.get());
        if (req.method === 'POST' && url.pathname === '/api/desktop/macros') return send(res, 200, macroSettings.update(body));
        if (req.method === 'GET' && url.pathname === '/api/desktop/macros/recording') return send(res, 200, { ...macroRecording });
        if (req.method === 'POST' && url.pathname === '/api/desktop/macros/recording') {
          const count = Number(body.count);
          macroRecording = { recording: body.recording === true, count: Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : macroRecording.count };
          return send(res, 200, { ...macroRecording });
        }
        if (req.method === 'POST' && url.pathname === '/api/desktop/macros/recorded') {
          if (!Array.isArray(body.clicks)) return send(res, 400, { error: 'Некорректные клики' });
          const updated = macroSettings.update({ clicker: { clicks: body.clicks } });
          macroRecording = { recording: false, count: updated.clicker.clicks.length };
          return send(res, 200, updated);
        }
        if (req.method === 'POST' && url.pathname === '/api/desktop/macros/command') {
          const cmd = typeof body.cmd === 'string' ? body.cmd : '';
          if (!MACRO_COMMANDS.includes(cmd)) return send(res, 400, { error: 'Неизвестная команда' });
          console.log('AO-MACRO:' + cmd);
          if (cmd === 'start-record') macroRecording = { recording: true, count: 0 };
          else if (cmd === 'stop-record') macroRecording = { recording: false, count: macroRecording.count };
          return send(res, 200, { ok: true, recording: { ...macroRecording } });
        }
        if (req.method === 'POST' && url.pathname === '/api/desktop/uninstall') {
          if (process.env.AO_LIANA_DESKTOP !== '1') return send(res, 403, { error: 'uninstall-desktop-only' });
          if (body.confirm !== true) return send(res, 400, { error: 'uninstall-confirm-required' });
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ ok: true }), () => desktop.uninstall());
          return;
        }
        return send(res, 404, { error: 'Маршрут не найден' });
      }
      if (isUpdate) {
        if (req.method === 'GET' && url.pathname === '/api/update/state') return send(res, 200, updates.state());
        if (req.method === 'POST' && url.pathname === '/api/update/check') return send(res, 200, await updates.check({ force: body.force !== false }));
        if (req.method === 'POST' && url.pathname === '/api/update/prepare') return send(res, 200, updates.prepare());
        if (req.method === 'POST' && url.pathname === '/api/update/cancel') return send(res, 200, await updates.cancel());
        if (req.method === 'POST' && url.pathname === '/api/update/apply') return send(res, 200, updates.apply());
        return send(res, 404, { error: 'Маршрут не найден' });
      }
      if (isTrades) {
        if (req.method === 'GET' && url.pathname === '/api/trades') return send(res, 200, tradeHistory.list());
        if (req.method === 'POST' && url.pathname === '/api/trades/favorite') {
          const id = typeof body.id === 'string' ? body.id.trim().slice(0, 80) : '';
          const favorite = typeof body.favorite === 'boolean' ? body.favorite : null;
          if (!id || favorite === null) return send(res, 400, { error: 'Некорректные параметры' });
          if (!tradeHistory.setFavorite(id, favorite)) return send(res, 404, { error: 'Трейд не найден' });
          return send(res, 200, tradeHistory.list());
        }
        return send(res, 404, { error: 'Маршрут не найден' });
      }
      if (isRoutes) {
        try {
          if (req.method === 'GET' && url.pathname === '/api/routes') return send(res, 200, routePlanner.state());
          if (req.method === 'POST' && url.pathname === '/api/routes/create') {
            const route = routePlanner.createRoute(body.name);
            return send(res, 200, { ...routePlanner.state(), focus: route.id });
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/rename') {
            routePlanner.renameRoute(body.id, body.name);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/delete') {
            routePlanner.deleteRoute(body.id);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/stops/add') {
            routePlanner.addStop(body.routeId, body.zone);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/stops/remove') {
            routePlanner.removeStop(body.routeId, body.stopId);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/stops/move') {
            routePlanner.moveStop(body.routeId, body.stopId, body.direction);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/check') {
            routePlanner.check({ zone: body.zone, routeId: body.routeId, stopId: body.stopId, source: body.source });
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/timer/start') {
            routePlanner.startTimer(body.routeId, body.stopId, body.minutes);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/timer/reset') {
            routePlanner.resetTimer(body.routeId, body.stopId);
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/history/clear') {
            routePlanner.clearChecks();
            return send(res, 200, routePlanner.state());
          }
          if (req.method === 'POST' && url.pathname === '/api/routes/history/save') {
            const route = routePlanner.createRouteFromHistory(body);
            return send(res, 200, { ...routePlanner.state(), focus: route.id });
          }
          return send(res, 404, { error: 'route-not-found' });
        } catch (error) {
          const code = typeof error?.code === 'string' ? error.code : 'invalid-request';
          const status = ['route-not-found', 'stop-not-found'].includes(code) ? 404 : code.endsWith('-limit') ? 409 : 400;
          return send(res, status, { error: code });
        }
      }
      if (isOverlay) {
        if (req.method === 'GET' && url.pathname === '/api/overlay/config') return send(res, 200, overlay.get());
        if (req.method === 'GET' && url.pathname === '/api/overlay/snapshot') {
          const config = overlay.windowConfig(url.searchParams.get('window'));
          const windowId = config.windowId;
          const base = { config, windowId, move: overlay.move(windowId) };
          if (url.searchParams.get('light') === '1') return send(res, 200, base);
          return send(res, 200, {
            ...base,
            live: overlay.live(),
            capture: withNpcap(capture.summary()),
            routeRev: routePlanner.revision(),
            serverTime: Date.now()
          });
        }
        if (req.method === 'GET' && url.pathname === '/api/overlay/live') return send(res, 200, { ...overlay.live(), buffs: capture.buffs(), routeRev: routePlanner.revision() });
        if (req.method === 'GET' && url.pathname === '/api/overlay/move') return send(res, 200, overlay.move(url.searchParams.get('window') || 'main'));
        if (req.method === 'POST' && url.pathname === '/api/overlay/config') {
          const before = overlay.get();
          const wasEnabled = before.enabled;
          const next = overlay.update(body);
          if (next.enabled && !wasEnabled) { captureDesired = true; ensureCapture(true); }
          return send(res, 200, next);
        }
        if (req.method === 'POST' && url.pathname === '/api/overlay/detected') {
          const kind = body.kind === 'ordinary' ? 'ordinary' : 'avalon';
          const closesInMs = Number(body.closesInMs);
          const detected = overlay.setDetected(body.zone, kind);
          traversalRecorder.detect({ zone: kind === 'avalon' ? detected.zone : body.zone, kind, closesInMs: Number.isFinite(closesInMs) && closesInMs > 0 ? closesInMs : 0 });
          return send(res, 200, { ...detected, kind });
        }
        if (req.method === 'POST' && url.pathname === '/api/overlay/move') return send(res, 200, overlay.setMove(body.active, typeof body.windowId === 'string' && body.windowId ? body.windowId : 'main'));
        return send(res, 404, { error: 'Маршрут не найден' });
      }
      if (req.method === 'GET' && url.pathname === '/api/capture/state') return send(res, 200, withNpcap(capture.state()));
      if (req.method === 'GET' && url.pathname === '/api/capture/summary') return send(res, 200, withNpcap(capture.summary()));
      if (req.method === 'GET' && url.pathname === '/api/capture/adapters') return send(res, 200, withNpcap(await capture.adapters()));
      if (req.method === 'GET' && url.pathname === '/api/capture/npcap') return send(res, 200, withNpcap({ error: '' }));
      if (req.method === 'POST' && url.pathname === '/api/capture/install-npcap') {
        if (!canInstallNpcap()) return send(res, 409, { error: 'helper_missing', npcap: npcapInstaller.state(), npcapInstallAvailable: false });
        if (npcapInstaller.state().busy) return send(res, 409, { error: 'busy', npcap: npcapInstaller.state(), npcapInstallAvailable: true });
        npcapInstaller.start();
        return send(res, 200, withNpcap(capture.state()));
      }
      if (req.method === 'POST' && url.pathname === '/api/capture/uninstall-npcap') {
        if (!canInstallNpcap()) return send(res, 409, { error: 'helper_missing', npcap: npcapInstaller.state(), npcapInstallAvailable: false });
        if (npcapInstaller.state().busy) return send(res, 409, { error: 'busy', npcap: npcapInstaller.state(), npcapInstallAvailable: true });
        try { capture.stop(); } catch {}
        npcapInstaller.startUninstall();
        return send(res, 200, withNpcap(capture.state()));
      }
      if (req.method === 'POST' && url.pathname === '/api/capture/start') {
        captureDesired = true;
        if (typeof body.backend === 'string' && body.backend) capture.setBackend(body.backend);
        return send(res, 200, withNpcap(await capture.start(typeof body.adapter === 'string' ? body.adapter : undefined)));
      }
      if (req.method === 'POST' && url.pathname === '/api/capture/backend') return send(res, 200, withNpcap(await capture.selectBackend(typeof body.backend === 'string' ? body.backend : '')));
      if (req.method === 'POST' && url.pathname === '/api/capture/adapter') return send(res, 200, withNpcap(await capture.selectAdapter(typeof body.adapter === 'string' ? body.adapter : '')));
      if (req.method === 'POST' && url.pathname === '/api/capture/stop') { captureDesired = false; return send(res, 200, withNpcap(capture.stop())); }
      if (req.method === 'POST' && url.pathname === '/api/capture/reset') return send(res, 200, withNpcap(capture.reset(typeof body.scope === 'string' ? body.scope : 'all')));
      if (req.method === 'POST' && url.pathname === '/api/capture/identity') return send(res, 200, withNpcap(capture.setIdentity(body)));
      if (req.method === 'POST' && url.pathname === '/api/capture/assign') return send(res, 200, withNpcap(capture.assignPlayer(body)));
      return send(res, 404, { error: 'Маршрут не найден' });
    }
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/discord') return send(res, 200, await discord.get());
      if (url.pathname === '/api/discord/presence') return send(res, 200, await discordPresenceState());
      const region = regions[url.searchParams.get('region') || 'eu'];
      if (!region) return send(res, 400, { error: 'Неизвестный регион' });
      if(url.pathname==='/api/sync')return send(res,200,sync.status());
      if(url.pathname==='/api/sync/refresh'){
        void sync.run();return send(res,200,sync.status());
      }
      if (url.pathname === '/api/search') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 40);
        if (q.length < 2) return send(res, 400, { error: 'Введите минимум два символа' });
        const data = await upstream(`${region.game}/search?q=${encodeURIComponent(q)}`);
        return send(res, 200, data.players || []);
      }
      const player = url.pathname.match(/^\/api\/player\/([\w-]{8,64})$/);
      if (player) {
        const id = player[1];
        const cb = Date.now();
        const [profile, kills, deaths, topKills] = await Promise.all([
          upstream(`${region.game}/players/${id}?cb=${cb}`),
          upstream(`${region.game}/players/${id}/kills?cb=${cb}`),
          upstream(`${region.game}/players/${id}/deaths?cb=${cb}`),
          upstream(`${region.game}/players/${id}/topkills?cb=${cb}`).catch(()=>null)
        ]);
        return send(res, 200, { profile, kills, deaths, topKills });
      }
      const event = url.pathname.match(/^\/api\/event\/(\d{1,20})$/);
      if (event) {
        return send(res, 200, await killDetail.detail(url.searchParams.get('region') || 'eu', event[1]));
      }
      if (url.pathname === '/api/builds') {
        const weapon = url.searchParams.get('weapon') || '';
        const filter = url.searchParams.get('filter') || 'all';
        if (!normalizeWeapon(weapon)) return send(res, 400, { error: 'Некорректное оружие' });
        if (!META_FILTERS.includes(filter)) return send(res, 400, { error: 'Некорректный фильтр' });
        try {
          return send(res, 200, await metaBuilds.get({ region: url.searchParams.get('region') || 'eu', weapon, filter }));
        } catch (error) {
          return send(res, 502, { error: 'Не удалось загрузить сборки с киллборда' });
        }
      }
      if (url.pathname === '/api/prices') {
        const ids = (url.searchParams.get('ids') || '').split(',');
        const city = url.searchParams.get('city') || 'Caerleon';
        const cities = ['Caerleon', 'Bridgewatch', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien', 'Black Market'];
        if (!ids.length || ids.length > 30 || ids.some(id => !/^[A-Z0-9_@.-]{2,100}$/.test(id)) || !cities.includes(city)) return send(res, 400, { error: 'Некорректные параметры рынка' });
        const data = await upstream(`${region.market}/stats/prices/${ids.join(',')}.json?locations=${encodeURIComponent(url.searchParams.get('all')==='1'?cities.join(','):city)}`);
        return send(res, 200, data);
      }
      return send(res, 404, { error: 'Маршрут не найден' });
    }
    const imageId = url.pathname.match(/^\/item-image\/([A-Z0-9_@.-]{2,100})$/);
    if (imageId) {
      const body = await loadImage('item:' + imageId[1], 'https://render.albiononline.com/v1/item/' + encodeURIComponent(imageId[1]) + '.png?quality=1');
      if (!body) return send(res, 404, { error: 'Иконка не найдена' });
      return sendImage(res, body);
    }
    const spellName = url.pathname.match(/^\/spell-image\/([A-Za-z0-9_]{2,80})$/);
    if (spellName) {
      const body = await loadImage('spell:' + spellName[1], 'https://render.albiononline.com/v1/spell/' + encodeURIComponent(spellName[1]) + '.png');
      if (!body) return send(res, 404, { error: 'Иконка не найдена' });
      return sendImage(res, body);
    }
    const asset = url.pathname.match(/^\/assets\/([A-Za-z0-9_-]+)\.png$/);
    if (asset) {
      try {
        const body = await cachedFile('assets/' + asset[1] + '.png');
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        res.end(body);
        return;
      } catch { return send(res, 404, { error: 'Иконка не найдена' }); }
    }
    const file = files.get(url.pathname);
    if (!file) return send(res, 404, { error: 'Страница не найдена' });
    const body = (url.pathname.startsWith('/data/')?await sync.cached(path.basename(file[0])):null) || await cachedFile(file[0]);
    res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control':'no-store' });
    res.end(body);
  } catch (error) {
    send(res, 502, { error: `Не удалось получить данные. ${error.message}` });
  }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => {
  sync.start();
  console.log(`AO Liana: http://127.0.0.1:${server.address().port}`);
  overlay.signal();
  desktop.signal();
  macroSettings.signal();
  if (DESKTOP_MODE) void discordGate.start();
  if (captureDesired) ensureCapture(true);
  void Promise.resolve(replay.autoStart()).catch(() => {});
});
// Keep live capture alive for overlays and session stats; a manual stop stays stopped.
const captureWatch = setInterval(() => {
  const current = overlay.get();
  if (!captureDesired && !current.enabled) return;
  const status = capture.status();
  if (status === 'stopped' || status === 'error') ensureCapture();
}, 5000);
captureWatch.unref?.();
const alertSeen = new Set();
const encodeAlertField = value => Buffer.from(String(value ?? ''), 'utf8').toString('base64');
const alertWatch = setInterval(() => {
  if (!DESKTOP_MODE) return;
  if (overlay.get().buffAlerts === false) { alertSeen.clear(); return; }
  if (capture.status() !== 'running') { alertSeen.clear(); return; }
  let alerts = [];
  try { alerts = collectBuffAlerts(capture.buffs(), Date.now(), alertSeen); } catch { return; }
  for (const alert of alerts) {
    const text = buffAlertText(alert, clientLanguage);
    console.log('AO-ALERT:' + [text.kind, encodeAlertField(text.title), encodeAlertField(text.detail), encodeAlertField(text.name), encodeAlertField(text.timeText), text.displayMs].join('|'));
  }
}, 1000);
alertWatch.unref?.();
server.on('close',()=>{clearInterval(captureWatch);clearInterval(alertWatch);sync.stop();capture.destroy();npcapInstaller.destroy();replay.destroy();});
