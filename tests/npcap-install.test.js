import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createNpcapInstaller, pickNpcapVersion, resolveNpcapDownload, runNpcapDownload, runNpcapUninstall, NPCAP_DEFAULT_VERSION, NPCAP_INSTALL_FLAGS } from '../src/npcap-install.js';

test('Npcap download resolution uses the newest official installer version', () => {
  assert.equal(pickNpcapVersion(''), NPCAP_DEFAULT_VERSION);
  assert.equal(pickNpcapVersion('no links here'), NPCAP_DEFAULT_VERSION);
  assert.equal(pickNpcapVersion('npcap-1.90.exe and npcap-1.80.exe'), '1.90');
  assert.equal(pickNpcapVersion('npcap-1.9.exe npcap-1.10.exe'), '1.10');
  assert.deepEqual(resolveNpcapDownload('npcap-1.92.exe'), {
    version: '1.92',
    url: 'https://npcap.com/dist/npcap-1.92.exe'
  });
  assert.deepEqual(resolveNpcapDownload(''), {
    version: NPCAP_DEFAULT_VERSION,
    url: 'https://npcap.com/dist/npcap-' + NPCAP_DEFAULT_VERSION + '.exe'
  });
});

test('Npcap install flags enable WinPcap compatibility, allow non-admin capture and skip extra prompts', () => {
  assert.match(NPCAP_INSTALL_FLAGS, /\/winpcap_mode=enforced/);
  assert.match(NPCAP_INSTALL_FLAGS, /\/admin_only=disabled/);
  assert.match(NPCAP_INSTALL_FLAGS, /\/loopback_support=disabled/);
  assert.match(NPCAP_INSTALL_FLAGS, /\/dot11_support=disabled/);
  assert.match(NPCAP_INSTALL_FLAGS, /\/force/);
});

test('Npcap installer downloads, verifies, installs and detects Npcap automatically', async () => {
  const events = [];
  let checks = 0;
  let launched = null;
  let notified = 0;
  const installer = createNpcapInstaller({
    dataDir: 'test-data',
    scriptPath: 'fake-script.ps1',
    fetchHomepage: async () => {
      events.push('homepage');
      return 'npcap-1.91.exe';
    },
    download: async (url, dest) => {
      events.push('download:' + url);
      optionsDest = dest;
      return 200000;
    },
    launchScript: async args => {
      events.push('launch');
      launched = args;
      return { ok: true, status: 'installed', exitCode: 0, message: '' };
    },
    checkInstalled: async () => {
      checks++;
      events.push('check');
      return checks === 3;
    },
    onInstalled: () => { notified++; },
    checkAttempts: 3,
    checkDelayMs: 0,
    delay: async () => {}
  });
  let optionsDest = '';
  const state = await installer.install();
  assert.equal(state.status, 'installed');
  assert.equal(state.busy, false);
  assert.equal(state.version, '1.91');
  assert.equal(state.url, 'https://npcap.com/dist/npcap-1.91.exe');
  assert.equal(state.error, '');
  assert.equal(checks, 3);
  assert.equal(notified, 1);
  assert.equal(launched.scriptPath, 'fake-script.ps1');
  assert.match(launched.setupPath, /npcap-setup\.exe$/);
  assert.equal(optionsDest, launched.setupPath);
  assert.deepEqual(events, ['check', 'homepage', 'download:https://npcap.com/dist/npcap-1.91.exe', 'launch', 'check', 'check']);
});

test('Npcap installer skips downloading when Npcap is already detected', async () => {
  let downloaded = 0;
  let launches = 0;
  let notified = 0;
  const installer = createNpcapInstaller({
    dataDir: 'test-data',
    fetchHomepage: async () => { throw new Error('should not fetch'); },
    download: async () => { downloaded++; },
    launchScript: async () => { launches++; return { ok: true, status: 'installed' }; },
    checkInstalled: async () => true,
    onInstalled: () => { notified++; }
  });
  const state = await installer.install();
  assert.equal(state.status, 'installed');
  assert.equal(downloaded, 0);
  assert.equal(launches, 0);
  assert.equal(notified, 1);
});

test('Npcap installer reports download, signature, cancellation and detection failures', async () => {
  const base = {
    dataDir: 'test-data',
    fetchHomepage: async () => 'npcap-1.90.exe',
    checkDelayMs: 0,
    delay: async () => {}
  };
  const downloadFailed = createNpcapInstaller({
    ...base,
    download: async () => { throw new Error('offline'); },
    checkInstalled: async () => false
  });
  const downState = await downloadFailed.install();
  assert.equal(downState.status, 'error');
  assert.equal(downState.error, 'download_failed');
  assert.equal(downState.message, 'offline');

  const verifyFailed = createNpcapInstaller({
    ...base,
    download: async () => 200000,
    launchScript: async () => ({ ok: false, status: 'verify_failed', exitCode: 3, message: 'bad signature' }),
    checkInstalled: async () => false
  });
  const verifyState = await verifyFailed.install();
  assert.equal(verifyState.status, 'error');
  assert.equal(verifyState.error, 'verify_failed');
  assert.equal(verifyState.message, 'bad signature');

  let notified = 0;
  const cancelled = createNpcapInstaller({
    ...base,
    download: async () => 200000,
    launchScript: async () => ({ ok: false, status: 'cancelled', exitCode: 1223, message: 'Canceled' }),
    checkInstalled: async () => false,
    onInstalled: () => { notified++; }
  });
  const cancelState = await cancelled.install();
  assert.equal(cancelState.status, 'cancelled');
  assert.equal(cancelState.error, 'cancelled');
  assert.equal(cancelState.busy, false);
  assert.equal(notified, 0);

  let checks = 0;
  const notDetected = createNpcapInstaller({
    ...base,
    download: async () => 200000,
    launchScript: async () => ({ ok: true, status: 'installed', exitCode: 0 }),
    checkInstalled: async () => { checks++; return false; },
    checkAttempts: 2
  });
  const notDetectedState = await notDetected.install();
  assert.equal(notDetectedState.status, 'error');
  assert.equal(notDetectedState.error, 'not_detected');
  assert.equal(checks, 3);

  let rebootChecks = 0;
  const rebootInstaller = createNpcapInstaller({
    ...base,
    download: async () => 200000,
    launchScript: async () => ({ ok: true, status: 'installed', exitCode: 3010, rebootRequired: true }),
    checkInstalled: async () => { rebootChecks++; return rebootChecks > 1; }
  });
  const rebootState = await rebootInstaller.install();
  assert.equal(rebootState.status, 'installed');
  assert.equal(rebootState.rebootRequired, true);
});

test('Npcap installer exposes progress while running and ignores duplicate starts', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let downloads = 0;
  let notified = 0;
  const installer = createNpcapInstaller({
    dataDir: 'test-data',
    fetchHomepage: async () => 'npcap-1.93.exe',
    download: async () => { downloads++; await gate; return 200000; },
    launchScript: async () => ({ ok: true, status: 'installed', exitCode: 0 }),
    checkInstalled: async () => false,
    onInstalled: () => { notified++; },
    checkAttempts: 1,
    checkDelayMs: 0
  });
  const first = installer.start();
  assert.equal(first.status, 'downloading');
  assert.equal(first.busy, true);
  const second = installer.start();
  assert.equal(second.busy, true);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(downloads, 1);
  release();
  const done = await installer.wait();
  assert.equal(done.status, 'error');
  assert.equal(done.error, 'not_detected');
  assert.equal(notified, 0);
  assert.equal(downloads, 1);
});

test('Npcap installer downloads through the Windows system proxy first and falls back to direct fetch', async () => {
  const calls = [];
  let systemChecks = 0;
  const viaSystem = createNpcapInstaller({
    dataDir: 'test-data',
    fetchHomepage: async () => 'npcap-1.90.exe',
    downloadSystem: async (url, dest) => {
      calls.push('system:' + url + ':' + dest);
      return { ok: true, status: 'downloaded', size: 123456 };
    },
    fetchImpl: async () => { calls.push('fetch'); throw new Error('should not fetch'); },
    launchScript: async () => ({ ok: true, status: 'installed', exitCode: 0 }),
    checkInstalled: async () => { systemChecks++; return systemChecks > 1; },
    checkAttempts: 1
  });
  const systemState = await viaSystem.install();
  assert.equal(systemState.status, 'installed');
  assert.equal(systemState.source, 'download');
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^system:https:\/\/npcap\.com\/dist\/npcap-1\.90\.exe:/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'ao-liana-npcap-'));
  try {
    const order = [];
    let fallbackChecks = 0;
    const fallback = createNpcapInstaller({
      dataDir: dir,
      fetchHomepage: async () => '',
      downloadSystem: async () => { order.push('system'); throw new Error('proxy blocked'); },
      fetchImpl: async () => { order.push('fetch'); return new Response(Buffer.alloc(100001), { status: 200 }); },
      launchScript: async () => ({ ok: true, status: 'installed', exitCode: 0 }),
      checkInstalled: async () => { fallbackChecks++; return fallbackChecks > 1; },
      checkAttempts: 1
    });
    const fallbackState = await fallback.install();
    assert.equal(fallbackState.status, 'installed');
    assert.equal(fallbackState.url, 'https://npcap.com/dist/npcap-' + NPCAP_DEFAULT_VERSION + '.exe');
    assert.deepEqual(order, ['system', 'fetch']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Npcap download script passes download arguments to PowerShell', async () => {
  const spawned = [];
  const spawnImpl = (cmd, args) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    spawned.push({ cmd, args });
    setImmediate(() => {
      child.stdout.emit('data', 'AO-LIANA-NPCAP:{"ok":true,"status":"downloaded","size":200000,"exitCode":0}\n');
      child.emit('close', 0);
    });
    return child;
  };
  const result = await runNpcapDownload('C:/script.ps1', 'https://npcap.com/dist/npcap-1.90.exe', 'C:/tmp/npcap-setup.exe', { spawnImpl });
  assert.equal(result.ok, true);
  assert.equal(result.size, 200000);
  assert.equal(spawned[0].cmd, 'powershell.exe');
  assert.deepEqual(spawned[0].args.slice(-4), ['-DownloadUrl', 'https://npcap.com/dist/npcap-1.90.exe', '-DownloadPath', 'C:/tmp/npcap-setup.exe']);
});

test('Npcap installer installs a manually selected installer file without downloading', async () => {
  const events = [];
  const installer = createNpcapInstaller({
    dataDir: 'test-data',
    fetchHomepage: async () => { events.push('homepage'); throw new Error('should not fetch'); },
    download: async () => { events.push('download'); throw new Error('should not download'); },
    launchScript: async args => {
      events.push('launch');
      assert.match(args.setupPath, /npcap-setup\.exe$/);
      return { ok: true, status: 'installed', exitCode: 0 };
    },
    checkInstalled: async () => { events.push('check'); return true; },
    onInstalled: () => { events.push('installed'); },
    checkAttempts: 1
  });
  const state = await installer.installPrepared();
  assert.equal(state.status, 'installed');
  assert.equal(state.source, 'file');
  assert.equal(state.version, '');
  assert.deepEqual(events, ['launch', 'check', 'installed']);
});

test('Npcap installer uninstalls through the script and allows installing again', async () => {
  const events = [];
  let checks = 0;
  const installer = createNpcapInstaller({
    dataDir: 'test-data',
    fetchHomepage: async () => 'npcap-1.90.exe',
    download: async () => 200000,
    launchUninstall: async args => {
      events.push('uninstall:' + args.scriptPath);
      return { ok: true, status: 'uninstalled', exitCode: 0 };
    },
    launchScript: async () => {
      events.push('install');
      return { ok: true, status: 'installed', exitCode: 0 };
    },
    checkInstalled: async () => { checks++; return checks > 1; },
    checkAttempts: 1,
    checkDelayMs: 0
  });
  const removed = await installer.uninstall();
  assert.equal(removed.status, 'uninstalled');
  assert.equal(removed.error, '');
  assert.equal(removed.busy, false);
  assert.equal(removed.exitCode, 0);
  const reinstalled = await installer.install();
  assert.equal(reinstalled.status, 'installed');
  assert.equal(reinstalled.error, '');
  assert.deepEqual(events, ['uninstall:' + installer.scriptPath, 'install']);
});

test('Npcap installer reports uninstall cancellation, missing uninstaller and incomplete removal', async () => {
  const base = { dataDir: 'test-data', checkInstalled: async () => false };
  const cancelled = createNpcapInstaller({
    ...base,
    launchUninstall: async () => ({ ok: false, status: 'cancelled', exitCode: 1223, message: 'Canceled' })
  });
  const cancelledState = await cancelled.uninstall();
  assert.equal(cancelledState.status, 'cancelled');
  assert.equal(cancelledState.error, 'uninstall_cancelled');
  assert.equal(cancelledState.busy, false);

  for (const [resultStatus, expectedError] of [['uninstaller_missing', 'uninstaller_missing'], ['not_removed', 'not_removed'], ['weird', 'uninstall_failed']]) {
    const failed = createNpcapInstaller({
      ...base,
      launchUninstall: async () => ({ ok: false, status: resultStatus, exitCode: 4, message: 'failed' })
    });
    const failedState = await failed.uninstall();
    assert.equal(failedState.status, 'error');
    assert.equal(failedState.error, expectedError);
    assert.equal(failedState.message, 'failed');
  }

  const thrown = createNpcapInstaller({
    ...base,
    launchUninstall: async () => { throw new Error('powershell missing'); }
  });
  const thrownState = await thrown.uninstall();
  assert.equal(thrownState.status, 'error');
  assert.equal(thrownState.error, 'uninstall_failed');
  assert.equal(thrownState.message, 'powershell missing');
});

test('Npcap uninstall exposes progress while running, ignores duplicates and supports reboot results', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let launches = 0;
  const installer = createNpcapInstaller({
    dataDir: 'test-data',
    launchUninstall: async () => { launches++; await gate; return { ok: true, status: 'uninstalled', exitCode: 3010, rebootRequired: true }; }
  });
  const first = installer.startUninstall();
  assert.equal(first.status, 'uninstalling');
  assert.equal(first.busy, true);
  const second = installer.startUninstall();
  assert.equal(second.status, 'uninstalling');
  assert.equal(second.busy, true);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(launches, 1);
  release();
  const done = await installer.wait();
  assert.equal(done.status, 'uninstalled');
  assert.equal(done.rebootRequired, true);
  assert.equal(done.busy, false);
  assert.equal(launches, 1);
});

test('Npcap uninstall script passes the uninstall switch to PowerShell', async () => {
  const spawned = [];
  const spawnImpl = (cmd, args) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    spawned.push({ cmd, args });
    setImmediate(() => {
      child.stdout.emit('data', 'AO-LIANA-NPCAP:{"ok":true,"status":"uninstalled","exitCode":0}\n');
      child.emit('close', 0);
    });
    return child;
  };
  const result = await runNpcapUninstall('C:/script.ps1', { spawnImpl });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'uninstalled');
  assert.equal(spawned[0].cmd, 'powershell.exe');
  assert.deepEqual(spawned[0].args.slice(-1), ['-Uninstall']);
});
