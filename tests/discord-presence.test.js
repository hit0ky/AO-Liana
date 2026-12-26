import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectDiscordProcesses, createDiscordPresence, DISCORD_PROCESS_NAMES } from '../src/discord-presence.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('detectDiscordProcesses recognizes Discord clients and ignores other processes', () => {
  assert.deepEqual([...DISCORD_PROCESS_NAMES], ['discord', 'discordptb', 'discordcanary', 'discorddevelopment']);
  const tasklist = '"Discord.exe","1234","Console","1","120 000 K"\r\n"chrome.exe","4321","Console","1","200 000 K"\r\n';
  assert.equal(detectDiscordProcesses(tasklist, 'win32'), true);
  assert.equal(detectDiscordProcesses('"DiscordPTB.exe","1","Console","1","1 K"', 'win32'), true);
  assert.equal(detectDiscordProcesses('"DiscordCanary.exe","1","Console","1","1 K"', 'win32'), true);
  assert.equal(detectDiscordProcesses('"DiscordDevelopment.exe","1","Console","1","1 K"', 'win32'), true);
  assert.equal(detectDiscordProcesses('"chrome.exe","1","Console","1","1 K"\r\n"discord-updater.exe","2","Console","1","1 K"', 'win32'), false);
  assert.equal(detectDiscordProcesses('"notdiscord.exe","1","Console","1","1 K"', 'win32'), false);
  assert.equal(detectDiscordProcesses('/opt/discord/Discord.exe\n', 'linux'), true);
  assert.equal(detectDiscordProcesses('/usr/bin/chrome\n', 'linux'), false);
  assert.equal(detectDiscordProcesses('', 'win32'), false);
});

test('discord presence scans processes with tasklist and returns a safe result', async () => {
  const calls = [];
  const presence = createDiscordPresence({
    platform: 'win32',
    timeoutMs: 1234,
    now: () => 42,
    execFileImpl: (command, args, options, callback) => {
      calls.push({ command, args, options });
      callback(null, '"Discord.exe","1234","Console","1","120 000 K"\r\n');
    }
  });
  const result = await presence.check();
  assert.deepEqual(result, { running: true, checked: true, checkedAt: 42, error: '' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, 'tasklist');
  assert.deepEqual(calls[0].args, ['/FO', 'CSV', '/NH']);
  assert.equal(calls[0].options.windowsHide, true);
  assert.equal(calls[0].options.timeout, 1234);
  assert.equal(calls[0].options.maxBuffer, 2 * 1024 * 1024);
});

test('discord presence reports a missing client and handles scan errors', async () => {
  const idle = createDiscordPresence({
    platform: 'win32',
    now: () => 9,
    execFileImpl: (command, args, options, callback) => callback(null, '"chrome.exe","1","Console","1","1 K"\r\n')
  });
  assert.deepEqual(await idle.check(), { running: false, checked: true, checkedAt: 9, error: '' });

  const failed = createDiscordPresence({
    platform: 'win32',
    now: () => 10,
    execFileImpl: (command, args, options, callback) => {
      const error = new Error('missing');
      error.code = 'ENOENT';
      callback(error);
    }
  });
  assert.deepEqual(await failed.check(), { running: false, checked: false, checkedAt: 10, error: 'ENOENT' });
});

test('discord presence deduplicates concurrent scans', async () => {
  let calls = 0;
  const presence = createDiscordPresence({
    platform: 'win32',
    execFileImpl: (command, args, options, callback) => {
      calls++;
      setTimeout(() => callback(null, '"Discord.exe","1","Console","1","1 K"'), 5);
    }
  });
  const [first, second] = await Promise.all([presence.check(), presence.check()]);
  assert.equal(calls, 1);
  assert.equal(first.running, true);
  assert.equal(second.running, true);
});

test('presence API serves Discord status and rejects writes', async () => {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
    env: {
      ...process.env,
      PORT: '0',
      AVALON_DISABLE_REFRESH: '1',
      AO_LIANA_CAPTURE_HOST: path.join(root, '__missing_capture_host__.exe'),
      AO_LIANA_DESKTOP: '0',
      AO_LIANA_DISCORD_PRESENCE: '0'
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
    const response = await fetch(address + '/api/discord/presence');
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.running, false);
    assert.equal(body.checked, true);
    assert.equal(typeof body.checkedAt, 'number');
    assert.equal(body.error, '');
    assert.equal((await fetch(address + '/api/discord/presence', { method: 'POST' })).status, 405);
  } finally {
    if (child.exitCode === null) {
      await new Promise(resolve => {
        child.once('exit', resolve);
        child.kill();
      });
    }
  }
});
