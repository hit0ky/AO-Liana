import { eventAssists } from './player-stats.js';
const MARKET_PRICE_MAX_AGE_MS=30*24*60*60*1000;
function valuationItemId(value){
  const text=String(value||'').replace(/_LEVEL([1-4])$/, '_LEVEL$1@$1');
  return /^T\d+_[A-Z0-9_@.-]+$/.test(text)&&!/NONTRADABLE|NOTRADABLE/i.test(text)?text:'';
}
export function usablePriceDate(value,now){
  if(!value)return true;
  const time=Date.parse(value);
  if(!Number.isFinite(time)||time<Date.UTC(2000,0,1))return true;
  return now-time<=MARKET_PRICE_MAX_AGE_MS;
}
export function robustAverage(values){
  const sorted=[...values].sort((a,b)=>a-b);
  if(!sorted.length)return 0;
  if(sorted.length===1)return sorted[0];
  let bestStart=0,bestCount=0;
  for(let start=0;start<sorted.length;start++){
    const limit=sorted[start]*4;
    let end=start;
    while(end<sorted.length&&sorted[end]<=limit)end++;
    if(end-start>bestCount){bestCount=end-start;bestStart=start;}
  }
  const kept=sorted.slice(bestStart,bestStart+bestCount);
  return kept.reduce((sum,value)=>sum+value,0)/kept.length;
}
function rawCityPrices(rows,itemId,quality,field,dateField,cities,now){
  const allowed=Array.isArray(cities)?new Set(cities):null,prices=new Map();
  for(const row of rows){
    if(!row||row.item_id!==itemId||Number(row.quality)!==Number(quality))continue;
    if(allowed&&!allowed.has(row.city))continue;
    const price=Number(row[field]);
    if(price>0&&usablePriceDate(row[dateField],now))prices.set(row.city,price);
  }
  return prices;
}
function referencePrice(primary,secondary){
  if(!primary.size)return 0;
  const value=robustAverage([...primary.values()]);
  if(secondary.size){
    const other=robustAverage([...secondary.values()]);
    if(other>0&&value>other*10)return other;
  }
  return value;
}
export function marketCityPrices(rows,itemId,quality,options={}){
  const mode=options.mode==='instant'?'instant':'order';
  const cities=Array.isArray(options.cities)?options.cities:null;
  const now=options.now??Date.now();
  const sell=rawCityPrices(rows,itemId,quality,'sell_price_min','sell_price_min_date',cities,now);
  const buy=rawCityPrices(rows,itemId,quality,'buy_price_max','buy_price_max_date',cities,now);
  const primary=mode==='instant'?buy:sell,secondary=mode==='instant'?sell:buy;
  const reference=referencePrice(primary,secondary);
  if(!(reference>0))return {};
  const result={};
  for(const [city,price] of primary)
    result[city]=price>reference*4||price<reference/4?reference:price;
  return result;
}
function priceFor(item,prices){
  const id=item.id;
  const exact=Number(prices[id+'|'+item.quality]);
  if(exact>0)return exact;
  for(let distance=1;distance<=4;distance++){
    const values=[];
    for(const quality of [item.quality-distance,item.quality+distance]){
      if(quality<1||quality>5)continue;
      const price=Number(prices[id+'|'+quality]);
      if(price>0)values.push(price);
    }
    if(values.length)return values.reduce((sum,value)=>sum+value,0)/values.length;
  }
  return 0;
}
export function valuationItems(player) {
  const result=[];
  function add(item){
    if(!item||typeof item.Type!=='string')return;
    const id=valuationItemId(item.Type);
    if(!id)return;
    result.push({id,quality:Math.max(1,Math.min(5,Number(item.Quality)||1)),count:Math.max(1,Number(item.Count)||1)});
  }
  for(const item of Object.values(player?.Equipment||{}))add(item);
  for(const item of player?.Inventory||[])add(item);
  for(const item of Object.values(player?.Tools||{}))add(item);
  return result;
}
export function estimateValue(items,prices) {
  let value=0,missing=0;
  for(const item of items){
    const price=priceFor(item,prices);
    if(!(price>0)){missing++;continue;}
    value+=price*item.count;
  }
  return {value:Math.round(value),missing};
}
export function averageMarketPrices(rows,cities,now=Date.now()) {
  const allowed=new Set(Array.isArray(cities)?cities:[]);
  const markets=new Map();
  for(const row of rows){
    if(!row||!allowed.has(row.city)||!row.item_id||!row.quality)continue;
    const key=row.item_id+'|'+row.quality;
    if(!markets.has(key))markets.set(key,{sell:new Map(),buy:new Map()});
    const entry=markets.get(key);
    const sell=Number(row.sell_price_min);
    if(sell>0&&usablePriceDate(row.sell_price_min_date,now))entry.sell.set(row.city,sell);
    const buy=Number(row.buy_price_max);
    if(buy>0&&usablePriceDate(row.buy_price_max_date,now))entry.buy.set(row.city,buy);
  }
  const result={};
  for(const [key,entry] of markets){
    const value=entry.sell.size?referencePrice(entry.sell,entry.buy):robustAverage([...entry.buy.values()]);
    if(value>0)result[key]=value;
  }
  return result;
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
    return {kind,id:event?.EventId??null,time:event?.TimeStamp??null,items:items.length,value:result.value,missing:result.missing,assists:kind==='kill'?eventAssists(event):0};
  });
}
export function summarizeValuation(entries=[],period='day',now=Date.now()) {
  const span=VALUATION_PERIODS[period]||VALUATION_PERIODS.day,since=now-span;
  const totals={gained:0,lost:0,kills:0,assists:0,deaths:0,killItems:0,deathItems:0,missing:0,from:null,to:null};
  for(const entry of Array.isArray(entries)?entries:[]){
    const time=Date.parse(entry?.time);
    if(!Number.isFinite(time)||time<since)continue;
    totals.missing+=entry.missing;
    if(entry.kind==='kill'){totals.kills++;totals.assists+=Number(entry.assists)||0;totals.gained+=entry.value;totals.killItems+=entry.items-entry.missing;}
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
function historyParticipant(player) {
  if (!player || typeof player !== 'object') return null;
  return {Id:player.Id||'',Name:player.Name||'',GuildName:player.GuildName||'',
    DamageDone:Number(player.DamageDone)||0,SupportHealingDone:Number(player.SupportHealingDone)||0};
}
function historyParticipants(value) {
  return Array.isArray(value) ? value.map(historyParticipant).filter(Boolean) : [];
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
        Participants:historyParticipants(event.Participants),
        Killer:historyPlayer(event.Killer,false),Victim:historyPlayer(event.Victim,true)});
    }
    return [...entries.values()].sort((a,b)=>(Date.parse(b.TimeStamp)||0)-(Date.parse(a.TimeStamp)||0)).slice(0,500);
  };
  return {kills:merge(prior.kills,kills),deaths:merge(prior.deaths,deaths)};
}
