import test from 'node:test';
import assert from 'node:assert/strict';
import { productionBonus, isRefinedResource, marketFees, averageQualityPrice, recommendedHideout, cheapestMarketRow, bestCraftCity, setProductionReference, dailyRates } from './production.js';

const bag = { uniquename: 'T4_BAG', shopcategory: 'accessories', craftingcategory: 'bag' };
const cloth = { uniquename: 'T4_CLOTH_LEVEL2', shopcategory: 'resources', craftingcategory: 'fiber' };
test('ordinary city and matching crafting specialty', () => {
  assert.equal(productionBonus(bag, 'Caerleon').rate.toFixed(1), '15.3');
  assert.equal(productionBonus(bag, 'Brecilien').rate.toFixed(1), '24.8');
  assert.equal(productionBonus(bag, 'Brecilien', true).rate.toFixed(1), '47.9');
  assert.equal(productionBonus(bag, 'Brecilien', true, 20).rate.toFixed(1), '52.8');
});
test('refining applies its own city specialty', () => {
  assert.equal(isRefinedResource(cloth), true);
  assert.equal(isRefinedResource(bag), false);
  assert.equal(productionBonus(cloth, 'Lymhurst').rate.toFixed(1), '36.7');
  assert.equal(productionBonus(cloth, 'Lymhurst', true).rate.toFixed(1), '53.9');
  assert.equal(productionBonus(cloth, 'Martlock').rate.toFixed(1), '15.3');
});
test('unknown bonuses are reported and invalid daily values ignored', () => {
  const b = productionBonus({ craftingcategory: null }, 'Caerleon', false, 99);
  assert.equal(b.recognized, false);
  assert.equal(b.dailyBonus, 0);
});
test('premium market fees distinguish orders from instant sales',()=>{
  assert.deepEqual(marketFees(true,'order'),{tax:4,setup:2.5,total:6.5});
  assert.deepEqual(marketFees(false,'instant'),{tax:8,setup:0,total:8});
});
test('quality prices are weighted without masterpieces or missing values',()=>{
  assert.equal(averageQualityPrice({1:100,2:100,3:100,4:100,5:99999}),100);
  assert.equal(averageQualityPrice({1:100,2:100,3:100}),null);
  assert.equal(averageQualityPrice({1:100,2:100},true),100);
  assert.equal(averageQualityPrice({},true),null);
  assert.ok(Math.abs(averageQualityPrice({1:100,2:200,3:300,4:400})-(68.9*100+25*200+5*300+400)/99.9)<1e-8);
});
test('hideout power and zone quality affect matching crafting specialties',()=>{
  const armor={shopcategory:'armor',craftingcategory:'leather_armor'};
  const b=productionBonus(armor,'Caerleon',false,0,{location:'hideout',hideoutType:'outlands',power:5,zoneQuality:6,biome:'swamp'});
  assert.equal(b.powerBonus,18);
  assert.equal(b.specialtyBonus,40);
  assert.equal(b.rate.toFixed(1),'36.7');
  const roads=productionBonus(cloth,'Caerleon',false,0,{location:'hideout',hideoutType:'roads',resource:'fiber'});
  assert.equal(roads.total,20);
});
test('recommendation uses a matching hideout only when its return beats city bonuses',()=>{
  const item={shopcategory:'armor',craftingcategory:'plate_shoes'};
  const result=recommendedHideout(item,false,0,{power:6,zoneQuality:1});
  assert.equal(result.biome,'highland');
  assert.ok(result.rate>result.cityRate);
  assert.equal(recommendedHideout(item,false,0,{power:1,zoneQuality:1}),null);
});
test('material prices select the cheapest available sell offer by city',()=>{
  const rows=[
    {item_id:'T4_METALBAR',city:'Martlock',quality:1,sell_price_min:120},
    {item_id:'T4_METALBAR',city:'Caerleon',quality:1,sell_price_min:90},
    {item_id:'T4_METALBAR',city:'Other',quality:1,sell_price_min:10},
    {item_id:'T4_METALBAR',city:'Martlock',quality:2,sell_price_min:20},
    {item_id:'T4_METALBAR',city:'Martlock',quality:1,sell_price_min:0}
  ];
  assert.equal(cheapestMarketRow(rows,'T4_METALBAR',['Martlock','Caerleon']).city,'Caerleon');
  assert.equal(cheapestMarketRow(rows,'T4_CLOTH',['Martlock']),null);
});
test('best crafting city follows the item specialty',()=>{
  assert.equal(bestCraftCity({shopcategory:'armor',craftingcategory:'plate_shoes'}).city,'Martlock');
  assert.equal(bestCraftCity(cloth).city,'Lymhurst');
});
test('validated reference updates production and market fees',()=>{
  assert.equal(setProductionReference({}),false);
  const data={bonusComponents:{baseCityBonus:.2,citySpecialtyCrafting:.1,citySpecialtyRefining:.3,
    focusBonus:.5,dailyBonusSilver:.1,dailyBonusGold:.2},
    marketFees:{salesTaxPremium:.03,salesTaxNonPremium:.07,orderSetupFee:.02},
    craftingBonusCity:{plate_shoes:'Martlock'},refiningBonusCity:{fiber:'Lymhurst'}};
  assert.equal(setProductionReference(data),true);
  assert.equal(productionBonus({craftingcategory:'plate_shoes'},'Martlock').total,30);
  assert.equal(marketFees(true,'order').total,5);
  assert.deepEqual(dailyRates(),[10,20]);
});
