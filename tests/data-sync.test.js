import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, unlink, rmdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDataSync, parseZoneData, validSnapshot, SYNC_INTERVAL } from '../src/data-sync.js';
const zoneList=Array.from({length:110},(_,i)=>({name:'Zone-'+i,tier:i%2?6:8,tunnel:i%3?'TUNNEL_BLACK_LOW':'TUNNEL_DEEP',brecilien:i%3?0:1,chests:{green:1,blueSmall:0,blueBig:2,goldSmall:0,goldBig:3},dungeons:{}}));
const zones=Object.fromEntries(Array.from({length:110},(_,i)=>['Zone-'+i,{type:'black',tier:6,chests:{'Blue Chest':1}}]));
test('zone data is parsed as data and rejects incomplete input',()=>{
  const parsed=parseZoneData(JSON.stringify(zoneList));
  assert.equal(Object.keys(parsed).length,110);
  assert.deepEqual(parsed['Zone-0'].chests,{'Big Gold Chest':3,'Small Gold Chest':0,'Blue Chest':2,'Green Chest':1});
  assert.deepEqual(Object.keys(parsed).slice(0,3),['Zone-0','Zone-1','Zone-10']);
  assert.equal(parsed['Zone-0'].type,'tunnel, breci');
  assert.equal(parsed['Zone-1'].type,'black');
  assert.equal(parsed['Zone-1'].tier,6);
  assert.throws(()=>parseZoneData('const mapData = { broken: true };'));
  assert.throws(()=>parseZoneData(JSON.stringify([{name:'Bad',tier:6,tunnel:'TUNNEL_UNKNOWN',chests:{}}])));
  assert.throws(()=>parseZoneData(JSON.stringify(Array.from({length:110},(_,i)=>({name:'Zone-'+i,tier:6,tunnel:'TUNNEL_LOW',chests:null})))));
  assert.equal(validSnapshot('recipes-source.json',[]),false);
  assert.equal(SYNC_INTERVAL,600000);
});
test('zone data keeps resource nodes and dungeon details',()=>{
  const enriched=zoneList.map((z,i)=>({...z,resTier:i?7:null,resNodes:[{main:'ore',sub:'rock',big:true,tier:7}],dungeons:{solo:1,group:2,elite:0,factions:['MOR','MOR']}}));
  const parsed=parseZoneData(JSON.stringify(enriched));
  assert.deepEqual(Object.keys(parsed['Zone-0']),['type','tier','chests','resTier','resNodes','dungeons']);
  assert.equal(parsed['Zone-0'].resTier,null);
  assert.equal(parsed['Zone-1'].resTier,7);
  assert.deepEqual(parsed['Zone-1'].resNodes,[{main:'ore',sub:'rock',big:true,tier:7}]);
  assert.deepEqual(parsed['Zone-1'].dungeons,{solo:1,group:2,elite:0,factions:['MOR','MOR']});
  assert.throws(()=>parseZoneData(JSON.stringify(enriched.map((z,i)=>i?z:{...z,resNodes:[{main:'gold',sub:'rock',big:false,tier:7}]}))));
  assert.throws(()=>parseZoneData(JSON.stringify(enriched.map((z,i)=>i?z:{...z,dungeons:{solo:1,group:0,elite:0,factions:['NOPE']}}))));
});
test('sync keeps validated data, checks versions and falls back on invalid updates',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'avalon-sync-test-'));
  let invalid=false;
  const fetcher=async (url,options={})=>{
    if(url.includes('ao-bin-dumps'))throw Error('offline');
    if(options.headers?.['If-None-Match'])return new Response(null,{status:304});
    const body=url.includes('zone-data.json')?JSON.stringify(zoneList):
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
    const savedZones=JSON.parse((await sync.cached('zones.json')).toString('utf8'));assert.equal(savedZones['Zone-0'].type,'tunnel, breci');
    const second=await sync.run();assert.equal(second.sources.recipes,'current');
    assert.equal(second.sources.zones,'current');
    assert.equal(second.revision,first.revision);
    await writeFile(path.join(directory,'recipes-source.json'),'bad json');invalid=true;
    const third=await sync.run();assert.equal(third.sources.recipes,'unavailable');
    assert.equal(await sync.cached('recipes-source.json'),null);
  }finally{
    for(const name of await readdir(directory))await unlink(path.join(directory,name));
    await rmdir(directory);
  }
});
test('sync ignores zone cache written without the current schema version',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'avalon-sync-zones-'));
  let asked=null;
  const fetcher=async (url,options={})=>{
    if(url.includes('zone-data.json')){asked=options.headers?.['If-None-Match']||null;return asked?new Response(null,{status:304}):new Response(JSON.stringify(zoneList),{headers:{etag:'new-tag'}});}
    return new Response(null,{status:304});
  };
  try{
    await writeFile(path.join(directory,'zones.json'),JSON.stringify(zones));
    await writeFile(path.join(directory,'state.json'),JSON.stringify({tags:{zones:'old-tag'},revision:1}));
    const sync=createDataSync({directory,fetcher});
    assert.equal(await sync.cached('zones.json'),null);
    const result=await sync.run();
    assert.equal(result.sources.zones,'updated');
    assert.equal(asked,null);
    const fresh=JSON.parse((await sync.cached('zones.json')).toString('utf8'));
    assert.equal(fresh['Zone-0'].type,'tunnel, breci');
    const reloaded=createDataSync({directory,fetcher});
    const again=await reloaded.run();
    assert.equal(again.sources.zones,'current');
  }finally{
    for(const name of await readdir(directory))await unlink(path.join(directory,name));
    await rmdir(directory);
  }
});
