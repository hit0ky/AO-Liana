import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, unlink, rmdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDataSync, parseZoneData, validSnapshot, SYNC_INTERVAL } from './data-sync.js';
const zones=Object.fromEntries(Array.from({length:110},(_,i)=>['Zone-'+i,{type:'black',tier:6,chests:{'Blue Chest':1}}]));
test('zone data is parsed as data and rejects incomplete input',()=>{
  const source='const mapData = '+JSON.stringify(zones,null,2).replace(/"tier":/g,'tier:').replace(/"type":/g,'type:').replace(/"chests":/g,'chests:')+';';
  assert.equal(Object.keys(parseZoneData(source)).length,110);
  assert.throws(()=>parseZoneData('const mapData = { broken: true };'));
  assert.equal(validSnapshot('recipes-source.json',[]),false);
  assert.equal(SYNC_INTERVAL,600000);
});
test('sync keeps validated data, checks versions and falls back on invalid updates',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'avalon-sync-test-'));
  let invalid=false;
  const fetcher=async (url,options={})=>{
    if(url.includes('ao-bin-dumps'))throw Error('offline');
    if(options.headers?.['If-None-Match'])return new Response(null,{status:304});
    const body=url.includes('mapData.js')?'const mapData = '+JSON.stringify(zones)+';':
      url.includes('recipes.json')?JSON.stringify(invalid?[]:Array.from({length:110},(_,i)=>({uniquename:'T4_ITEM_'+i}))):
      url.includes('item_names.json')?JSON.stringify(Object.fromEntries(Array.from({length:110},(_,i)=>['T4_ITEM_'+i,['Name','Имя']]))):'[]';
    return new Response(body,{headers:{etag:'test-tag'}});
  };
  try{
    const sync=createDataSync({directory,fetcher});
    const first=await sync.run();
    assert.equal(first.sources.zones,'updated');
    assert.equal(first.sources.catalog,'unavailable');
    const saved=await sync.cached('recipes-source.json');assert.ok(saved);
    const second=await sync.run();assert.equal(second.sources.recipes,'current');
    assert.equal(second.revision,first.revision);
    await writeFile(path.join(directory,'recipes-source.json'),'bad json');invalid=true;
    const third=await sync.run();assert.equal(third.sources.recipes,'unavailable');
    assert.equal(await sync.cached('recipes-source.json'),null);
  }finally{
    for(const name of await readdir(directory))await unlink(path.join(directory,name));
    await rmdir(directory);
  }
});
