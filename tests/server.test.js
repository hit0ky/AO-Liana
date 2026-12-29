import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('local application serves data and validates requests', async () => {
  const child = spawn(process.execPath, [path.join(root, 'src', 'server.js')], {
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
    const extra = await fetch(address + '/data/extra-recipes.json');
    assert.equal(extra.status, 200);
    assert.match(extra.headers.get('content-type'), /application\/json/);
    const extraRecipes = await extra.json();
    assert.ok(extraRecipes.some(r => r.uniquename === 'T4_2H_SHAPESHIFTER_AVALON'));
    assert.ok(extraRecipes.some(r => r.uniquename === 'T4_2H_SHAPESHIFTER_HELL'));
    assert.ok(extraRecipes.some(r => r.uniquename === 'T4_CAPEITEM_AVALON'));
    const spells = await (await fetch(address + '/data/spells.json')).json();
    assert.equal(spells.version, 1);
    assert.equal(spells.buffs['4081'], 'SPRINT');
    const bagAsset = await fetch(address + '/assets/T4_BAG.png');
    assert.equal(bagAsset.status, 200);
    assert.match(bagAsset.headers.get('content-type'), /image\/png/);
    assert.equal(bagAsset.headers.get('cache-control'), 'no-store');
    const poiCastle = await fetch(address + '/assets/poi-castle.png');
    assert.equal(poiCastle.status, 200);
    assert.match(poiCastle.headers.get('content-type'), /image\/png/);
    assert.equal(poiCastle.headers.get('cache-control'), 'no-store');
    const mascotScript = await fetch(address + '/mascot.js');
    assert.equal(mascotScript.status, 200);
    assert.match(mascotScript.headers.get('content-type'), /text\/javascript/);
    assert.match(await mascotScript.text(), /export function killReaction/);
    const mascotWave = await fetch(address + '/assets/mascot-wave.png');
    assert.equal(mascotWave.status, 200);
    assert.match(mascotWave.headers.get('content-type'), /image\/png/);
    assert.ok((await mascotWave.arrayBuffer()).byteLength > 10000);
    assert.equal((await fetch(address + '/assets/mascot-angry.png')).status, 200);
    assert.equal((await fetch(address + '/assets/missing-mascot.png')).status, 404);
    assert.equal((await fetch(address + '/assets/mascot-wave.svg')).status, 404);
    assert.equal((await fetch(address + '/uninstall.ps1')).status, 404);
    assert.equal((await fetch(address + '/update-install.ps1')).status, 404);
    assert.equal((await fetch(address + '/api/search?q=x')).status, 400);
    assert.equal((await fetch(address + '/api/prices?ids=bad')).status, 400);
    assert.equal((await fetch(address + '/api/search?region=unknown&q=test')).status, 400);
    assert.equal((await fetch(address + '/api/event/bad')).status, 404);
    assert.equal((await fetch(address + '/api/event/123?region=unknown')).status, 400);
    const killView = await fetch(address + '/kill-view.js');
    assert.equal(killView.status, 200);
    assert.match(killView.headers.get('content-type'), /text\/javascript/);
    assert.match(await killView.text(), /export function killDetailHtml/);
    const metaView = await fetch(address + '/meta-view.js');
    assert.equal(metaView.status, 200);
    assert.match(metaView.headers.get('content-type'), /text\/javascript/);
    assert.match(await metaView.text(), /export function metaBody/);
    const marketView = await fetch(address + '/market-view.js');
    assert.equal(marketView.status, 200);
    assert.match(marketView.headers.get('content-type'), /text\/javascript/);
    assert.match(await marketView.text(), /export function marketBody/);
    const zoneMap = await fetch(address + '/zone-map.js');
    assert.equal(zoneMap.status, 200);
    assert.match(zoneMap.headers.get('content-type'), /text\/javascript/);
    assert.match(await zoneMap.text(), /export function zoneMapSvg/);
    const worldZones = await fetch(address + '/data/world-zones.json');
    assert.equal(worldZones.status, 200);
    assert.match(worldZones.headers.get('content-type'), /application\/json/);
    assert.equal((await worldZones.json()).zones.length, 414);
    assert.equal((await fetch(address + '/world-map-view.js')).status, 404);
    assert.equal((await fetch(address + '/api/prices?ids=T4_MAIN_SWORD&city=Unknown')).status, 400);
    assert.equal((await fetch(address + '/api/builds?region=eu&weapon=bad!')).status, 400);
    assert.equal((await fetch(address + '/api/builds?region=unknown&weapon=T4_MAIN_SWORD')).status, 400);
    assert.equal((await fetch(address + '/api/builds?region=eu&weapon=T4_MAIN_SWORD&filter=bad')).status, 400);
    assert.equal((await fetch(address + '/missing')).status, 404);
  } finally { child.kill(); }
});
