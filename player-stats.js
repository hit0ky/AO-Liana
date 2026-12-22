const labels = {
  PvE:['Слава PvE','PvE fame'], Gathering:['Сбор ресурсов','Gathering'], Crafting:['Крафт','Crafting'],
  FishingFame:['Рыбалка','Fishing'], FarmingFame:['Фермерство','Farming'],
  CrystalLeague:['Кристальная лига','Crystal League'], Total:['Всего','Total'],
  Royal:['Королевский континент','Royal Continent'], Outlands:['Чёрные земли','Outlands'],
  Avalon:['Дороги Авалона','Roads of Avalon'], Hellgate:['Врата ада','Hellgates'],
  CorruptedDungeon:['Проклятые подземелья','Corrupted Dungeons'], Mists:['Туманы','Mists'],
  Fiber:['Волокно','Fiber'], Hide:['Шкуры','Hide'], Ore:['Руда','Ore'],
  Rock:['Камень','Stone'], Wood:['Древесина','Wood'], All:['Все ресурсы','All resources'],
  Timestamp:['Обновлено','Updated']
  ,KillFame:['Слава за убийства','Kill fame'], DeathFame:['Слава за смерти','Death fame'],
  FameRatio:['Соотношение славы','Fame ratio']
};
export function statLabel(key,language='ru'){
  return labels[key]?.[language==='en'?1:0] || String(key).replace(/([a-z])([A-Z])/g,'$1 $2');
}
export function comparisonRows(left,right,language='ru'){
  function collect(profile){
    const values=new Map();
    for(const key of ['KillFame','DeathFame','FameRatio'])
      if(Number.isFinite(profile?.[key]))values.set(key,profile[key]);
    function walk(value,path){
      if(Number.isFinite(value)){values.set(path.join('.'),value);return;}
      if(value&&typeof value==='object'&&!Array.isArray(value))
        for(const [key,v] of Object.entries(value))walk(v,[...path,key]);
    }
    walk(profile?.LifetimeStatistics,['LifetimeStatistics']);
    return values;
  }
  const a=collect(left),b=collect(right);
  return [...new Set([...a.keys(),...b.keys()])].map(key=>({
    key,label:key.split('.').filter(k=>k!=='LifetimeStatistics').map(k=>statLabel(k,language)).join(' / '),
    left:a.get(key),right:b.get(key)
  }));
}
export function statisticGroups(lifetime,language='ru'){
  if(!lifetime||typeof lifetime!=='object')return [];
  function flatten(value,path=[]){
    if(value===null||value===undefined)return [];
    if(typeof value==='number'&&Number.isFinite(value))return [{path,value}];
    if(typeof value==='string')return [{path,value}];
    if(typeof value!=='object'||Array.isArray(value))return [];
    return Object.entries(value).flatMap(([key,v])=>flatten(v,[...path,statLabel(key,language)]));
  }
  return Object.entries(lifetime).map(([key,value])=>({
    key,label:statLabel(key,language),
    total:typeof value==='number'?value:typeof value?.Total==='number'?value.Total:typeof value?.All?.Total==='number'?value.All.Total:undefined,
    rows:flatten(value).map(r=>({...r,path:r.path}))
  })).filter(g=>g.rows.length);
}
export function statisticDetailRows(group,language='ru'){
  const rows=group?.rows||[],total=statLabel('Total',language);
  if(group?.key==='Crafting')return rows.filter(r=>r.path.length===1&&r.path[0]===total);
  if(group?.key==='Gathering')return rows.filter(r=>r.path.length===2&&r.path[1]===total);
  return rows;
}
export const EVENT_HISTORY_WINDOW=7*24*60*60*1000;
export function recentEventEntries(entries=[],now=Date.now()){
  const since=now-EVENT_HISTORY_WINDOW;
  return entries.filter(({e})=>{
    const time=Date.parse(e?.TimeStamp);
    return Number.isFinite(time)&&time>=since;
  });
}
export function eventEntries(kills=[],deaths=[],topKills=[],filter='all'){
  const entries=filter==='top'?topKills.map(e=>({e,kind:'kill'})):
    filter==='kills'?kills.map(e=>({e,kind:'kill'})):
    filter==='deaths'?deaths.map(e=>({e,kind:'death'})):
    [...kills.map(e=>({e,kind:'kill'})),...deaths.map(e=>({e,kind:'death'}))];
  const seen=new Set();
  return entries.filter(({e,kind})=>{
    if(!e)return false;
    const key=e.EventId!=null?kind+':'+e.EventId:null;
    if(key&&seen.has(key))return false;
    if(key)seen.add(key);return true;
  }).sort((a,b)=>filter==='top'?Number(b.e.TotalVictimKillFame||0)-Number(a.e.TotalVictimKillFame||0):
    (Date.parse(b.e.TimeStamp)||0)-(Date.parse(a.e.TimeStamp)||0));
}
