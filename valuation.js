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
export function mergeHistory(previous={},kills=[],deaths=[]) {
  const merge=(old, fresh)=>[...new Map([...old,...fresh].filter(e=>e?.EventId!=null)
    .map(e=>[String(e.EventId),{EventId:e.EventId,TimeStamp:e.TimeStamp,
      Victim:{Equipment:e.Victim?.Equipment,Inventory:e.Victim?.Inventory,Tools:e.Victim?.Tools}}])).values()]
    .sort((a,b)=>(Date.parse(b.TimeStamp)||0)-(Date.parse(a.TimeStamp)||0)).slice(0,500);
  return {kills:merge(previous.kills||[],kills),deaths:merge(previous.deaths||[],deaths)};
}
