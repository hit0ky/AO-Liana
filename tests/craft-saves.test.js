import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { craftSnapshot, readCraftSaves, writeCraftSaves } from '../src/craft-saves.js';
import { makeSearchIndex, searchItems } from '../src/item-search.js';
const read = f=>JSON.parse(readFileSync(f,'utf8'));
test('dragonslayer recipes include all tiers, nonreturnable artifacts and enchantments',()=>{
  const {recipes,names}=read(new URL('../src/data/dragon-data.json', import.meta.url));
  assert.equal(recipes.length,15);
  for(const r of recipes){
    assert.ok(r.variants[0].resources.some(m=>m.noReturn));
    assert.equal(Object.keys(r.enchantments).length,4);
    assert.ok(r.enchantments[4].resources[0].item.endsWith('_LEVEL4'));
    assert.ok(names[r.uniquename]?.[1]);
  }
  const index=makeSearchIndex(recipes,names,{});
  assert.ok(searchItems('куртка драконоборца',index).length);
  assert.ok(searchItems('сапоги драконоборца',index).length);
  assert.ok(searchItems('dragonslayer jacket',index).length);
});
test('saved calculations round trip independently of edits',()=>{
  const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  const craft={id:'T4_ARMOR_LEATHER_DRAGON',city:'Thetford',qty:5,focus:true,enchant:4,
    prices:{T4_LEATHER:100},returns:{T4_LEATHER:false},sale:500,tax:6.5};
  const snapshot=craftSnapshot(craft);
  writeCraftSaves(storage,[{id:'one',name:'Test',updated:123,craft:snapshot}]);
  craft.prices.T4_LEATHER=200;
  assert.equal(readCraftSaves(storage)[0].craft.prices.T4_LEATHER,100);
  assert.equal(readCraftSaves(storage)[0].craft.enchant,4);
  assert.equal(readCraftSaves(storage)[0].craft.returns.T4_LEATHER,false);
});
test('manual price overrides and market timestamps survive saving',()=>{
  const snap=craftSnapshot({id:'T4_BAG',prices:{T4_LEATHER:100},qualityPrices:{1:200},
    manualPrices:{T4_LEATHER:true,'quality:1':true},priceTimes:{T4_CLOTH:'2026-01-01T12:00:00Z'},priceCities:{T4_CLOTH:'Lymhurst'}});
  assert.equal(snap.manualPrices.T4_LEATHER,true);
  assert.equal(snap.manualPrices['quality:1'],true);
  assert.equal(snap.priceTimes.T4_CLOTH,'2026-01-01T12:00:00Z');
  assert.equal(snap.priceCities.T4_CLOTH,'Lymhurst');
});
test('Black Market sale city survives saving while crafting city stays a city',()=>{
  const snap=craftSnapshot({id:'T4_BAG',city:'Black Market',craftCity:'Black Market',
    saleMode:'instant',priceCities:{T4_LEATHER:'Black Market'}});
  assert.equal(snap.city,'Black Market');
  assert.equal(snap.saleMode,'instant');
  assert.equal(snap.craftCity,'Caerleon');
  assert.equal(snap.priceCities.T4_LEATHER,'Black Market');
});
