import { readFileSync, writeFileSync } from 'node:fs';

// Usage: node build-dragon-data.mjs raw-items.json formatted-items.json
const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const formatted = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const recipes = [];
const names = {};
const wanted = new Set();
function requirements(r) {
  const resources = [r?.craftresource || []].flat().map(m => {
    wanted.add(m['@uniquename']);
    return { item: m['@uniquename'], count: Number(m['@count']), ...(m['@maxreturnamount'] === '0' ? { noReturn: true } : {}) };
  });
  return { resources, amountCrafted: 1, silver: Number(r?.['@silver'] || 0) };
}
for (const item of raw.items.equipmentitem) {
  const id = item['@uniquename'];
  if (!/^T[4-8]_(ARMOR|HEAD|SHOES)_LEATHER_DRAGON$/.test(id || '')) continue;
  const variant = requirements(item.craftingrequirements);
  const enchantments = {};
  for (const e of [item.enchantments?.enchantment || []].flat()) {
    enchantments[e['@enchantmentlevel']] = requirements(e.craftingrequirements);
  }
  wanted.add(id);
  recipes.push({ uniquename: id, tier: Number(id[1]), shopcategory: 'armor',
    craftingcategory: 'leather_armor', variants: [variant], enchantments });
}
for (const item of formatted) {
  const id = item.UniqueName || item.LocalizationNameVariable?.replace(/^@ITEMS_/, '');
  const en = item.LocalizedNames?.['EN-US'], ru = item.LocalizedNames?.['RU-RU'];
  if (wanted.has(id) && en && ru) names[id] = [en, ru];
}
writeFileSync('src/data/dragon-data.json', JSON.stringify({ recipes, names }));
console.log('Saved', recipes.length, 'recipes and', Object.keys(names).length, 'names');
