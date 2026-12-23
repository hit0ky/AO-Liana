import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { marketId, itemNames, makeSearchIndex, searchItems, tierLabel, tierChoices, enchantableRefinement, craftOutputId, isSelectableCraft, isEnchantableMaterial, enchantedMaterialId, focusCostFor } from '../src/item-search.js';
import { translate } from '../src/i18n.js';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const localized=read(new URL('../src/data/item-names.json', import.meta.url)), recipes=read(new URL('../src/data/recipes-source.json', import.meta.url)), english=read(new URL('../src/data/names-source.json', import.meta.url));
const index=makeSearchIndex(recipes,localized,english);
test('catalog excludes standalone artifacts and mounts while allowing craftable items',()=>{
  const recipe=(id,category,material)=>({uniquename:id,shopcategory:category,variants:[{resources:[{item:material}]}]});
  assert.equal(isSelectableCraft(recipe('T4_BAG','accessories','T4_LEATHER')),true);
  assert.equal(isSelectableCraft(recipe('T4_ARTEFACT_TEST','artefacts','T4_RUNE')),false);
  assert.equal(isSelectableCraft(recipe('T4_MOUNT_HORSE','mounts','T4_HIDE')),false);
  assert.equal(isSelectableCraft(recipe('T4_TEST','armor','T4_ARTEFACT_TEST')),true);
  assert.equal(isSelectableCraft({uniquename:'T4_TEST',shopcategory:'armor'}),false);
});
test('tier selection stays within the item family and refinement enchantments use resource IDs',()=>{
  const tiers=tierChoices('T5_LEATHER',recipes);
  assert.ok(tiers.some(t=>t.id==='T4_LEATHER'));
  assert.ok(tiers.some(t=>t.id==='T8_LEATHER'));
  assert.ok(tiers.every(t=>/^T\d+_LEATHER$/.test(t.id)));
  const leather=recipes.find(r=>r.uniquename==='T5_LEATHER');
  assert.equal(enchantableRefinement(leather),true);
  assert.equal(craftOutputId(leather.uniquename,2,leather),'T5_LEATHER_LEVEL2@2');
  assert.equal(craftOutputId('T5_BAG',2,recipes.find(r=>r.uniquename==='T5_BAG')),'T5_BAG@2');
});
test('Russian and English queries find the same item', () => {
  const id='T4_ARMOR_CLOTH_SET2';
  assert.ok(searchItems('мантия клирика',index).some(x=>x.id===id));
  assert.ok(searchItems('cleric robe',index).some(x=>x.id===id));
  assert.deepEqual(itemNames('T4_CLOTH',localized,english),['Fine Cloth','Изысканная ткань']);
});
test('supplemental recipes add missing weapons, offhands and capes to craft search', () => {
  const extra=read(new URL('../src/data/extra-recipes.json', import.meta.url));
  assert.equal(extra.length,151);
  assert.ok(extra.every(isSelectableCraft));
  assert.ok(extra.every(r=>itemNames(r.uniquename,localized,english)[1]!==r.uniquename.replace(/^T\d+_/,'')));
  const full=makeSearchIndex([...recipes,...extra],localized,english);
  assert.ok(searchItems('светоч',full).some(x=>x.id==='T4_2H_SHAPESHIFTER_AVALON'));
  assert.ok(searchItems('посох порождений ада',full).some(x=>x.id==='T4_2H_SHAPESHIFTER_HELL'));
  assert.ok(searchItems('астральный посох',full).some(x=>x.id==='T4_2H_ARCANESTAFF_CRYSTAL'));
  assert.ok(searchItems('факел синего пламени',full).some(x=>x.id==='T4_OFF_TORCH_CRYSTAL'));
  assert.ok(searchItems('авалонский плащ',full).some(x=>x.id==='T4_CAPEITEM_AVALON'));
});
test('enchanted material IDs and tier labels', () => {
  assert.equal(marketId('T4_CLOTH_LEVEL1'),'T4_CLOTH_LEVEL1@1');
  assert.equal(tierLabel('T4_CLOTH_LEVEL1'),'T4.1');
  assert.equal(itemNames('T4_CLOTH_LEVEL1',localized,english)[1],'Необычная изысканная ткань');
  assert.equal(isEnchantableMaterial('T6_PLANKS'),true);
  assert.equal(isEnchantableMaterial('T5_PLANKS'),true);
  assert.equal(isEnchantableMaterial('T6_STONEBLOCK'),false);
  assert.equal(enchantedMaterialId('T6_PLANKS',3),'T6_PLANKS_LEVEL3@3');
  assert.equal(enchantedMaterialId('T5_PLANKS',3),'T5_PLANKS_LEVEL3@3');
  assert.equal(enchantedMaterialId('T6_WOOD',2),'T6_WOOD_LEVEL2@2');
  assert.equal(enchantedMaterialId('T6_PLANKS',0),'T6_PLANKS');
  assert.equal(enchantedMaterialId('T6_ARTEFACT_TEST',3),'T6_ARTEFACT_TEST');
  assert.equal(itemNames(enchantedMaterialId('T6_PLANKS',3),localized,english)[1],'Уникальные брусья из кровавого дерева');
});
test('interface translation handles text and dynamic labels', () => {
  assert.equal(translate('Материалы и цены','en'),'Materials and prices');
  assert.equal(translate('8 шт. / крафт','en'),'8 units / craft');
  assert.match(translate('Цены берутся из Albion Online Data Project. Данные могут быть устаревшими. При необходимости измените цены вручную.','en'),/^Prices come/);
  assert.equal(translate('Расчётная цена','en'),'Estimated price');
  assert.equal(translate('Материалы и цены','ru'),'Материалы и цены');
});
test('focus cost resolves for base, enchanted and refined recipes', () => {
  const dragon=read(new URL('../src/data/dragon-data.json', import.meta.url));
  assert.ok(Object.keys(dragon.focusCosts).length>=100);
  const bag=recipes.find(r=>r.uniquename==='T4_BAG');
  assert.equal(focusCostFor(bag,0,dragon.focusCosts),858);
  assert.equal(focusCostFor(bag,1,dragon.focusCosts),1501);
  assert.equal(focusCostFor(bag,4,dragon.focusCosts),8042);
  const cloth=recipes.find(r=>r.uniquename==='T4_CLOTH');
  assert.equal(focusCostFor(cloth,0,dragon.focusCosts),54);
  assert.equal(focusCostFor(cloth,2,dragon.focusCosts),164);
  const dragonArmor=dragon.recipes.find(r=>r.uniquename==='T4_HEAD_LEATHER_DRAGON');
  assert.equal(focusCostFor(dragonArmor,0,dragon.focusCosts),429);
  assert.ok(focusCostFor(dragonArmor,2,dragon.focusCosts)>0);
});
