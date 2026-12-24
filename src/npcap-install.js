import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const moduleRoot = path.dirname(fileURLToPath(import.meta.url));
export const NPCAP_HOMEPAGE = 'https://npcap.com/';
export const NPCAP_DEFAULT_VERSION = '1.90';
export const NPCAP_DOWNLOAD_BASE = 'https://npcap.com/dist/';
export const NPCAP_INSTALL_FLAGS = '/winpcap_mode=enforced /admin_only=disabled /loopback_support=disabled /dot11_support=disabled /force';

function compareVersions(a, b) {
  const left = String(a).split('.').map(Number);
  const right = String(b).split('.').map(Number);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

export function pickNpcapVersion(html) {
  let best = '';
  for (const match of String(html || '').matchAll(/npcap-(\d+(?:\.\d+)+)\.exe/gi)) {
    const version = match[1];
    if (!best || compareVersions(version, best) > 0) best = version;
  }
  return best || NPCAP_DEFAULT_VERSION;
}

export function resolveNpcapDownload(html) {
  const version = pickNpcapVersion(html);
  return { version, url: NPCAP_DOWNLOAD_BASE + 'npcap-' + version + '.exe' };
}

async function fetchText(url, fetchImpl) {
  const response = await fetchImpl(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'AO-Liana' }
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.text();
}

async function downloadFile(url, dest, fetchImpl) {
  const response = await fetchImpl(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
    headers: { 'User-Agent': 'AO-Liana', Accept: 'application/octet-stream' }
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (!response.body) throw new Error('Empty installer response');
  await mkdir(path.dirname(dest), { recursive: true });
  const temp = dest + '.part';
  await rm(temp, { force: true });
  await pipeline(Readable.fromWeb(response.body), createWriteStream(temp));
  const info = await stat(temp);
  if (info.size < 100000) {
    await rm(temp, { force: true });
    throw new Error('Installer download is too small');
  }
  await rm(dest, { force: true });
  await rename(temp, dest);
  return info.size;
}

function runNpcapPowerShell(scriptPath, scriptArgs, { spawnImpl = spawn, timeoutMs = 20 * 60 * 1000, timeoutError = 'Npcap installer timed out' } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnImpl('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...scriptArgs], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (error) {
      reject(error);
      return;
    }
    let out = '';
    let err = '';
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish(reject, Object.assign(new Error(timeoutError), { code: 'install_failed' }));
    }, timeoutMs);
    timer.unref?.();
    child.stdout?.on('data', chunk => { out += String(chunk); });
    child.stderr?.on('data', chunk => { err += String(chunk); });
    child.on('error', error => finish(reject, error));
    child.on('close', code => {
      let result = null;
      for (const line of out.split(/\r?\n/)) {
        const marker = line.indexOf('AO-LIANA-NPCAP:');
        if (marker < 0) continue;
        try { result = JSON.parse(line.slice(marker + 'AO-LIANA-NPCAP:'.length)); } catch {}
      }
      if (result) finish(resolve, { ...result, exitCode: result.exitCode ?? code });
      else finish(reject, new Error(err.trim() || ('Npcap installer failed with exit code ' + code)));
    });
  });
}

export function runNpcapScript(scriptPath, setupPath, options = {}) {
  return runNpcapPowerShell(scriptPath, ['-SetupPath', setupPath], options);
}

export function runNpcapDownload(scriptPath, url, dest, { spawnImpl = spawn, timeoutMs = 3 * 60 * 1000 } = {}) {
  return runNpcapPowerShell(scriptPath, ['-DownloadUrl', url, '-DownloadPath', dest], {
    spawnImpl,
    timeoutMs,
    timeoutError: 'Npcap download timed out'
  });
}

export function runNpcapUninstall(scriptPath, { spawnImpl = spawn, timeoutMs = 5 * 60 * 1000 } = {}) {
  return runNpcapPowerShell(scriptPath, ['-Uninstall'], {
    spawnImpl,
    timeoutMs,
    timeoutError: 'Npcap uninstall timed out'
  });
}

export function createNpcapInstaller({
  dataDir = '',
  scriptPath = path.join(moduleRoot, 'npcap-install.ps1'),
  fetchImpl = (...args) => fetch(...args),
  fetchHomepage = () => fetchText(NPCAP_HOMEPAGE, fetchImpl),
  download: customDownload = null,
  downloadSystem = (url, dest) => runNpcapDownload(scriptPath, url, dest),
  launchScript = ({ scriptPath: targetScript, setupPath: targetSetup }) => runNpcapScript(targetScript, targetSetup),
  launchUninstall = ({ scriptPath: targetScript }) => runNpcapUninstall(targetScript),
  checkInstalled = async () => false,
  onInstalled = null,
  checkAttempts = 3,
  checkDelayMs = 600,
  delay = ms => new Promise(resolve => setTimeout(resolve, ms))
} = {}) {
  const setupPath = path.join(dataDir || path.join(os.tmpdir(), 'ao-liana'), 'npcap-setup.exe');
  const download = customDownload || (async (url, dest) => {
    let systemError = null;
    try {
      const result = await downloadSystem(url, dest);
      if (result?.ok) return Number(result.size) || 0;
      systemError = new Error(result?.message || 'Installer download failed');
    } catch (error) {
      systemError = error;
    }
    try {
      return await downloadFile(url, dest, fetchImpl);
    } catch (error) {
      throw systemError || error;
    }
  });
  let state = { status: 'idle', error: '', message: '', version: '', url: '', source: '', exitCode: 0, rebootRequired: false, updatedAt: 0 };
  let job = null;
  const busy = () => state.status === 'downloading' || state.status === 'installing' || state.status === 'uninstalling';
  const snapshot = () => ({ ...state, busy: busy() });
  const set = patch => { state = { ...state, ...patch, updatedAt: Date.now() }; };

  async function finishLaunch(result) {
    if (result?.status === 'cancelled' || result?.status === 'uac_cancelled') {
      set({ status: 'cancelled', error: 'cancelled', message: result?.message || '', exitCode: result?.exitCode || 0 });
      return snapshot();
    }
    if (!result?.ok) {
      const code = result?.status === 'verify_failed' ? 'verify_failed' : 'install_failed';
      set({ status: 'error', error: code, message: result?.message || '', exitCode: result?.exitCode || 0 });
      return snapshot();
    }
    let found = false;
    const attempts = Math.max(1, Number(checkAttempts) || 1);
    for (let index = 0; index < attempts; index++) {
      if (index > 0 && checkDelayMs > 0) await delay(checkDelayMs);
      try { found = !!(await checkInstalled()); } catch { found = false; }
      if (found) break;
    }
    if (!found) {
      set({ status: 'error', error: 'not_detected', message: 'Npcap was installed but is not detected yet', exitCode: result?.exitCode || 0, rebootRequired: !!result?.rebootRequired });
      return snapshot();
    }
    set({ status: 'installed', error: '', message: '', exitCode: 0, rebootRequired: !!result?.rebootRequired });
    if (typeof onInstalled === 'function') { try { onInstalled(); } catch {} }
    return snapshot();
  }

  async function runInstall() {
    set({ status: 'downloading', error: '', message: '', version: '', url: '', source: 'download', exitCode: 0 });
    try {
      let detected = false;
      try { detected = !!(await checkInstalled()); } catch {}
      if (detected) {
        set({ status: 'installed', error: '', message: '', exitCode: 0 });
        if (typeof onInstalled === 'function') { try { onInstalled(); } catch {} }
        return snapshot();
      }
      let html = '';
      try { html = await fetchHomepage(); } catch {}
      const target = resolveNpcapDownload(html);
      set({ status: 'downloading', version: target.version, url: target.url });
      try {
        await download(target.url, setupPath);
      } catch (error) {
        throw Object.assign(new Error(error?.message || 'Installer download failed'), { code: 'download_failed' });
      }
      set({ status: 'installing', version: target.version, url: target.url });
      let result;
      try {
        result = await launchScript({ scriptPath, setupPath, version: target.version, url: target.url });
      } catch (error) {
        throw Object.assign(new Error(error?.message || 'Npcap installer failed'), { code: error?.code === 'cancelled' ? 'cancelled' : 'install_failed' });
      }
      return await finishLaunch(result);
    } catch (error) {
      set({ status: 'error', error: error?.code || 'install_failed', message: error?.message || '', exitCode: 0 });
      return snapshot();
    }
  }

  async function runPrepared() {
    set({ status: 'installing', error: '', message: '', version: '', url: '', source: 'file', exitCode: 0 });
    try {
      let result;
      try {
        result = await launchScript({ scriptPath, setupPath, version: '', url: '' });
      } catch (error) {
        throw Object.assign(new Error(error?.message || 'Npcap installer failed'), { code: error?.code === 'cancelled' ? 'cancelled' : 'install_failed' });
      }
      return await finishLaunch(result);
    } catch (error) {
      set({ status: 'error', error: error?.code || 'install_failed', message: error?.message || '', exitCode: 0 });
      return snapshot();
    }
  }

  async function runUninstall() {
    set({ status: 'uninstalling', error: '', message: '', version: '', url: '', source: '', exitCode: 0, rebootRequired: false });
    try {
      let result;
      try {
        result = await launchUninstall({ scriptPath });
      } catch (error) {
        throw Object.assign(new Error(error?.message || 'Npcap uninstall failed'), { code: error?.code === 'cancelled' ? 'uninstall_cancelled' : 'uninstall_failed' });
      }
      if (result?.status === 'cancelled' || result?.status === 'uac_cancelled') {
        set({ status: 'cancelled', error: 'uninstall_cancelled', message: result?.message || '', exitCode: result?.exitCode || 0 });
        return snapshot();
      }
      if (!result?.ok) {
        const code = ['uninstaller_missing', 'not_removed', 'uninstall_failed'].includes(result?.status) ? result.status : 'uninstall_failed';
        set({ status: 'error', error: code, message: result?.message || '', exitCode: result?.exitCode || 0 });
        return snapshot();
      }
      set({ status: 'uninstalled', error: '', message: '', exitCode: 0, rebootRequired: !!result?.rebootRequired });
      return snapshot();
    } catch (error) {
      set({ status: 'error', error: error?.code || 'uninstall_failed', message: error?.message || '', exitCode: 0 });
      return snapshot();
    }
  }

  function begin(runner) {
    if (job) return snapshot();
    job = runner()
      .catch(error => {
        set({ status: 'error', error: error?.code || 'install_failed', message: error?.message || '' });
        return snapshot();
      })
      .finally(() => { job = null; });
    return snapshot();
  }

  function start() {
    return begin(runInstall);
  }

  async function install() {
    start();
    await job;
    return snapshot();
  }

  function startPrepared() {
    return begin(runPrepared);
  }

  async function installPrepared() {
    startPrepared();
    await job;
    return snapshot();
  }

  function startUninstall() {
    return begin(runUninstall);
  }

  async function uninstall() {
    startUninstall();
    await job;
    return snapshot();
  }

  function reset() {
    if (job) return snapshot();
    set({ status: 'idle', error: '', message: '', version: '', url: '', source: '', exitCode: 0, rebootRequired: false });
    return snapshot();
  }

  function wait() {
    return job ? job.then(() => snapshot()) : Promise.resolve(snapshot());
  }

  function destroy() {}

  return { start, install, startPrepared, installPrepared, startUninstall, uninstall, wait, reset, destroy, state: snapshot, get setupPath() { return setupPath; }, get scriptPath() { return scriptPath; } };
}
