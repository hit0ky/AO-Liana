const labels = {
  PvE:['Слава PvE','PvE fame','PvE-Ruhm','Fama PvE'], Gathering:['Сбор ресурсов','Gathering','Sammeln','Recolección'], Crafting:['Крафт','Crafting','Herstellung','Fabricación'],
  FishingFame:['Рыбалка','Fishing','Fischen','Pesca'], FarmingFame:['Фермерство','Farming','Landwirtschaft','Agricultura'],
  CrystalLeague:['Кристальная лига','Crystal League','Kristall-Liga','Liga de Cristal'], Total:['Всего','Total','Gesamt','Total'],
  Royal:['Королевский континент','Royal Continent','Königlicher Kontinent','Continente Real'], Outlands:['Чёрные земли','Outlands','Außenlande','Tierras Exteriores'],
  Avalon:['Дороги Авалона','Roads of Avalon','Straßen von Avalon','Caminos de Avalon'], Hellgate:['Врата ада','Hellgates','Höllenportale','Puertas del Infierno'],
  CorruptedDungeon:['Проклятые подземелья','Corrupted Dungeons','Verfluchte Kerker','Mazmorras Corruptas'], Mists:['Туманы','Mists','Nebel','Nieblas'],
  Fiber:['Волокно','Fiber','Faser','Fibra'], Hide:['Шкуры','Hide','Häute','Pieles'], Ore:['Руда','Ore','Erz','Mineral'],
  Rock:['Камень','Stone','Stein','Piedra'], Wood:['Древесина','Wood','Holz','Madera'], All:['Все ресурсы','All resources','Alle Ressourcen','Todos los recursos'],
  Timestamp:['Обновлено','Updated','Aktualisiert','Actualizado']
  ,KillFame:['Слава за убийства','Kill fame','Kill-Ruhm','Fama por asesinatos'], DeathFame:['Слава за смерти','Death fame','Todesruhm','Fama por muertes'],
  FameRatio:['Соотношение славы','Fame ratio','Ruhm-Verhältnis','Relación de fama']
};
const labelIndex = { en: 1, de: 2, es: 3 };
export function statLabel(key,language='ru'){
  return labels[key]?.[labelIndex[language] || 0] || String(key).replace(/([a-z])([A-Z])/g,'$1 $2');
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
export function eventAssists(event){
  if(!event)return 0;
  const list=Array.isArray(event.Participants)?event.Participants:null;
  if(list){
    const killer=event.Killer||{};
    const killerId=killer.Id!=null?String(killer.Id):'',killerName=killer.Name!=null?String(killer.Name):'';
    const count=list.filter(p=>{
      if(!p)return false;
      if(killerId&&p.Id!=null)return String(p.Id)!==killerId;
      if(killerName&&p.Name!=null)return String(p.Name)!==killerName;
      return true;
    }).length;
    if(killerId||killerName)return count;
    return Math.max(0,list.length-1);
  }
  const total=Number(event.numberOfParticipants??event.NumberOfParticipants);
  return Number.isFinite(total)&&total>1?total-1:0;
}
export function assistSummary(events=[]){
  const seen=new Set();
  let kills=0,assists=0,killsWithAssists=0;
  for(const event of Array.isArray(events)?events:[]){
    if(!event)continue;
    if(event.EventId!=null){
      const key=String(event.EventId);
      if(seen.has(key))continue;
      seen.add(key);
    }
    kills++;
    const count=eventAssists(event);
    assists+=count;
    if(count>0)killsWithAssists++;
  }
  return {kills,assists,killsWithAssists};
}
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
