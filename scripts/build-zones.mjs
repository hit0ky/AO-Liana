import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_URL = 'https://raw.githubusercontent.com/xxWiFixx/avalon-mapper/main/app/data-static/zone-data.json';
export const RESOURCE_TYPES = ['ore', 'wood', 'fiber', 'hide', 'rock'];
export const FACTION_CODES = ['HER', 'MOR', 'UND', 'KPR', 'AVA'];
export const NODE_TIERS = [6, 7, 8];
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(name, message) {
  throw new Error(`Zone "${name}": ${message}`);
}

function buildNode(name, index, node) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) fail(name, `resNodes[${index}] is not an object`);
  const { main, sub, big, tier } = node;
  if (!RESOURCE_TYPES.includes(main)) fail(name, `resNodes[${index}].main is invalid: ${main}`);
  if (sub !== null && !RESOURCE_TYPES.includes(sub)) fail(name, `resNodes[${index}].sub is invalid: ${sub}`);
  if (typeof big !== 'boolean') fail(name, `resNodes[${index}].big is invalid: ${big}`);
  if (!NODE_TIERS.includes(tier)) fail(name, `resNodes[${index}].tier is invalid: ${tier}`);
  return { main, sub, big, tier };
}

function buildDungeons(name, dungeons) {
  if (!dungeons || typeof dungeons !== 'object' || Array.isArray(dungeons)) fail(name, 'dungeons is not an object');
  const { solo, group, elite, factions } = dungeons;
  for (const [key, value] of [['solo', solo], ['group', group], ['elite', elite]]) {
    if (!Number.isInteger(value) || value < 0) fail(name, `dungeons.${key} is invalid: ${value}`);
  }
  if (!Array.isArray(factions)) fail(name, 'dungeons.factions is not an array');
  for (const faction of factions) {
    if (!FACTION_CODES.includes(faction)) fail(name, `dungeons.factions has invalid code: ${faction}`);
  }
  return { solo, group, elite, factions: [...factions] };
}

export function buildZones(current, source) {
  if (!current || typeof current !== 'object' || Array.isArray(current)) throw new Error('Current zones data must be an object');
  if (!Array.isArray(source)) throw new Error('Source zone data must be an array');
  const byName = new Map();
  for (const entry of source) {
    if (!entry || typeof entry.name !== 'string' || !entry.name) throw new Error('Source zone is missing a name');
    if (byName.has(entry.name)) throw new Error(`Duplicate source zone: ${entry.name}`);
    byName.set(entry.name, entry);
  }
  const names = Object.keys(current);
  const missing = names.filter(name => !byName.has(name));
  const extra = [...byName.keys()].filter(name => !Object.hasOwn(current, name));
  if (missing.length || extra.length) {
    const parts = [];
    if (missing.length) parts.push(`missing in source (${missing.length}): ${missing.slice(0, 5).join(', ')}`);
    if (extra.length) parts.push(`not in current zones (${extra.length}): ${extra.slice(0, 5).join(', ')}`);
    throw new Error('Zone names do not match: ' + parts.join('; '));
  }
  const result = {};
  for (const name of names) {
    const zone = current[name];
    const entry = byName.get(name);
    if (!zone || typeof zone !== 'object' || Array.isArray(zone)) fail(name, 'current zone data is invalid');
    if (!(entry.resTier === null || Number.isInteger(entry.resTier))) fail(name, `resTier is invalid: ${entry.resTier}`);
    if (!Array.isArray(entry.resNodes)) fail(name, 'resNodes is not an array');
    result[name] = {
      ...zone,
      resTier: entry.resTier,
      resNodes: entry.resNodes.map((node, index) => buildNode(name, index, node)),
      dungeons: buildDungeons(name, entry.dungeons)
    };
  }
  return result;
}

async function loadSource(input) {
  if (/^https?:\/\//i.test(input)) {
    const response = await fetch(input, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Failed to download ${input}: HTTP ${response.status}`);
    return JSON.parse(await response.text());
  }
  if (!existsSync(input)) throw new Error(`Source file not found: ${input}`);
  return JSON.parse(readFileSync(input, 'utf8'));
}

function parseArgs(argv) {
  const args = { input: '', output: path.join(repoRoot, 'src', 'data', 'zones.json') };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input') {
      if (!argv[i + 1]) throw new Error('--input requires a path or URL');
      args.input = argv[++i];
    } else if (argv[i] === '--output') {
      if (!argv[i + 1]) throw new Error('--output requires a path');
      args.output = path.resolve(argv[++i]);
    } else if (!argv[i].startsWith('--') && !args.input) {
      args.input = argv[i];
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const local = path.join(os.tmpdir(), 'zone-data.json');
    const input = args.input || (existsSync(local) ? local : SOURCE_URL);
    const current = JSON.parse(readFileSync(args.output, 'utf8'));
    const source = await loadSource(input);
    const result = buildZones(current, source);
    writeFileSync(args.output, JSON.stringify(result));
    console.log(`Saved ${Object.keys(result).length} zones with resource nodes to ${args.output}`);
  } catch (error) {
    console.error('build-zones: ' + error.message);
    process.exitCode = 1;
  }
}
