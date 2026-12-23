import test from 'node:test';
import assert from 'node:assert/strict';
import { createNpcapInstaller, pickNpcapVersion, resolveNpcapDownload, NPCAP_DEFAULT_VERSION } from '../src/npcap-install.js';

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
