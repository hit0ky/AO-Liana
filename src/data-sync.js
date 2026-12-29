import { mkdir, readFile, writeFile, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { buildCatalog } from './catalog-build.js';

export const SYNC_INTERVAL=10*60*1000;
// Legacy hidden cache folder from earlier builds; kept so downloaded data cache is reused.
export const LEGACY_CACHE_DIR='.avalon-atlas';
const ZONE_SCHEMA=3;
const RESOURCE_TYPES=new Set(['ore','wood','fiber','hide','rock']);
const FACTION_CODES=new Set(['HER','MOR','UND','KPR','AVA']);
const raw='https://raw.githubusercontent.com/';
const sources={
  zones:raw+'xxWiFixx/avalon-mapper/main/app/data-static/zone-data.json',
  recipes:raw+'Vader773/Albion-Online-Calculator/main/data/recipes.json',
  names:raw+'Vader773/Albion-Online-Calculator/main/data/item_names.json',
  bonuses:raw+'Vader773/Albion-Online-Calculator/main/data/city_bonuses.json',
  formatted:raw+'ao-data/ao-bin-dumps/master/formatted/items.json',
  items:raw+'ao-data/ao-bin-dumps/master/items.json'
};
const outputs={zones:['zones.json'],recipes:['recipes-source.json'],names:['names-source.json'],bonuses:['city-bonuses.json'],
  catalog:['item-names.json','dragon-data.json']};
const allowed=new Set(Object.values(outputs).flat());
export function validSnapshot(name,data){
  if(name==='zones.json')return !!data&&Object.keys(data).length>=100&&Object.values(data).every(z=>z&&Number.isFinite(z.tier)&&z.chests);
  if(name==='recipes-source.json')return Array.isArray(data)&&data.length>=100&&data.every(r=>typeof r?.uniquename==='string');
  if(name==='names-source.json'||name==='item-names.json')return !!data&&!Array.isArray(data)&&Object.keys(data).length>=100;
  if(name==='dragon-data.json')return Array.isArray(data?.recipes)&&data.recipes.length>=15&&!!data.names&&!!data.focusCosts&&Object.keys(data.focusCosts).length>=100;
  if(name==='city-bonuses.json'){
    const b=data?.bonusComponents,f=data?.marketFees;
    return !!data?.craftingBonusCity&&!!data?.refiningBonusCity&&!!b&&!!f&&
      [b.baseCityBonus,b.citySpecialtyCrafting,b.citySpecialtyRefining,b.focusBonus,b.dailyBonusSilver,b.dailyBonusGold,
        f.salesTaxPremium,f.salesTaxNonPremium,f.orderSetupFee].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1);
  }
  return false;
}
function zoneType(z){
  const t=String(z.tunnel||'');
  if(t.startsWith('TUNNEL_BLACK_'))return 'black';
  if(t==='TUNNEL_ROYAL'||t==='TUNNEL_ROYAL_RED')return 'royal';
  if(t==='TUNNEL_HIDEOUT'||t==='TUNNEL_HIDEOUT_DEEP')return 'ho, tunnel';
  if(t==='TUNNEL_DEEP_RAID')return 'gold portal, tunnel';
  if(t==='TUNNEL_LOW'||t==='TUNNEL_MEDIUM'||t==='TUNNEL_HIGH'||t==='TUNNEL_DEEP')return z.brecilien?'tunnel, breci':'tunnel';
  throw Error('Unknown zone type');
}
function zoneResTier(z){
  if(z.resTier===undefined)return null;
  if(z.resTier===null||Number.isInteger(z.resTier))return z.resTier;
  throw Error('Invalid zone data');
}
function zoneResNodes(z){
  if(z.resNodes===undefined)return [];
  if(!Array.isArray(z.resNodes))throw Error('Invalid zone data');
  return z.resNodes.map(n=>{
    if(!n||typeof n!=='object'||!RESOURCE_TYPES.has(n.main)||(n.sub!==null&&!RESOURCE_TYPES.has(n.sub))||typeof n.big!=='boolean'||!Number.isInteger(n.tier))throw Error('Invalid zone data');
    return {main:n.main,sub:n.sub,big:n.big,tier:n.tier};
  });
}
function zoneDungeons(z){
  if(z.dungeons===undefined)return {solo:0,group:0,elite:0,factions:[]};
  const d=z.dungeons;
  if(!d||typeof d!=='object'||Array.isArray(d))throw Error('Invalid zone data');
  const solo=d.solo===undefined?0:d.solo,group=d.group===undefined?0:d.group,elite=d.elite===undefined?0:d.elite,factions=d.factions===undefined?[]:d.factions;
  if(![solo,group,elite].every(v=>Number.isInteger(v)&&v>=0))throw Error('Invalid zone data');
  if(!Array.isArray(factions)||!factions.every(f=>FACTION_CODES.has(f)))throw Error('Invalid zone data');
  return {solo,group,elite,factions:[...factions]};
}
export function parseZoneData(text){
  const list=JSON.parse(text);
  if(!Array.isArray(list)||list.length<100)throw Error('Invalid zone data');
  const data={};
  for(const z of list){
    if(!z||typeof z.name!=='string'||!z.name||!Number.isFinite(z.tier)||!z.chests||typeof z.chests!=='object')throw Error('Invalid zone data');
    const c=z.chests;
    data[z.name]={type:zoneType(z),tier:z.tier,chests:{
      'Big Gold Chest':Number(c.goldBig)||0,
      'Small Gold Chest':Number(c.goldSmall)||0,
      'Blue Chest':Number(c.blueBig)||0,
      'Green Chest':Number(c.green)||0
    },resTier:zoneResTier(z),resNodes:zoneResNodes(z),dungeons:zoneDungeons(z)};
  }
  const sorted={};
  for(const name of Object.keys(data).sort())sorted[name]=data[name];
  if(!validSnapshot('zones.json',sorted))throw Error('Incomplete zone data');
  return sorted;
}
export function createDataSync({directory,fetcher=fetch,disabled=false}={}){
  const dir=directory||path.join(process.env.LOCALAPPDATA||os.homedir(),LEGACY_CACHE_DIR,'data-cache');
  const metaPath=path.join(dir,'state.json');
  let meta={tags:{},revision:0},running=null,timer=null,ready=false;
  const cachedFiles=new Map();
  let status={running:false,lastCheck:0,nextCheck:0,revision:0,sources:{}};
  async function atomic(name,value){
    const target=path.join(dir,name),temp=target+'.tmp';
    await writeFile(temp,JSON.stringify(value),'utf8');await rename(temp,target);
  }
  async function exists(name){return !!(await cached(name));}
  async function initialize(){
    if(ready)return;
    await mkdir(dir,{recursive:true});
    try{const saved=JSON.parse(await readFile(metaPath,'utf8'));meta={tags:saved.tags||{},revision:Number(saved.revision)||0};if(saved.schema===ZONE_SCHEMA)meta.schema=ZONE_SCHEMA;}catch{}
    status.revision=meta.revision;ready=true;
  }
  async function request(url,options={}){
    const response=await fetcher(url,{...options,signal:AbortSignal.timeout(30000)});
    if(!response.ok&&response.status!==304)throw Error('HTTP '+response.status);
    return response;
  }
  async function body(response){
    if(Number(response.headers.get('content-length'))>100000000)throw Error('Data too large');
    const value=await response.text();
    if(value.length>100000000)throw Error('Data too large');
    return value;
  }
  async function updateOne(key,parse){
    const have=await Promise.all(outputs[key].map(exists));
    const tag=have.every(Boolean)?meta.tags[key]:null;
    const response=await request(sources[key],tag?{headers:{'If-None-Match':tag}}:{});
    if(response.status===304)return 'current';
    const data=parse(await body(response));
    await atomic(outputs[key][0],data);
    if(key==='zones')meta.schema=ZONE_SCHEMA;
    meta.tags[key]=response.headers.get('etag')||null;
    meta.revision=Date.now();return 'updated';
  }
  async function updateCatalog(){
    const have=(await Promise.all(outputs.catalog.map(exists))).every(Boolean);
    const heads=await Promise.all(['formatted','items'].map(k=>request(sources[k],{method:'HEAD'})));
    const tags=heads.map(r=>r.headers.get('etag'));
    if(have&&tags.every(Boolean)&&tags[0]===meta.tags.formatted&&tags[1]===meta.tags.items)return 'current';
    const [formatted,items]=await Promise.all(['formatted','items'].map(async k=>JSON.parse(await body(await request(sources[k])))));
    const catalog=buildCatalog(formatted,items);
    await atomic('item-names.json',catalog.itemNames);await atomic('dragon-data.json',catalog.dragon);
    meta.tags.formatted=tags[0];meta.tags.items=tags[1];meta.revision=Date.now();return 'updated';
  }
  async function run(){
    if(disabled)return status;
    if(running)return running;
    running=(async()=>{
      try{
        await initialize();status={...status,running:true,sources:{}};
        const tasks={
          zones:()=>updateOne('zones',parseZoneData),
          recipes:()=>updateOne('recipes',text=>{
            const data=JSON.parse(text);
            if(!Array.isArray(data)||data.length<100||!data.every(r=>typeof r.uniquename==='string'))throw Error('Invalid recipes');
            return data;
          }),
          names:()=>updateOne('names',text=>{
            const data=JSON.parse(text);
            if(!data||Array.isArray(data)||Object.keys(data).length<100)throw Error('Invalid names');
            return data;
          }),
          bonuses:()=>updateOne('bonuses',text=>{
            const data=JSON.parse(text);if(!validSnapshot('city-bonuses.json',data))throw Error('Invalid bonuses');
            return data;
          }),
          catalog:updateCatalog
        };
        await Promise.all(Object.entries(tasks).map(async ([key,task])=>{
          try{status.sources[key]=await task();}catch{status.sources[key]='unavailable';}
        }));
        const regions={eu:['gameinfo-ams.albiononline.com','europe'],west:['gameinfo.albiononline.com','west'],east:['gameinfo-sgp.albiononline.com','east']};
        await Promise.all(Object.entries(regions).map(async ([key,[game,market]])=>{
          try{
            await Promise.all([
              request('https://'+game+'/api/gameinfo/events?limit=1').then(r=>r.json()),
              request('https://'+market+'.albion-online-data.com/api/v2/stats/prices/T4_BAG.json?locations=Caerleon').then(r=>r.json())
            ]);
            status.sources[key]='current';
          }catch{status.sources[key]='unavailable';}
        }));
        status={...status,running:false,lastCheck:Date.now(),nextCheck:Date.now()+SYNC_INTERVAL,revision:meta.revision};
        await atomic('state.json',meta);
      }catch{status={...status,running:false,lastCheck:Date.now(),nextCheck:Date.now()+SYNC_INTERVAL,sources:{local:'unavailable'}};}
      return status;
    })().finally(()=>{running=null;});
    return running;
  }
  function start(){
    if(disabled)return;
    void run();timer=setInterval(()=>void run(),SYNC_INTERVAL);timer.unref?.();
  }
  async function cached(name){
    if(!allowed.has(name))return null;
    if(name==='zones.json'&&meta.schema!==ZONE_SCHEMA)return null;
    try{
      const file=path.join(dir,name);
      const info=await stat(file);
      const hit=cachedFiles.get(name);
      if(hit&&hit.mtimeMs===info.mtimeMs&&hit.size===info.size)return hit.buffer;
      const buffer=await readFile(file);
      if(!validSnapshot(name,JSON.parse(buffer.toString('utf8')))){cachedFiles.delete(name);return null;}
      cachedFiles.set(name,{mtimeMs:info.mtimeMs,size:info.size,buffer});
      return buffer;
    }catch{cachedFiles.delete(name);return null;}
  }
  return {start,run,cached,status:()=>({...status}),stop:()=>clearInterval(timer)};
}
