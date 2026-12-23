import { readFileSync, writeFileSync } from 'node:fs';

// Usage: node build-item-names.mjs path/to/formatted/items.json
const source = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const result = {};
for (const item of source) {
  const id = item.UniqueName || item.LocalizationNameVariable?.replace(/^@ITEMS_/, '');
  const en = item.LocalizedNames?.['EN-US'];
  const ru = item.LocalizedNames?.['RU-RU'];
  if (id && en && ru && /^[A-Z0-9_@.-]+$/.test(id)) result[id] = [en, ru];
}
for (const item of source) {
  const id = item.LocalizationNameVariable?.replace(/^@ITEMS_/, '');
  const names = item.LocalizedNames;
  if (id && names?.['EN-US'] && names?.['RU-RU'] && !result[id]) result[id] = [names['EN-US'], names['RU-RU']];
}
writeFileSync('src/data/item-names.json', JSON.stringify(result));
console.log('Saved ' + Object.keys(result).length + ' localized names.');
