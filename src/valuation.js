export function valuationItems(player) {
  const result=[];
  function add(item){
    if(!item||typeof item.Type!=='string'||!/^T\d+_[A-Z0-9_@.-]+$/.test(item.Type))return;
    result.push({id:item.Type,quality:Math.max(1,Math.min(5,Number(item.Quality)||1)),count:Math.max(1,Number(item.Count)||1)});
  }
  for(const item of Object.values(player?.Equipment||{}))add(item);
  for(const item of player?.Inventory||[])add(item);
  for(const item of Object.values(player?.Tools||{}))add(item);
  return result;
}
export function estimateValue(items,prices) {
  let value=0,missing=0;
  for(const item of items){
    const price=prices[item.id+'|'+item.quality];
    if(!(price>0)){missing++;continue;}
    value+=price*item.count;
  }
  return {value,missing};
}
export function averageMarketPrices(rows,cities) {
  const markets=new Map();
  for(const row of rows){
    if(!row||!cities.includes(row.city)||!(Number(row.sell_price_min)>0)||!row.item_id||!row.quality)continue;
    const key=row.item_id+'|'+row.quality;
    if(!markets.has(key))markets.set(key,new Map());
    markets.get(key).set(row.city,Number(row.sell_price_min));
  }
  return Object.fromEntries([...markets].map(([key,values])=>[
    key,[...values.values()].reduce((sum,value)=>sum+value,0)/values.size
  ]));
}
export function valuationEvents(kills=[],deaths=[]) {
  const seen=new Set();
  return [...kills.map(event=>({event,kind:'kill',items:valuationItems(event?.Victim)})),
    ...deaths.map(event=>({event,kind:'death',items:valuationItems(event?.Victim)}))]
    .filter(({event,kind})=>{
      if(!event)return false;
      const key=event.EventId==null?null:kind+':'+event.EventId;
      if(key&&seen.has(key))return false;
      if(key)seen.add(key);
      return true;
    });
}
export const VALUATION_PERIODS={day:24*60*60*1000,week:7*24*60*60*1000};
export function valuationEntries(events=[],prices={}) {
  return events.map(({event,kind,items})=>{
    const result=estimateValue(items,prices);
    return {kind,id:event?.EventId??null,time:event?.TimeStamp??null,items:items.length,value:result.value,missing:result.missing};
  });
}
export function summarizeValuation(entries=[],period='day',now=Date.now()) {
  const span=VALUATION_PERIODS[period]||VALUATION_PERIODS.day,since=now-span;
  const totals={gained:0,lost:0,kills:0,deaths:0,killItems:0,deathItems:0,missing:0,from:null,to:null};
  for(const entry of Array.isArray(entries)?entries:[]){
    const time=Date.parse(entry?.time);
    if(!Number.isFinite(time)||time<since)continue;
    totals.missing+=entry.missing;
    if(entry.kind==='kill'){totals.kills++;totals.gained+=entry.value;totals.killItems+=entry.items-entry.missing;}
    else{totals.deaths++;totals.lost+=entry.value;totals.deathItems+=entry.items-entry.missing;}
    if(totals.from===null||time<totals.from)totals.from=time;
    if(totals.to===null||time>totals.to)totals.to=time;
  }
  return totals;
}
function historyItem(item) {
  return item && typeof item.Type === 'string' ? {Type:item.Type,Quality:item.Quality,Count:item.Count} : null;
}
function historyItems(value) {
  const list = Array.isArray(value) ? value : Object.values(value || {});
  return list.map(historyItem).filter(Boolean);
}
function historyPlayer(player, loot) {
  if (!player || typeof player !== 'object') return null;
  const result = {Name:player.Name || '',GuildName:player.GuildName || '',AllianceName:player.AllianceName || '',
    Equipment:{}};
  for (const [slot, item] of Object.entries(player.Equipment || {})) {
    const clean = historyItem(item);
    if (clean) result.Equipment[slot] = clean;
  }
  const power = Number(player.AverageItemPower);
  if (Number.isFinite(power) && power > 0) result.AverageItemPower = power;
  if (loot) {
    result.Inventory = historyItems(player.Inventory);
    result.Tools = historyItems(player.Tools);
  }
  return result;
}
export function mergeHistory(previous={},kills=[],deaths=[],now=Date.now()) {
  const since=now-VALUATION_PERIODS.week;
  const list=value=>Array.isArray(value)?value:[];
  const prior=previous&&typeof previous==='object'?previous:{};
  const merge=(old, fresh)=>{
    const entries=new Map();
    for(const event of [...list(old),...list(fresh)]){
      const time=Date.parse(event?.TimeStamp);
      if(event?.EventId==null||!Number.isFinite(time)||time<since)continue;
      entries.set(String(event.EventId),{EventId:event.EventId,TimeStamp:event.TimeStamp,
        TotalVictimKillFame:Number(event.TotalVictimKillFame)||0,
        numberOfParticipants:event.numberOfParticipants??event.NumberOfParticipants??null,
        Killer:historyPlayer(event.Killer,false),Victim:historyPlayer(event.Victim,true)});
    }
    return [...entries.values()].sort((a,b)=>(Date.parse(b.TimeStamp)||0)-(Date.parse(a.TimeStamp)||0)).slice(0,500);
  };
  return {kills:merge(prior.kills,kills),deaths:merge(prior.deaths,deaths)};
}
