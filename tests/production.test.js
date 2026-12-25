import test from 'node:test';
import assert from 'node:assert/strict';
import { productionBonus, isRefinedResource, marketFees, averageQualityPrice, recommendedHideout, cheapestMarketRow, bestCraftCity, bestCraftSetup, bestSaleMarket, salePriceAvailable, estimatedSalePrice, setProductionReference, dailyRates, requiredMaterialCount, effectiveMaterialCount, materialPurchaseSummary, isReturnableMaterial, materialCost, focusAccounting } from '../src/production.js';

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
test('required material count scales with the number of crafts and rounds up',()=>{
  assert.equal(requiredMaterialCount(8,1),8);
  assert.equal(requiredMaterialCount(8,5),40);
  assert.equal(requiredMaterialCount(2,0),2);
  assert.equal(requiredMaterialCount(3,2.9),9);
  assert.equal(requiredMaterialCount(3.2,1),4);
  assert.equal(requiredMaterialCount(undefined,4),0);
});
test('effective material count applies return rate only to returnable materials',()=>{
  assert.equal(effectiveMaterialCount(8,5,36.7,true),25);
  assert.equal(effectiveMaterialCount(8,5,36.7,false),40);
  assert.equal(effectiveMaterialCount(1,4,50,true),2);
  assert.equal(isReturnableMaterial('T4_LEATHER'),true);
  assert.equal(isReturnableMaterial('T4_ARTEFACT_TEST'),false);
  assert.equal(isReturnableMaterial('T4_ARTIFACT_TEST'),false);
  assert.equal(isReturnableMaterial('T4_TOKEN_TEST'),false);
  assert.equal(isReturnableMaterial('T4_LEATHER',true),false);
});
test('material purchase summary keeps whole gross and return amounts rounded up',()=>{
  const one=materialPurchaseSummary(4,1,46.5,true);
  assert.equal(one.gross,4);
  assert.equal(one.total,2);
  assert.equal(one.returned,2);
  const many=materialPurchaseSummary(4,5,46.5,true);
  assert.equal(many.gross,20);
  assert.equal(many.total,10);
  assert.equal(many.returned,10);
  const fractional=materialPurchaseSummary(3.2,1,0,true);
  assert.equal(fractional.gross,4);
  assert.equal(fractional.total,4);
  assert.equal(fractional.returned,0);
  const noReturn=materialPurchaseSummary(4,5,46.5,false);
  assert.equal(noReturn.gross,20);
  assert.equal(noReturn.total,20);
  assert.equal(noReturn.returned,0);
});
test('premium market fees distinguish orders from instant sales',()=>{
  assert.deepEqual(marketFees(true,'order'),{tax:4,setup:2.5,total:6.5});
  assert.deepEqual(marketFees(false,'instant'),{tax:8,setup:0,total:8});
});
test('focus accounting totals focus points and silver saved by focus',()=>{
  const mats=[{id:'T4_CLOTH',count:8,returnable:true},{id:'T4_LEATHER',count:8,returnable:true},{id:'T4_ARTEFACT_TEST',count:1,returnable:false}];
  const prices={T4_CLOTH:300,T4_LEATHER:400,T4_ARTEFACT_TEST:5000};
  const withoutFocus=materialCost(mats,prices,10,15.25,{});
  const withFocus=materialCost(mats,prices,10,43.5,{});
  assert.equal(withoutFocus,96900);
  assert.equal(withFocus,81500);
  assert.equal(materialCost(mats,prices,10,43.5,{T4_CLOTH:false,T4_LEATHER:false}),106000);
  const summary=focusAccounting({perCraft:858,qty:10,costWithFocus:withFocus,costWithoutFocus:withoutFocus});
  assert.equal(summary.perCraft,858);
  assert.equal(summary.total,8580);
  assert.equal(summary.savings,15400);
  assert.ok(Math.abs(summary.perPoint-15400/8580)<1e-9);
  const missing=focusAccounting({perCraft:0,qty:3,costWithFocus:500,costWithoutFocus:500});
  assert.equal(missing.total,0);
  assert.equal(missing.savings,0);
  assert.equal(missing.perPoint,null);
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
  const outliers=[
    {item_id:'T4_METALBAR',city:'Martlock',quality:1,sell_price_min:120},
    {item_id:'T4_METALBAR',city:'Caerleon',quality:1,sell_price_min:90},
    {item_id:'T4_METALBAR',city:'Lymhurst',quality:1,sell_price_min:1}
  ];
  assert.equal(cheapestMarketRow(outliers,'T4_METALBAR',['Martlock','Caerleon','Lymhurst']).city,'Caerleon');
  assert.equal(cheapestMarketRow(outliers,'T4_METALBAR',['Martlock','Caerleon','Lymhurst']).sell_price_min,90);
});
test('best crafting city follows the item specialty',()=>{
  assert.equal(bestCraftCity({shopcategory:'armor',craftingcategory:'plate_shoes'}).city,'Martlock');
  assert.equal(bestCraftCity(cloth).city,'Lymhurst');
});
test('best craft setup chooses the highest return between city and hideout',()=>{
  const shoes=bestCraftSetup({shopcategory:'armor',craftingcategory:'plate_shoes'});
  assert.equal(shoes.location,'hideout');
  assert.equal(shoes.hideoutType,'outlands');
  assert.equal(shoes.power,9);
  assert.equal(shoes.zoneQuality,6);
  assert.equal(shoes.biome,'highland');
  assert.ok(shoes.rate>shoes.cityRate);
  const refined=bestCraftSetup(cloth);
  assert.equal(refined.location,'city');
  assert.equal(refined.craftCity,'Lymhurst');
  assert.equal(refined.rate,refined.cityRate);
  const bagSetup=bestCraftSetup(bag);
  assert.equal(bagSetup.location,'city');
  assert.equal(bagSetup.craftCity,'Brecilien');
});
test('best sale market compares cities and sale modes after fees',()=>{
  const rows=[
    {item_id:'T4_BAG',city:'Caerleon',quality:1,sell_price_min:1000,buy_price_max:940},
    {item_id:'T4_BAG',city:'Martlock',quality:1,sell_price_min:1100,buy_price_max:1080},
    {item_id:'T4_BAG',city:'Lymhurst',quality:1,sell_price_min:1100,buy_price_max:500}
  ];
  const best=bestSaleMarket(rows,'T4_BAG',['Caerleon','Martlock','Lymhurst']);
  assert.equal(best.city,'Martlock');
  assert.equal(best.mode,'instant');
  assert.ok(Math.abs(best.net-1080*0.96)<1e-8);
  assert.equal(bestSaleMarket(rows,'T4_HAMMER',['Caerleon']),null);
  const outlierRows=[
    {item_id:'T4_BAG',city:'Caerleon',quality:1,sell_price_min:9800000},
    {item_id:'T4_BAG',city:'Martlock',quality:1,sell_price_min:1100},
    {item_id:'T4_BAG',city:'Lymhurst',quality:1,sell_price_min:1200}
  ];
  const outlierBest=bestSaleMarket(outlierRows,'T4_BAG',['Caerleon','Martlock','Lymhurst']);
  assert.equal(outlierBest.city,'Lymhurst');
  assert.equal(outlierBest.mode,'order');
  assert.equal(outlierBest.price,1200);
});
test('best sale market averages quality prices for expected revenue',()=>{
  const rows=[1,2,3,4].map(q=>({item_id:'T4_BAG',city:'Caerleon',quality:q,
    sell_price_min:500*q,buy_price_max:500*q+10}));
  const best=bestSaleMarket(rows,'T4_BAG',['Caerleon'],{quality:true});
  assert.equal(best.city,'Caerleon');
  assert.equal(best.mode,'instant');
  assert.ok(Math.abs(best.price-averageQualityPrice({1:510,2:1010,3:1510,4:2010},true))<1e-8);
});
test('best sale market compares Black Market buy orders with cities',()=>{
  const rows=[
    {item_id:'T4_SWORD',city:'Caerleon',quality:1,sell_price_min:5000,buy_price_max:4000},
    {item_id:'T4_SWORD',city:'Black Market',quality:1,sell_price_min:0,buy_price_max:6000}
  ];
  const best=bestSaleMarket(rows,'T4_SWORD',['Caerleon','Black Market']);
  assert.equal(best.city,'Black Market');
  assert.equal(best.mode,'instant');
  assert.ok(Math.abs(best.net-6000*0.96)<1e-8);
});
test('sale price availability detects empty city and sale mode listings',()=>{
  const rows=[
    {item_id:'T5_ARMOR',city:'Fort Sterling',quality:1,sell_price_min:0,buy_price_max:0},
    {item_id:'T5_ARMOR',city:'Fort Sterling',quality:2,sell_price_min:0,buy_price_max:0},
    {item_id:'T5_ARMOR',city:'Lymhurst',quality:2,sell_price_min:200000,buy_price_max:0},
    {item_id:'T4_BAG',city:'Caerleon',quality:1,sell_price_min:500,buy_price_max:450}
  ];
  assert.equal(salePriceAvailable(rows,'T5_ARMOR','Fort Sterling','order',{quality:true}),false);
  assert.equal(salePriceAvailable(rows,'T5_ARMOR','Lymhurst','order',{quality:true}),true);
  assert.equal(salePriceAvailable(rows,'T5_ARMOR','Lymhurst','instant',{quality:true}),false);
  assert.equal(salePriceAvailable(rows,'T4_BAG','Caerleon','order'),true);
  assert.equal(salePriceAvailable(rows,'T4_BAG','Fort Sterling','order'),false);
});
test('estimated sale price averages available markets by mode and quality',()=>{
  const rows=[
    {item_id:'T5_ROBE',city:'A',quality:1,sell_price_min:100,buy_price_max:80},
    {item_id:'T5_ROBE',city:'B',quality:1,sell_price_min:200,buy_price_max:0},
    {item_id:'T5_ROBE',city:'C',quality:1,sell_price_min:0,buy_price_max:300},
    {item_id:'T5_ROBE',city:'A',quality:2,sell_price_min:400,buy_price_max:0},
    {item_id:'T5_ROBE',city:'B',quality:2,sell_price_min:0,buy_price_max:500}
  ];
  assert.equal(estimatedSalePrice(rows,'T5_ROBE',['A','B','C'],{mode:'order'}),150);
  assert.equal(estimatedSalePrice(rows,'T5_ROBE',['A','B','C'],{mode:'instant'}),190);
  const weighted=(68.9*150+25*400)/93.9;
  assert.ok(Math.abs(estimatedSalePrice(rows,'T5_ROBE',['A','B'],{quality:true,mode:'order'})-weighted)<1e-8);
  assert.equal(estimatedSalePrice(rows,'T5_ROBE',['B','C'],{quality:true,mode:'order'}),200);
  assert.equal(estimatedSalePrice(rows,'T5_MISSING',['A','B']),null);
  assert.equal(estimatedSalePrice([
    {item_id:'T5_ROBE',city:'A',quality:1,sell_price_min:100},
    {item_id:'T5_ROBE',city:'B',quality:1,sell_price_min:200},
    {item_id:'T5_ROBE',city:'C',quality:1,sell_price_min:9800000}
  ],'T5_ROBE',['A','B','C'],{mode:'order'}),150);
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
