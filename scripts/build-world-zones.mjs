import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CITY_SOURCES = ['Thetford', 'Lymhurst', 'Bridgewatch', 'Fort Sterling', 'Martlock', 'Caerleon'];
const BIOME_TOKENS = { FR: 'forest', HL: 'highland', ST: 'steppe', SW: 'swamp', MN: 'mountain', MI: 'mists' };
const DEFAULT_INPUT = 'C:/Users/Sacra/AppData/Local/Temp/avm-res';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function biomeFromFile(file) {
  if (typeof file !== 'string') return '';
  for (const token of file.split('_')) {
    if (Object.hasOwn(BIOME_TOKENS, token)) return BIOME_TOKENS[token];
  }
  return '';
}

function buildGraph(adjacency) {
  const source = adjacency?.zones || adjacency || {};
  const graph = new Map();
  const ensure = name => {
    if (!graph.has(name)) graph.set(name, new Set());
    return graph.get(name);
  };
  for (const [name, info] of Object.entries(source)) {
    ensure(name);
    for (const neighbor of info?.neighbors || []) {
      ensure(name).add(neighbor);
      ensure(neighbor).add(name);
    }
  }
  return graph;
}

function assignCities(adjacency, sources = CITY_SOURCES) {
  const graph = buildGraph(adjacency);
  const dist = new Map();
  const city = new Map();
  const queue = [];
  for (const source of [...sources].sort()) {
    if (!graph.has(source) || dist.has(source)) continue;
    dist.set(source, 0);
    city.set(source, source);
    queue.push(source);
  }
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    const nextDist = dist.get(node) + 1;
    const fromCity = city.get(node);
    for (const neighbor of [...graph.get(node)].sort()) {
      if (!dist.has(neighbor)) {
        dist.set(neighbor, nextDist);
        city.set(neighbor, fromCity);
        queue.push(neighbor);
      } else if (dist.get(neighbor) === nextDist && fromCity < city.get(neighbor)) {
        city.set(neighbor, fromCity);
      }
    }
  }
  return city;
}

export function buildWorldZones({ positions, royalZones, adjacency, aobd }) {
  const royalByName = new Map();
  for (const zone of royalZones || []) {
    if (zone?.name && !royalByName.has(zone.name)) royalByName.set(zone.name, zone);
  }
  const aobdByName = new Map();
  for (const zone of Object.values(aobd || {})) {
    if (!zone?.name) continue;
    const biome = biomeFromFile(zone.file);
    const prev = aobdByName.get(zone.name);
    if (prev === undefined || (!prev && biome)) aobdByName.set(zone.name, biome);
  }
  const nearest = assignCities(adjacency);
  const zones = (positions || []).map(position => {
    const name = position.name;
    const royal = royalByName.get(name);
    const color = position.color === 'city' && royal?.color === 'city-black' ? 'city-black' : position.color;
    const tier = Number.isInteger(royal?.tier) ? royal.tier : null;
    const quality = color === 'black' && Number.isInteger(royal?.quality) ? royal.quality : null;
    return {
      name,
      color,
      tier,
      biome: aobdByName.get(name) || '',
      quality,
      city: nearest.get(name) || '',
      x: position.x,
      y: position.y,
      portal: typeof name === 'string' && name.endsWith(' Portal')
    };
  });
  zones.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { zones };
}

function parseArgs(argv) {
  const args = { input: DEFAULT_INPUT, output: path.join(repoRoot, 'src', 'data', 'world-zones.json') };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input' && argv[i + 1]) args.input = argv[++i];
    else if (argv[i] === '--output' && argv[i + 1]) args.output = path.resolve(argv[++i]);
  }
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { input, output } = parseArgs(process.argv.slice(2));
  const read = name => JSON.parse(readFileSync(path.join(input, name), 'utf8'));
  const result = buildWorldZones({
    positions: read('world-positions.json'),
    royalZones: read('royal-zones.json'),
    adjacency: read('world-adjacency.json'),
    aobd: read('aobd-zones.json')
  });
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  console.log(`Saved ${result.zones.length} world zones to ${output}`);
}
