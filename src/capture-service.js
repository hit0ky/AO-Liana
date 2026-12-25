import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PhotonDecoder } from './photon-capture.js';
import { AlbionTracker } from './albion-tracker.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const MAX_RECORD = 65535 + 12;
const MAX_BUFFER = 1024 * 1024;
const READY_TIMEOUT_MS = 60000;
const LIST_TIMEOUT_MS = 10000;

function loadItemIndex() {
  try {
    return JSON.parse(readFileSync(path.join(root, 'data', 'item-index.json'), 'utf8'));
  } catch {
    return {};
  }
}

function loadSpellEffects() {
  try {
    return JSON.parse(readFileSync(path.join(root, 'data', 'spell-effects.json'), 'utf8'));
  } catch {
    return null;
  }
}

function cleanAdapterName(value) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 260) : '';
}

function gearupInstalled() {
  const systemRoot = process.env.SystemRoot || process.env.windir || '';
  return systemRoot ? existsSync(path.join(systemRoot, 'System32', 'drivers', 'gunetfilter.sys')) : false;
}

export function pickAdapter(adapters) {
  let best = null;
  let bestScore = -Infinity;
  for (const adapter of adapters || []) {
    if (adapter.loopback || !adapter.up || !adapter.running) continue;
    const desc = String(adapter.description || '');
    let score = 0;
    if (adapter.wireless) score += 20;
    if (adapter.defaultRoute) score += 150;
    if (/wi-?fi|wireless|wlan|rz616|mediatek|intel.*wi/i.test(desc)) score += 30;
    if (/ethernet|gbe|realtek|pcie/i.test(desc)) score += 10;
    if ((adapter.ipv4 || []).some(ip => ip && !ip.startsWith('169.254.'))) score += 15;
    if (/wan miniport/i.test(desc)) score -= 100;
    if (/bluetooth|wi-fi direct/i.test(desc)) score -= 80;
    if (/virtual|vpn|tap|tun|hyper-v|vmware|virtualbox|radmin|wintun|docker|loopback|windivert|zapret|goodbye.?dpi|byedpi|cloudflare|warp|gear\s*up|gearup|gunet/i.test(desc)) score -= 60;
    if (score > bestScore) {
      bestScore = score;
      best = adapter;
    }
  }
  return best;
}

export function createCaptureService({
  rootDir = root,
  helperPath = process.env.AO_LIANA_CAPTURE_HOST || '',
  itemIndex = null,
  spellEffects = null,
  namesCachePath = '',
  namesSaveDelay = 1000,
  statsPath = '',
  statsSaveDelay = 1000,
  preferencePath = '',
  onLoot = null,
  onTrade = null,
  onClusterChange = null,
  spawnImpl = spawn
} = {}) {
  const devHelper = path.join(rootDir, 'desktop', 'capture-host.exe');
  const index = itemIndex || loadItemIndex();
  const spells = spellEffects || loadSpellEffects();
  let decoder = new PhotonDecoder();
  let tracker = new AlbionTracker({ itemIndex: index, spellEffects: spells });
  let namesSaveTimer = null;
  if (namesCachePath) {
    try { tracker.importNames(JSON.parse(readFileSync(namesCachePath, 'utf8'))); } catch {}
  }
  function saveNames() {
    if (!namesCachePath) return;
    if (namesSaveTimer) { clearTimeout(namesSaveTimer); namesSaveTimer = null; }
    try {
      mkdirSync(path.dirname(namesCachePath), { recursive: true });
      writeFileSync(namesCachePath, JSON.stringify(tracker.exportNames()));
      tracker.namesDirty = false;
    } catch {}
  }
  tracker.onNamesChanged = () => {
    if (!namesCachePath || namesSaveTimer) return;
    namesSaveTimer = setTimeout(() => {
      namesSaveTimer = null;
      saveNames();
    }, namesSaveDelay);
    namesSaveTimer.unref?.();
  };
  let trackedMs = 0;
  let trackingSince = 0;
  let statsSaveTimer = null;
  let statsPersistTimer = null;
  if (statsPath) {
    try {
      const saved = JSON.parse(readFileSync(statsPath, 'utf8'));
      if (saved && typeof saved === 'object') {
        tracker.importStats(saved.stats);
        const ms = Number(saved.trackedMs);
        if (Number.isFinite(ms) && ms > 0) trackedMs = Math.round(ms);
      }
    } catch {}
  }
  function trackingElapsed() {
    return trackedMs + (trackingSince ? Math.max(0, Date.now() - trackingSince) : 0);
  }
  function freezeTracking() {
    if (!trackingSince) return;
    trackedMs += Math.max(0, Date.now() - trackingSince);
    trackingSince = 0;
  }
  function persistStats() {
    if (!statsPath) return;
    if (statsSaveTimer) { clearTimeout(statsSaveTimer); statsSaveTimer = null; }
    try {
      mkdirSync(path.dirname(statsPath), { recursive: true });
      writeFileSync(statsPath, JSON.stringify({ version: 1, savedAt: Date.now(), trackedMs: Math.round(trackingElapsed()), stats: tracker.exportStats() }));
    } catch {}
  }
  function scheduleStatsSave() {
    if (!statsPath || statsSaveTimer) return;
    statsSaveTimer = setTimeout(() => {
      statsSaveTimer = null;
      persistStats();
    }, statsSaveDelay);
    statsSaveTimer.unref?.();
  }
  tracker.onStatsChanged = scheduleStatsSave;
  let preferredAdapter = '';
  let backendMode = 'npcap';
  if (preferencePath) {
    try {
      const saved = JSON.parse(readFileSync(preferencePath, 'utf8'));
      if (saved && typeof saved.adapter === 'string') preferredAdapter = cleanAdapterName(saved.adapter);
      if (saved && saved.backend === 'windivert') backendMode = 'windivert';
    } catch {}
  }
  function persistPreference() {
    if (!preferencePath) return;
    try {
      mkdirSync(path.dirname(preferencePath), { recursive: true });
      writeFileSync(preferencePath, JSON.stringify({ version: 1, adapter: preferredAdapter, backend: backendMode }));
    } catch {}
  }
  function setPreferredAdapter(name) {
    const next = cleanAdapterName(name);
    if (next !== preferredAdapter) {
      preferredAdapter = next;
      persistPreference();
    }
    return state();
  }
  function setBackend(name) {
    const next = name === 'windivert' || name === 'npcap' ? name : '';
    if (next && next !== backendMode) {
      backendMode = next;
      persistPreference();
    }
    return state();
  }
  async function selectBackend(name) {
    const before = backendMode;
    const next = setBackend(name);
    if (before === backendMode) return next;
    if (next.status === 'stopped') return next;
    return start();
  }
  async function selectAdapter(name) {
    const target = cleanAdapterName(name);
    const next = setPreferredAdapter(target);
    const inFlight = !!startingUp;
    if (next.status !== 'running' && next.status !== 'starting' && next.status !== 'error' && !inFlight) return next;
    if (backendMode === 'windivert') {
      // Picking an adapter (or Auto) means leaving WinDivert for the adapter-based Npcap backend.
      setBackend('npcap');
      return start(target);
    }
    if (next.status !== 'error' && !inFlight && target && next.adapter && next.adapter.name === target) return next;
    return start(target);
  }
  if (statsPath) {
    statsPersistTimer = setInterval(() => {
      if (trackingSince) persistStats();
    }, 5000);
    statsPersistTimer.unref?.();
  }
  tracker.onTrade = trade => {
    if (typeof onTrade !== 'function') return;
    try { onTrade(trade); } catch {}
  };
  tracker.onClusterChange = () => {
    if (typeof onClusterChange !== 'function') return;
    try { onClusterChange(); } catch {}
  };
  let child = null;
  let stdoutBuffer = Buffer.alloc(0);
  let stderrBuffer = '';
  let status = 'stopped';
  let backend = '';
  let adapter = null;
  let error = '';
  let errorDetail = '';
  let startedAt = 0;
  let lastPacketAt = 0;
  let stopRequested = false;
  let adaptersCache = null;
  let adaptersCacheAt = 0;
  let readyWaiter = null;
  let startingUp = null;
  let pendingStart = null;
  let startToken = 0;
  let windivertServer = null;
  let windivertSocket = null;
  let windivertProbeCache = null;
  let windivertProbeAt = 0;
  let windivertProbePending = null;

  const helper = () => {
    if (helperPath) return helperPath;
    try {
      readFileSync(devHelper);
      return devHelper;
    } catch {
      return path.join(rootDir, 'capture-host.exe');
    }
  };

  function setError(code, message = '') {
    freezeTracking();
    scheduleStatsSave();
    status = 'error';
    error = code;
    errorDetail = message || '';
    if (readyWaiter) {
      const done = readyWaiter;
      readyWaiter = null;
      done('error');
    }
  }

  function runList() {
    return new Promise(resolve => {
      let out = '';
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      let proc;
      try {
        proc = spawnImpl(helper(), ['--list'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        finish({ ok: false, adapters: [], error: 'helper_missing', message: e.message, probe: null });
        return;
      }
      const timer = setTimeout(() => {
        try { proc.kill(); } catch {}
        finish({ ok: false, adapters: [], error: 'list_timeout', message: '', probe: null });
      }, LIST_TIMEOUT_MS);
      timer.unref?.();
      proc.stdout?.on('data', chunk => { out += chunk.toString('utf8'); });
      proc.stderr?.on('data', () => {});
      proc.on('error', e => {
        clearTimeout(timer);
        finish({ ok: false, adapters: [], error: e.code === 'ENOENT' ? 'helper_missing' : 'helper_failed', message: e.message, probe: null });
      });
      proc.on('close', () => {
        clearTimeout(timer);
        try {
          const data = JSON.parse(out.trim());
          finish({ ok: !!data.ok, adapters: Array.isArray(data.adapters) ? data.adapters : [], error: data.error || '', message: data.message || '', backend: data.backend || '', probe: data.probe && typeof data.probe === 'object' ? data.probe : null });
        } catch {
          finish({ ok: false, adapters: [], error: 'helper_failed', message: 'Invalid helper output', probe: null });
        }
      });
    });
  }

  async function listAdapters(force = false) {
    const now = Date.now();
    if (!force && adaptersCache && now - adaptersCacheAt < 10000) return adaptersCache;
    const result = await runList();
    if (result.ok) {
      adaptersCache = result;
      adaptersCacheAt = now;
    }
    return result;
  }

  function handleDatagram(payload, timestamp) {
    lastPacketAt = timestamp;
    const messages = decoder.push(payload, timestamp);
    for (const message of messages) {
      const before = tracker.seq;
      try { tracker.handleMessage(message); }
      catch { decoder.stats.errors++; }
      if (typeof onLoot === 'function' && tracker.seq > before) {
        for (const row of tracker.lootSince(before)) {
          try { onLoot(row); }
          catch { }
        }
      }
    }
  }

  function consumeStdout(chunk) {
    stdoutBuffer = stdoutBuffer.length ? Buffer.concat([stdoutBuffer, chunk]) : chunk;
    let offset = 0;
    while (offset + 4 <= stdoutBuffer.length) {
      const recLen = stdoutBuffer.readUInt32BE(offset);
      if (recLen < 12 || recLen > MAX_RECORD) {
        stdoutBuffer = Buffer.alloc(0);
        decoder.stats.errors++;
        return;
      }
      if (offset + 4 + recLen > stdoutBuffer.length) break;
      const ts = Number(stdoutBuffer.readBigUInt64BE(offset + 4));
      const payload = stdoutBuffer.subarray(offset + 16, offset + 4 + recLen);
      handleDatagram(payload, ts);
      offset += 4 + recLen;
    }
    stdoutBuffer = offset ? stdoutBuffer.subarray(offset) : stdoutBuffer;
    if (stdoutBuffer.length > MAX_BUFFER) {
      stdoutBuffer = Buffer.alloc(0);
      decoder.stats.errors++;
    }
  }

  function handleHelperEvent(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.event === 'ready') {
      if (status === 'starting') {
        status = 'running';
        startedAt = Date.now();
        trackingSince = Date.now();
      }
      if (msg.backend && typeof msg.backend === 'string') backend = msg.backend;
      if (readyWaiter) {
        const done = readyWaiter;
        readyWaiter = null;
        done('ready');
      }
    } else if (msg.event === 'error') {
      setError(msg.code || 'capture_failed', msg.message || '');
    }
  }

  function consumeStderr(chunk) {
    stderrBuffer += chunk.toString('utf8');
    let newline;
    while ((newline = stderrBuffer.indexOf('\n')) >= 0) {
      const line = stderrBuffer.slice(0, newline).trim();
      stderrBuffer = stderrBuffer.slice(newline + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      handleHelperEvent(msg);
    }
  }

  function closeWindivertTransport() {
    const socket = windivertSocket;
    windivertSocket = null;
    if (socket) {
      try { socket.write('stop\n'); } catch {}
      try { socket.end(); } catch {}
      const timer = setTimeout(() => { try { socket.destroy(); } catch {} }, 1500);
      timer.unref?.();
    }
    const server = windivertServer;
    windivertServer = null;
    if (server) { try { server.close(); } catch {} }
  }

  function attachWindivertSocket(socket, initial, gen) {
    windivertSocket = socket;
    let buffer = initial && initial.length ? Buffer.from(initial) : Buffer.alloc(0);
    const onData = chunk => {
      if (gen !== startToken) return;
      buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
      let offset = 0;
      while (offset + 5 <= buffer.length) {
        const type = buffer[offset];
        const len = buffer.readUInt32BE(offset + 1);
        if ((type !== 1 && type !== 2) || len > MAX_BUFFER) {
          try { socket.destroy(); } catch {}
          return;
        }
        if (offset + 5 + len > buffer.length) break;
        const body = buffer.subarray(offset + 5, offset + 5 + len);
        offset += 5 + len;
        if (type === 1) {
          if (body.length) consumeStdout(Buffer.from(body));
        } else {
          let msg = null;
          try { msg = JSON.parse(body.toString('utf8')); } catch {}
          handleHelperEvent(msg);
        }
      }
      buffer = offset ? buffer.subarray(offset) : buffer;
      if (buffer.length > MAX_BUFFER) { try { socket.destroy(); } catch {} }
    };
    socket.on('data', onData);
    socket.on('error', () => {});
    socket.on('close', () => {
      if (windivertSocket === socket) windivertSocket = null;
      if (gen !== startToken) return;
      freezeTracking();
      if (readyWaiter) {
        const done = readyWaiter;
        readyWaiter = null;
        done('closed');
      }
      if (status === 'error') return;
      if (status === 'starting') {
        setError('windivert_failed', '');
      } else if (status === 'running') {
        status = 'stopped';
        scheduleStatsSave();
      }
    });
    if (buffer.length) onData(Buffer.alloc(0));
  }

  async function startWindivert(adapterName, token) {
    if (adapterName !== undefined) {
      const wanted = cleanAdapterName(adapterName);
      if (wanted) setPreferredAdapter(wanted);
    }
    adapter = { name: 'windivert', description: 'WinDivert' };
    status = 'starting';
    startedAt = 0;
    lastPacketAt = 0;
    const launchToken = crypto.randomBytes(16).toString('hex');
    const server = net.createServer();
    windivertServer = server;
    let settled = false;
    let resolveConn = null;
    const connPromise = new Promise(resolve => { resolveConn = resolve; });
    const finishConn = value => {
      if (settled) return;
      settled = true;
      resolveConn(value);
    };
    const dropServer = () => {
      if (windivertServer === server) windivertServer = null;
      try { server.close(); } catch {}
    };
    let resolveListen = null;
    server.on('error', () => {
      if (resolveListen) { const done = resolveListen; resolveListen = null; done(false); }
      finishConn(null);
      if (token === startToken && status === 'starting') setError('windivert_listen_failed', '');
      dropServer();
    });
    server.on('connection', socket => {
      if (token !== startToken || windivertSocket) { try { socket.destroy(); } catch {} return; }
      socket.setNoDelay?.(true);
      let hello = Buffer.alloc(0);
      const cleanup = () => {
        socket.removeListener('data', onData);
        socket.removeListener('error', onError);
        socket.removeListener('close', onClose);
        try { socket.destroy(); } catch {}
      };
      const onError = () => cleanup();
      const onClose = () => cleanup();
      const onData = chunk => {
        hello = hello.length ? Buffer.concat([hello, chunk]) : chunk;
        const nl = hello.indexOf(0x0a);
        if (nl < 0) {
          if (hello.length > 256) cleanup();
          return;
        }
        socket.removeListener('data', onData);
        socket.removeListener('error', onError);
        socket.removeListener('close', onClose);
        const line = hello.subarray(0, nl).toString('utf8').trim();
        const rest = hello.subarray(nl + 1);
        if (line !== 'AO-LIANA-WD ' + launchToken) {
          try { socket.destroy(); } catch {}
          finishConn(null);
          return;
        }
        attachWindivertSocket(socket, rest, token);
        finishConn(socket);
      };
      socket.on('data', onData);
      socket.on('error', onError);
      socket.on('close', onClose);
    });
    const listening = await new Promise(resolve => {
      resolveListen = resolve;
      try {
        server.listen(0, '127.0.0.1', () => {
          if (resolveListen) { const done = resolveListen; resolveListen = null; done(true); }
        });
      } catch {
        resolve(false);
      }
    });
    resolveListen = null;
    if (!listening || token !== startToken) {
      dropServer();
      if (token === startToken && status === 'starting') setError('windivert_listen_failed', '');
      return state();
    }
    const port = server.address().port;
    let proc = null;
    try {
      const probeDir = windivertProbeCache && typeof windivertProbeCache.dir === 'string' ? windivertProbeCache.dir : '';
      proc = spawnImpl(helper(), ['--capture-windivert', String(port), launchToken, probeDir], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      dropServer();
      setError(e.code === 'ENOENT' ? 'helper_missing' : 'helper_failed', e.message);
      return state();
    }
    child = proc;
    proc.stdout?.on('data', () => {});
    proc.stderr?.on('data', chunk => {
      if (token !== startToken) return;
      consumeStderr(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    proc.on('error', e => {
      if (token !== startToken) return;
      if (child === proc) child = null;
      finishConn(null);
      if (status === 'starting') setError(e.code === 'ENOENT' ? 'helper_missing' : 'helper_failed', e.message);
    });
    proc.on('close', () => {
      if (child === proc) child = null;
      finishConn(null);
      if (token !== startToken) return;
      if ((status === 'starting' || status === 'running') && !windivertSocket) {
        setError('windivert_failed', '');
      }
    });
    const timer = setTimeout(() => {
      if (token !== startToken) return;
      if (status === 'starting') {
        closeWindivertTransport();
        if (child) { try { child.kill(); } catch {} child = null; }
        setError('start_timeout', '');
      }
      finishConn(null);
    }, READY_TIMEOUT_MS);
    timer.unref?.();
    const socket = await connPromise;
    if (!socket) {
      clearTimeout(timer);
      closeWindivertTransport();
      if (child) { try { child.kill(); } catch {} child = null; }
      if (token === startToken && status === 'starting') setError('windivert_failed', '');
      return state();
    }
    if (token !== startToken) {
      clearTimeout(timer);
      try { socket.destroy(); } catch {}
      return state();
    }
    if (status === 'starting') {
      await new Promise(resolve => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (readyWaiter === finish) readyWaiter = null;
          resolve();
        };
        readyWaiter = finish;
        if (status !== 'starting') finish();
      });
    }
    clearTimeout(timer);
    return state();
  }

  function start(adapterName) {
    const explicit = adapterName !== undefined;
    const wanted = explicit ? cleanAdapterName(adapterName) : '';
    if (startingUp) {
      if (!explicit) return startingUp;
      if (pendingStart && pendingStart.explicit && pendingStart.target === wanted) return startingUp;
      const previous = startingUp;
      const next = previous.catch(() => {}).then(() => startInternal(adapterName));
      startingUp = next;
      pendingStart = { explicit: true, target: wanted };
      return next.finally(() => {
        if (startingUp === next) { startingUp = null; pendingStart = null; }
      });
    }
    const current = startInternal(adapterName);
    startingUp = current;
    pendingStart = { explicit, target: wanted };
    return current.finally(() => {
      if (startingUp === current) { startingUp = null; pendingStart = null; }
    });
  }

  async function startInternal(adapterName) {
    if (child || windivertSocket || windivertServer) stop();
    error = '';
    errorDetail = '';
    backend = '';
    stdoutBuffer = Buffer.alloc(0);
    stderrBuffer = '';
    stopRequested = false;
    const token = ++startToken;
    if (backendMode === 'windivert') return startWindivert(adapterName, token);
    const explicit = adapterName !== undefined;
    if (explicit) setPreferredAdapter(cleanAdapterName(adapterName));
    const list = await listAdapters();
    if (token !== startToken) return state();
    // Read the preference after listing adapters: a selection made while the helper was
    // enumerating adapters must win over the value captured before the await.
    let target = explicit ? cleanAdapterName(adapterName) : preferredAdapter;
    if (target) {
      adapter = { name: target, description: target };
      const match = list.ok ? list.adapters.find(a => a.name === target) : null;
      if (match) {
        adapter = { name: match.name, description: match.description };
      } else if (!explicit) {
        if (!list.ok) {
          status = 'error';
          error = list.error || 'helper_failed';
          errorDetail = list.message || '';
          adapter = null;
          return state();
        }
        const chosen = pickAdapter(list.adapters);
        if (!chosen) {
          status = 'error';
          error = 'no_adapter';
          adapter = null;
          return state();
        }
        adapter = { name: chosen.name, description: chosen.description };
        target = chosen.name;
      }
    } else {
      if (!list.ok) {
        status = 'error';
        error = list.error || 'helper_failed';
        errorDetail = list.message || '';
        adapter = null;
        return state();
      }
      const chosen = pickAdapter(list.adapters);
      if (!chosen) {
        status = 'error';
        error = 'no_adapter';
        adapter = null;
        return state();
      }
      adapter = { name: chosen.name, description: chosen.description };
      target = chosen.name;
    }
    status = 'starting';
    startedAt = 0;
    lastPacketAt = 0;
    const proc = spawnImpl(helper(), ['--capture', target], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child = proc;
    proc.stdout?.on('data', chunk => {
      if (child !== proc) return;
      consumeStdout(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    proc.stderr?.on('data', chunk => {
      if (child !== proc) return;
      consumeStderr(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    proc.on('error', e => {
      if (child !== proc) return;
      child = null;
      setError(e.code === 'ENOENT' ? 'helper_missing' : 'helper_failed', e.message);
    });
    proc.on('close', () => {
      if (child !== proc) return;
      child = null;
      freezeTracking();
      if (!stopRequested && status !== 'error') {
        status = 'stopped';
        scheduleStatsSave();
        if (readyWaiter) {
          const done = readyWaiter;
          readyWaiter = null;
          done('closed');
        }
      }
    });
    if (status === 'starting') {
      await new Promise(resolve => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (readyWaiter === done) readyWaiter = null;
          resolve();
        };
        readyWaiter = done;
        const timer = setTimeout(() => {
          if (status === 'starting' && child === proc) {
            try { proc.kill(); } catch {}
            child = null;
            setError('start_timeout', '');
          }
          done();
        }, READY_TIMEOUT_MS);
        proc.once('close', done);
        proc.once('error', done);
        if (status !== 'starting') done();
      });
    }
    return state();
  }

  function stop() {
    startToken++;
    stopRequested = true;
    freezeTracking();
    if (windivertSocket || windivertServer) closeWindivertTransport();
    const proc = child;
    child = null;
    if (proc) {
      try { proc.stdin?.write('stop\n'); } catch {}
      try { proc.stdin?.end(); } catch {}
      try { proc.kill(); } catch {}
    }
    if (status !== 'error') status = 'stopped';
    persistStats();
    if (readyWaiter) {
      const done = readyWaiter;
      readyWaiter = null;
      done('stopped');
    }
    return state();
  }

  function reset(scope = 'all') {
    const clean = ['loot', 'dps', 'stats', 'tracking', 'all'].includes(scope) ? scope : 'all';
    if (clean !== 'tracking') tracker.reset(clean);
    if (clean === 'stats' || clean === 'tracking' || clean === 'all') {
      trackedMs = 0;
      if (trackingSince) trackingSince = Date.now();
    }
    persistStats();
    return state();
  }

  function setIdentity(payload = {}) {
    const name = typeof payload.name === 'string' ? payload.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) : undefined;
    let objectId;
    if (payload.objectId !== undefined && payload.objectId !== null && payload.objectId !== '') {
      const raw = String(payload.objectId).trim();
      if (/^\d{1,20}$/.test(raw)) objectId = raw;
    }
    tracker.setIdentity({ name, objectId });
    return state();
  }

  function assignPlayer(payload = {}) {
    const name = typeof payload.name === 'string' ? payload.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 64) : '';
    const rawId = payload.objectId === undefined || payload.objectId === null ? '' : String(payload.objectId).trim();
    if (!name || !/^\d{1,20}$/.test(rawId) || /^0+$/.test(rawId)) return state();
    tracker.assignPlayer({ objectId: rawId, name });
    return state();
  }

  function buffs(now = Date.now()) {
    return tracker.buffs(now);
  }

  function state() {
    const now = Date.now();
    const traffic = {
      datagrams: decoder.stats.packets,
      events: decoder.stats.events,
      encrypted: decoder.stats.encrypted,
      fragments: decoder.stats.fragments,
      fragmentLosses: decoder.stats.fragmentLosses,
      errors: decoder.stats.errors
    };
    return {
      status,
      backend,
      backendMode,
      adapter,
      preferredAdapter,
      error,
      errorDetail,
      startedAt,
      lastPacketAt,
      trackingMs: Math.round(trackingElapsed()),
      traffic,
      ...tracker.snapshot({ now }),
      serverTime: now
    };
  }

  function summary() {
    const now = Date.now();
    return {
      status,
      backend,
      backendMode,
      adapter,
      preferredAdapter,
      error,
      errorDetail,
      startedAt,
      lastPacketAt,
      trackingMs: Math.round(trackingElapsed()),
      ...tracker.summary(now),
      serverTime: now
    };
  }

  function runWindivertProbe() {
    return new Promise(resolve => {
      let out = '';
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      let proc;
      try {
        proc = spawnImpl(helper(), ['--windivert-probe'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        finish({ ok: false, available: false, error: 'helper_missing', message: e.message });
        return;
      }
      const timer = setTimeout(() => {
        try { proc.kill(); } catch {}
        finish({ ok: false, available: false, error: 'probe_timeout', message: '' });
      }, LIST_TIMEOUT_MS);
      timer.unref?.();
      proc.stdout?.on('data', chunk => { out += chunk.toString('utf8'); });
      proc.stderr?.on('data', () => {});
      proc.on('error', e => {
        clearTimeout(timer);
        finish({ ok: false, available: false, error: e.code === 'ENOENT' ? 'helper_missing' : 'helper_failed', message: e.message });
      });
      proc.on('close', () => {
        clearTimeout(timer);
        try {
          const data = JSON.parse(out.trim());
          finish({
            ok: data.ok !== false,
            available: !!data.available,
            dllFound: !!data.dllFound,
            sysFound: !!data.sysFound,
            driverInstalled: !!data.driverInstalled,
            elevated: !!data.elevated,
            dir: typeof data.dir === 'string' ? data.dir : '',
            error: typeof data.error === 'string' ? data.error : '',
            message: typeof data.message === 'string' ? data.message : ''
          });
        } catch {
          finish({ ok: false, available: false, error: 'helper_failed', message: 'Invalid helper output' });
        }
      });
    });
  }

  function windivertProbe(force = false) {
    const now = Date.now();
    if (!force && windivertProbeCache && now - windivertProbeAt < 10000) return Promise.resolve(windivertProbeCache);
    if (!force && windivertProbePending) return windivertProbePending;
    const pending = runWindivertProbe().then(result => {
      if (windivertProbePending === pending) windivertProbePending = null;
      if (result.ok) {
        windivertProbeCache = result;
        windivertProbeAt = Date.now();
      }
      return result;
    });
    windivertProbePending = pending;
    return pending;
  }

  async function adapters() {
    const [result, wd] = await Promise.all([listAdapters(true), windivertProbe(true)]);
    const recommended = result.ok ? pickAdapter(result.adapters) : null;
    return { ok: result.ok, adapters: result.adapters || [], error: result.error || '', message: result.message || '', backend: result.backend || '', probe: result.probe || null, recommended: recommended ? recommended.name : '', windivert: wd, backendMode, gearup: gearupInstalled() };
  }

  function lootFeed(afterId = 0) {
    const pageSize = 12;
    const rows = tracker.lootFeed(afterId, { limit: pageSize + 1 });
    const more = rows.length > pageSize;
    const page = more ? rows.slice(0, pageSize) : rows;
    const cursor = more ? page[page.length - 1].id : Math.max(tracker.seq, Number(afterId) || 0);
    return { rows: page, cursor, more, at: Date.now() };
  }

  function destroy() {
    stop();
    if (statsPersistTimer) { clearInterval(statsPersistTimer); statsPersistTimer = null; }
    if (statsPath && statsSaveTimer) { clearTimeout(statsSaveTimer); statsSaveTimer = null; }
    if (namesCachePath && tracker.namesDirty) saveNames();
    else if (namesSaveTimer) { clearTimeout(namesSaveTimer); namesSaveTimer = null; }
  }

  return { start, stop, reset, setIdentity, assignPlayer, setPreferredAdapter, selectAdapter, setBackend, selectBackend, windivertProbe, state, summary, status: () => status, buffs, adapters, listAdapters, lootFeed, destroy, get helperPath() { return helper(); } };
}
