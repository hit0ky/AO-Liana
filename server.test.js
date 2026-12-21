import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

test('local application serves data and validates requests', async () => {
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', AVALON_DISABLE_REFRESH:'1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const address = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code => reject(new Error('Server exited: ' + code)));
      child.stdout.on('data', chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) resolve(match[0]);
      });
    });
    const home = await fetch(address);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /AO Liana/);
    const zones = await (await fetch(address + '/data/zones.json')).json();
    assert.ok(Object.keys(zones).length > 100);
    const recipes = await (await fetch(address + '/data/recipes.json')).json();
    assert.ok(recipes.some(r => r.uniquename === 'T4_BAG'));
    assert.equal((await fetch(address + '/assets/T4_BAG.png')).status, 200);
    assert.equal((await fetch(address + '/api/search?q=x')).status, 400);
    assert.equal((await fetch(address + '/api/prices?ids=bad')).status, 400);
    assert.equal((await fetch(address + '/api/search?region=unknown&q=test')).status, 400);
    assert.equal((await fetch(address + '/missing')).status, 404);
  } finally { child.kill(); }
});
