export const SAVE_KEY = 'avalon-atlas-crafts-v1';
const cities = ['Caerleon','Bridgewatch','Fort Sterling','Lymhurst','Martlock','Thetford','Brecilien'];
const saleCities = [...cities,'Black Market'];
const number = (v, min=0, max=1e12) => Math.min(max, Math.max(min, Number(v) || 0));
export function craftSnapshot(craft) {
  const prices={}, returns={},qualityPrices={},manualPrices={},priceTimes={},priceCities={};
  for (const [id, value] of Object.entries(craft.prices || {}))
    if (/^[A-Z0-9_@.-]{2,100}$/.test(id)) prices[id]=number(value);
  for (const [id, value] of Object.entries(craft.returns || {}))
    if (/^[A-Z0-9_@.-]{2,100}$/.test(id) && typeof value==='boolean') returns[id]=value;
  for(let q=1;q<=4;q++)if(craft.qualityPrices?.[q])qualityPrices[q]=number(craft.qualityPrices[q]);
  if(!craft.qualityPrices&&Number(craft.quality||1)<=4&&Number(craft.sale)>0)
    qualityPrices[Number(craft.quality)||1]=number(craft.sale);
  for(const [key,value] of Object.entries(craft.manualPrices||{}))
    if(/^(?:[A-Z0-9_@.-]{2,100}|quality:[1-4]|sale)$/.test(key)&&value===true)manualPrices[key]=true;
  for(const [key,value] of Object.entries(craft.priceTimes||{}))
    if(/^(?:[A-Z0-9_@.-]{2,100}|quality:[1-4]|sale)$/.test(key)&&typeof value==='string')priceTimes[key]=value;
  for(const [key,value] of Object.entries(craft.priceCities||{}))
    if(/^[A-Z0-9_@.-]{2,100}$/.test(key)&&saleCities.includes(value))priceCities[key]=value;
  if(!craft.manualPrices){
    for(const id of Object.keys(prices))if(prices[id]>0)manualPrices[id]=true;
    for(const q of Object.keys(qualityPrices))if(qualityPrices[q]>0)manualPrices['quality:'+q]=true;
    if(Number(craft.sale)>0)manualPrices.sale=true;
  }
  return { id: String(craft.id || ''), city: saleCities.includes(craft.city)?craft.city:'Caerleon',
    craftCity:cities.includes(craft.craftCity)?craft.craftCity:(cities.includes(craft.city)?craft.city:'Caerleon'),
    location:craft.location==='hideout'?'hideout':'city',
    hideoutType:craft.hideoutType==='roads'?'roads':'outlands',
    power:Math.floor(number(craft.power??1,1,9)),zoneQuality:Math.floor(number(craft.zoneQuality??1,1,6)),
    biome:['forest','highland','steppe','mountain','swamp','none'].includes(craft.biome)?craft.biome:'none',
    resource:['wood','rock','ore','hide','fiber','none'].includes(craft.resource)?craft.resource:'none',
    premium:craft.premium!==false,saleMode:craft.saleMode==='instant'?'instant':'order',
    qualityPrices,manualPrices,priceTimes,priceCities,
    focus: !!craft.focus, daily: [0,10,20].includes(Number(craft.daily))?Number(craft.daily):0,
    tax:number(craft.tax,0,100), fee:number(craft.fee), qty:Math.floor(number(craft.qty,1,10000)),
    enchant:Math.floor(number(craft.enchant,0,4)), variant:Math.floor(number(craft.variant,0,100)),
    prices, returns, sale:number(craft.sale) };
}
export function readCraftSaves(storage) {
  const data=JSON.parse(storage.getItem(SAVE_KEY) || '[]');
  if (!Array.isArray(data)) throw Error('Некорректные сохранения');
  return data.filter(s=>s && typeof s.id==='string' && typeof s.name==='string' &&
    /^T[1-8]_[A-Z0-9_@.-]+$/.test(s.craft?.id || '')).slice(0,100)
    .map(s=>({id:s.id,name:s.name.slice(0,80),updated:Number(s.updated)||0,craft:craftSnapshot(s.craft)}));
}
export function writeCraftSaves(storage, saves) {
  if (saves.length>100) throw Error('Достигнут предел сохранений');
  storage.setItem(SAVE_KEY,JSON.stringify(saves));
}
