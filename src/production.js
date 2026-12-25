// City production bonuses for ordinary crafting and refining.
// Sources are listed in README.md.
import { robustAverage, marketCityPrices } from './valuation.js';
const craftingCities = {
  Thetford: ['mace','naturestaff','firestaff','leather_armor','cloth_helmet'],
  Lymhurst: ['sword','bow','arcanestaff','leather_helmet','leather_shoes'],
  Bridgewatch: ['crossbow','dagger','cursestaff','plate_armor','cloth_shoes'],
  Martlock: ['axe','quarterstaff','froststaff','plate_shoes','offhand'],
  'Fort Sterling': ['hammer','spear','holystaff','plate_helmet','cloth_armor'],
  Caerleon: ['knuckles','shapeshifterstaff','gatherergear','tools','food'],
  Brecilien: ['cape','bag','potion']
};
const refiningCities = {
  wood: 'Fort Sterling', rock: 'Bridgewatch', ore: 'Thetford',
  hide: 'Martlock', fiber: 'Lymhurst'
};
const refinedPattern = /^T\d+_(PLANKS|STONEBLOCK|METALBAR|LEATHER|CLOTH)(?:_LEVEL\d+)?$/;
const hideoutGeneral=[0,0,6,11,15,18,20,22,24,26];
const hideoutSpecial=[0,1,3.75,7.5,11.25,15,18.75,22.5,26.25,30];
const biomeCities={forest:'Lymhurst',highland:'Martlock',steppe:'Bridgewatch',mountain:'Fort Sterling',swamp:'Thetford'};
let reference=null;
export function setProductionReference(data){
  const b=data?.bonusComponents,f=data?.marketFees;
  const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
  if(!b||!f||![b.baseCityBonus,b.citySpecialtyCrafting,b.citySpecialtyRefining,b.focusBonus,
    b.dailyBonusSilver,b.dailyBonusGold,f.salesTaxPremium,f.salesTaxNonPremium,f.orderSetupFee].every(valid))return false;
  if(!data.craftingBonusCity||!data.refiningBonusCity)return false;
  for(const [category,city] of Object.entries(data.craftingBonusCity)){
    if(!Object.hasOwn(craftingCities,city))continue;
    for(const list of Object.values(craftingCities)){
      const index=list.indexOf(category);if(index>=0)list.splice(index,1);
    }
    craftingCities[city].push(category);
  }
  for(const [category,city] of Object.entries(data.refiningBonusCity))
    if(Object.hasOwn(craftingCities,city))refiningCities[category]=city;
  reference={...b,...f};return true;
}
export function dailyRates(){return [100*(reference?.dailyBonusSilver??0.1),100*(reference?.dailyBonusGold??0.2)];}
export function marketFees(premium=true,mode='order'){
  const tax=100*(premium?(reference?.salesTaxPremium??0.04):(reference?.salesTaxNonPremium??0.08));
  const setup=mode==='instant'?0:100*(reference?.orderSetupFee??0.025);
  return {tax,setup,total:tax+setup};
}
export const qualityWeights=[68.9,25,5,1];
export function averageQualityPrice(prices={},allowPartial=false){
  const values=qualityWeights.map((_,i)=>Number(prices[i+1]));
  const valid=values.map((v,i)=>Number.isFinite(v)&&v>0?i:-1).filter(i=>i>=0);
  if(!valid.length||(!allowPartial&&valid.length!==qualityWeights.length))return null;
  return valid.reduce((sum,i)=>sum+values[i]*qualityWeights[i],0)/valid.reduce((sum,i)=>sum+qualityWeights[i],0);
}
export function productionBonus(recipe, city, focus=false, daily=0, options={}) {
  const knownCity = Object.hasOwn(craftingCities, city);
  const refining = recipe?.shopcategory === 'resources' && refinedPattern.test(recipe.uniquename || '');
  const category = recipe?.craftingcategory;
  const specialty = knownCity && (refining
    ? refiningCities[category] === city
    : craftingCities[city].includes(category));
  const recognized = refining ? Object.hasOwn(refiningCities, category)
    : Object.values(craftingCities).some(list => list.includes(category));
  let base = knownCity ? 100*(reference?.baseCityBonus??0.18) : 0;
  let cityBonus = specialty ? 100*(refining ? (reference?.citySpecialtyRefining??0.4) : (reference?.citySpecialtyCrafting??0.15)) : 0;
  let powerBonus=0, specialtyBonus=0;
  if(options.location==='hideout'){
    const roads=options.hideoutType==='roads';
    const power=Math.min(9,Math.max(1,Math.floor(Number(options.power)||1)));
    const quality=roads?1:Math.min(6,Math.max(1,Math.floor(Number(options.zoneQuality)||1)));
    const biomeCity=biomeCities[options.biome];
    base=0;cityBonus=0;
    if(refining){
      base=roads?10:15;
      specialtyBonus=roads&&options.resource===category?10:0;
    }else{
      powerBonus=hideoutGeneral[power];
      const matches=!!biomeCity&&craftingCities[biomeCity].includes(category);
      if(matches)specialtyBonus=hideoutSpecial[power]+5*(quality-1);
    }
  }
  const focusBonus = focus ? 100*(reference?.focusBonus??0.59) : 0;
  const dailyBonus = Number(daily)===10?dailyRates()[0]:Number(daily)===20?dailyRates()[1]:0;
  const total = base + cityBonus + powerBonus + specialtyBonus + focusBonus + dailyBonus;
  return { base, cityBonus, powerBonus, specialtyBonus, focusBonus, dailyBonus, total, rate: total / (100 + total) * 100, recognized, refining };
}
export function isRefinedResource(recipe) {
  return recipe?.shopcategory === 'resources' && refinedPattern.test(recipe.uniquename || '');
}
export function requiredMaterialCount(count, qty=1) {
  return Math.ceil(Math.max(0, Number(count)||0)) * Math.max(1, Math.ceil(Number(qty)||1));
}
export function materialPurchaseSummary(count, qty=1, rate=0, returns=true) {
  const gross=requiredMaterialCount(count,qty);
  const returnRate=Math.min(100,Math.max(0,Number(rate)||0));
  const rawReturned=gross*returnRate/100;
  const returned=returns&&rawReturned>0?Math.min(gross,Math.ceil(rawReturned-1e-9)):0;
  return {gross,total:gross-returned,returned};
}
export function effectiveMaterialCount(count, qty=1, rate=0, returns=true) {
  return materialPurchaseSummary(count,qty,rate,returns).total;
}
export function materialCost(materials=[], prices={}, qty=1, rate=0, returns={}) {
  const count=Math.max(1,Math.ceil(Number(qty)||1));
  return materials.reduce((sum,m)=>{
    const returnsAllowed=m.returnable&&returns?.[m.id]!==false;
    return sum+(Number(prices?.[m.id])||0)*effectiveMaterialCount(m.count,count,rate,returnsAllowed);
  },0);
}
export function focusAccounting({perCraft=0,qty=1,costWithFocus=0,costWithoutFocus=0}={}) {
  const count=Math.max(1,Math.ceil(Number(qty)||1));
  const per=Math.max(0,Math.round(Number(perCraft)||0));
  const total=per*count;
  const savings=Math.max(0,(Number(costWithoutFocus)||0)-(Number(costWithFocus)||0));
  return {perCraft:per,total,savings,perPoint:total>0?savings/total:null};
}
export function isReturnableMaterial(id, noReturn=false) {
  return !noReturn && !/(ARTEFACT|ARTIFACT|TOKEN)/i.test(String(id||''));
}

export function recommendedHideout(recipe, focus=false, daily=0, options={}) {
  const refining=isRefinedResource(recipe);
  const biome=Object.keys(biomeCities).find(b=>craftingCities[biomeCities[b]].includes(recipe?.craftingcategory))||'none';
  const candidate={location:'hideout',hideoutType:options.hideoutType==='roads'?'roads':'outlands',
    power:Math.min(9,Math.max(1,Number(options.power)||6)),
    zoneQuality:Math.min(6,Math.max(1,Number(options.zoneQuality)||1)),
    biome,resource:refining?recipe.craftingcategory:'none'};
  const bonus=productionBonus(recipe,'',focus,daily,candidate);
  const cityRate=Math.max(...Object.keys(craftingCities).map(city=>productionBonus(recipe,city,focus,daily).rate));
  return bonus.rate>cityRate?{...candidate,rate:bonus.rate,cityRate}:null;
}
export function cheapestMarketRow(rows,id,cities,now=Date.now()) {
  const prices=marketCityPrices(rows,id,1,{cities,now});
  let best=null;
  for(const row of rows){
    if(!row||row.item_id!==id||Number(row.quality)!==1||!cities.includes(row.city)||!(Number(row.sell_price_min)>0))continue;
    const price=prices[row.city];
    if(!(price>0))continue;
    const time=Date.parse(row.sell_price_min_date)||0,bestTime=Date.parse(best?.sell_price_min_date)||0;
    if(!best||price<best.sell_price_min||(price===best.sell_price_min&&time>bestTime))
      best={...row,sell_price_min:price};
  }
  return best;
}
export function bestCraftCity(recipe,focus=false,daily=0) {
  return Object.keys(craftingCities).map(city=>({city,rate:productionBonus(recipe,city,focus,daily).rate}))
    .sort((a,b)=>b.rate-a.rate)[0];
}
export function bestCraftSetup(recipe, focus=false, daily=0) {
  const city=bestCraftCity(recipe,focus,daily);
  const biomes=['none',...Object.keys(biomeCities)];
  const resources=['none',...Object.keys(refiningCities)];
  let hideout=null;
  for(const hideoutType of ['outlands','roads']){
    const power=9, zoneQuality=hideoutType==='roads'?1:6;
    for(const biome of biomes){
      for(const resource of hideoutType==='roads'?resources:['none']){
        const candidate={location:'hideout',hideoutType,power,zoneQuality,biome,resource};
        const rate=productionBonus(recipe,'',focus,daily,candidate).rate;
        if(!hideout||rate>hideout.rate+1e-9)hideout={...candidate,rate};
      }
    }
  }
  const useHideout=hideout.rate>city.rate+1e-9;
  return {
    location:useHideout?'hideout':'city',
    craftCity:city.city,
    hideoutType:hideout.hideoutType,
    power:hideout.power,
    zoneQuality:hideout.zoneQuality,
    biome:hideout.biome,
    resource:hideout.resource,
    rate:useHideout?hideout.rate:city.rate,
    cityRate:city.rate,
    hideoutRate:hideout.rate
  };
}
export function salePriceAvailable(rows, itemId, city, mode='order', options={}) {
  const field=mode==='instant'?'buy_price_max':'sell_price_min';
  if(options.quality){
    for(let q=1;q<=4;q++){
      const row=rows.find(r=>r.item_id===itemId&&r.quality===q&&r.city===city);
      if(Number(row?.[field])>0)return true;
    }
    return false;
  }
  const row=rows.find(r=>r.item_id===itemId&&r.quality===1&&r.city===city);
  return Number(row?.[field])>0;
}
export function estimatedSalePrice(rows, itemId, cities, options={}) {
  const mode=options.mode||'order',now=options.now??Date.now();
  const marketPrice=quality=>{
    const values=Object.values(marketCityPrices(rows,itemId,quality,{mode,cities,now}));
    return values.length?robustAverage(values):null;
  };
  if(options.quality){
    const averages={};
    for(let q=1;q<=4;q++){
      const value=marketPrice(q);
      if(value!==null)averages[q]=value;
    }
    return averageQualityPrice(averages,true);
  }
  return marketPrice(1);
}
export function bestSaleMarket(rows, itemId, cities, options={}) {
  const quality=!!options.quality,premium=options.premium!==false,now=options.now??Date.now();
  let best=null;
  for(const city of cities){
    for(const mode of ['order','instant']){
      let price=null;
      if(quality){
        const prices={};
        for(let q=1;q<=4;q++){
          const map=marketCityPrices(rows,itemId,q,{mode,cities,now});
          if(map[city]>0)prices[q]=map[city];
        }
        price=averageQualityPrice(prices,true);
      }else{
        const map=marketCityPrices(rows,itemId,1,{mode,cities,now});
        price=map[city]>0?map[city]:null;
      }
      if(price===null)continue;
      const net=price*(1-marketFees(premium,mode).total/100);
      if(!best||net>best.net+1e-9)best={city,mode,price,net};
    }
  }
  return best;
}
