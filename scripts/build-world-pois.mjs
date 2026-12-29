// Offline rebuild of world zone POIs for src/data/world-zones.json from local copies of game data dumps.
// Sources (downloaded manually, the script itself never touches the network):
//   world.xml:     https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/world.xml
//   cluster files: https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/<file>.cluster.xml
//   zone file map: https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/master/web/ao-bin-dumps/zones.json
// ao-bin-dumps has no LICENSE file: it is a dump of game data, not a licensed library.
// Usage:
//   node scripts/build-world-pois.mjs --world-xml <world.xml> --cluster-dir <dir> --zones <orr-zones.json>
//     [--input <world-zones.json>] [--output <world-zones.json>]

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORLD_XML_URL = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/world.xml';
export const CLUSTER_URL_TEMPLATE = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/<file>.cluster.xml';
export const OPENRADAR_ZONES_URL = 'https://raw.githubusercontent.com/Nouuu/Albion-Online-OpenRadar/master/web/ao-bin-dumps/zones.json';
export const POI_KINDS = ['castle', 'castleOutpost', 'smuggler', 'static', 'factionOutpost', 'resourceHotspot', 'territory'];
export const RESOURCE_TYPES = ['ore', 'wood', 'fiber', 'hide', 'rock'];
export const STATIC_ENTRANCE_TYPES = ['main', 'side'];
export const TERRITORY_TYPES = ['resource', 'farm'];
const MAX_ONE_KINDS = ['castle', 'castleOutpost', 'smuggler'];
const COORD_MIN = -500;
const COORD_MAX = 500;
const HOTSPOT_RADIUS = 80;
const STATIC_TIER_MIN = 3;
const STATIC_TIER_MAX = 8;
const MAX_STATICS = 3;
const MAX_STATIC_MAIN = 1;

const STATIC_ENTRANCES = { Main: 'main', Side: 'side' };
const RESOURCE_MARKERS = { Ore: 'ore', Wood: 'wood', Fiber: 'fiber', Hide: 'hide', Stone: 'rock' };
const MARKER_KINDS = { Castle: 'castle', Castle_Outpost: 'castleOutpost', LevelMarker_Smugglers_Den: 'smuggler' };
const FALLBACK_MARKERS = { smuggler: 'LevelMarker_Smugglers_Den', castleOutpost: 'Castle_Outpost', castle: 'Castle' };

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseAttrs(text) {
  const attrs = {};
  for (const match of text.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g)) attrs[match[1]] = match[2];
  return attrs;
}

function parsePair(value) {
  const parts = String(value || '').trim().split(/\s+/).map(Number);
  if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return null;
  return { x: Math.round(parts[0]), y: Math.round(parts[1]) };
}

function parseWorldDocument(xml) {
  if (typeof xml !== 'string') throw new Error('worldXml must be a string');
  const clusters = [];
  const dngTiers = new Map();
  for (const part of xml.split(/(?=<cluster id=")/)) {
    if (!part.startsWith('<cluster id="')) continue;
    const end = part.indexOf('</cluster>');
    const chunk = end === -1 ? part : part.slice(0, end + '</cluster>'.length);
    const open = chunk.match(/^<cluster\b([^>]*)>/);
    if (!open) continue;
    const attrs = parseAttrs(open[1]);
    const markers = [];
    for (const section of chunk.matchAll(/<(minimapmarkers|worldmapmarkers)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      for (const match of section[2].matchAll(/<marker\b([^>]*)>/g)) {
        const marker = parseAttrs(match[1]);
        if (marker.type && marker.pos) markers.push([marker.type, marker.pos]);
      }
    }
    const territories = [];
    for (const section of chunk.matchAll(/<territories\b[^>]*>([\s\S]*?)<\/territories>/g)) {
      for (const match of section[1].matchAll(/<territory\b([^>]*)>/g)) {
        const territory = parseAttrs(match[1]);
        territories.push({
          name: territory.name || '',
          type: territory.territorytype || '',
          res: territory.resourcetype || '',
          center: territory.center || ''
        });
      }
    }
    const exits = [];
    for (const section of chunk.matchAll(/<exits\b[^>]*>([\s\S]*?)<\/exits>/g)) {
      for (const match of section[1].matchAll(/<exit\b([^>]*)>/g)) {
        const exit = parseAttrs(match[1]);
        if (!exit.staticdungeonentrance) continue;
        exits.push({
          entrance: STATIC_ENTRANCES[exit.staticdungeonentrance] || exit.staticdungeonentrance,
          pos: exit.pos || '',
          targetid: exit.targetid || '',
          staticdungeonid: exit.staticdungeonid || '',
          staticdungeonfaction: exit.staticdungeonfaction || ''
        });
      }
    }
    const id = attrs.id || '';
    const file = attrs.file || '';
    if (id.startsWith('DNG-')) {
      const tier = file.match(/_T(\d+)_/);
      if (tier) dngTiers.set(id, Number(tier[1]));
    }
    clusters.push({
      id,
      name: attrs.displayname || '',
      file,
      type: attrs.type || '',
      watch: attrs.worldmapposition || '',
      markers,
      territories,
      exits
    });
  }
  return { clusters, dngTiers };
}

export function parseWorldXml(xml) {
  return parseWorldDocument(xml).clusters;
}

export function parseDngTiers(xml) {
  return parseWorldDocument(xml).dngTiers;
}

export function parseClusterPois(xml) {
  if (typeof xml !== 'string') throw new Error('clusterXml must be a string');
  const pois = [];
  for (const match of xml.matchAll(/<templateinstance\b([^>]*)>/g)) {
    const attrs = parseAttrs(match[1]);
    const ref = attrs.ref || '';
    if (!ref) continue;
    const parts = (attrs.pos || '').trim().split(/\s+/).map(Number);
    if (parts.length < 3 || parts.some(value => !Number.isFinite(value))) continue;
    const x = Math.round(parts[0]);
    const y = Math.round(parts[2]);
    if (/_ResourceLandmark_01$/.test(ref)) {
      pois.push({ kind: 'resourceHotspot', x, y });
    } else if (/_FactionOutpost$/.test(ref)) {
      pois.push({ kind: 'factionOutpost', x, y });
    } else if (/_BlackBankEntrance_01$/.test(ref)) {
      pois.push({ kind: 'smuggler', x, y, fallback: true });
    } else if (/_CastleOutpost$/.test(ref)) {
      pois.push({ kind: 'castleOutpost', x, y, fallback: true });
    } else if (/_Castle_01$/.test(ref)) {
      pois.push({ kind: 'castle', x, y, fallback: true });
    }
  }
  return pois;
}

function comparePois(a, b) {
  const rank = POI_KINDS.indexOf(a.kind) - POI_KINDS.indexOf(b.kind);
  if (rank) return rank;
  if (a.y !== b.y) return a.y - b.y;
  if (a.x !== b.x) return a.x - b.x;
  return 0;
}

function expectedKeys(kind) {
  if (kind === 'static') return ['entrance', 'kind', 'tier', 'x', 'y'];
  if (kind === 'resourceHotspot') return ['kind', 'resource', 'x', 'y'];
  if (kind === 'territory') return ['kind', 'res', 'x', 'y'];
  return ['kind', 'x', 'y'];
}

export function validateZonePois(name, pois) {
  const fail = message => {
    throw new Error(`Zone "${name}": ${message}`);
  };
  const singles = new Set();
  let staticCount = 0;
  let staticMainCount = 0;
  for (const poi of pois) {
    if (!poi || typeof poi !== 'object' || Array.isArray(poi)) fail('POI is not an object');
    if (!POI_KINDS.includes(poi.kind)) fail(`unknown POI kind: ${poi.kind}`);
    if (!Number.isInteger(poi.x) || poi.x < COORD_MIN || poi.x > COORD_MAX) fail(`invalid x: ${poi.x}`);
    if (!Number.isInteger(poi.y) || poi.y < COORD_MIN || poi.y > COORD_MAX) fail(`invalid y: ${poi.y}`);
    if (poi.kind === 'static') {
      if (!STATIC_ENTRANCE_TYPES.includes(poi.entrance)) fail(`invalid static entrance: ${poi.entrance}`);
      if (!Number.isInteger(poi.tier) || poi.tier < STATIC_TIER_MIN || poi.tier > STATIC_TIER_MAX) fail(`invalid static tier: ${poi.tier}`);
    }
    if (poi.kind === 'resourceHotspot' && !RESOURCE_TYPES.includes(poi.resource)) fail(`invalid resource: ${poi.resource}`);
    if (poi.kind === 'territory' && !TERRITORY_TYPES.includes(poi.res)) fail(`invalid territory res: ${poi.res}`);
    const keys = Object.keys(poi).sort();
    if (keys.join(',') !== expectedKeys(poi.kind).join(',')) fail(`unexpected fields for ${poi.kind}: ${keys.join(',')}`);
    if (MAX_ONE_KINDS.includes(poi.kind)) {
      if (singles.has(poi.kind)) fail(`more than one ${poi.kind}`);
      singles.add(poi.kind);
    }
    if (poi.kind === 'static') {
      staticCount++;
      if (poi.entrance === 'main') staticMainCount++;
      if (staticCount > MAX_STATICS) fail(`more than ${MAX_STATICS} static`);
      if (staticMainCount > MAX_STATIC_MAIN) fail(`more than ${MAX_STATIC_MAIN} static main`);
    }
  }
}

function getClusterXml(store, file) {
  if (!store) return undefined;
  const keys = file.endsWith('.cluster.xml') ? [file, file.slice(0, -'.cluster.xml'.length)] : [file, file + '.cluster.xml'];
  if (typeof store.get === 'function') {
    for (const key of keys) if (store.has(key)) return store.get(key);
    return undefined;
  }
  for (const key of keys) if (Object.hasOwn(store, key)) return store[key];
  return undefined;
}

export function buildWorldPois({ worldXml, clusterXmlByName, orrZones, worldZones } = {}) {
  if (typeof worldXml !== 'string') throw new Error('worldXml must be a string');
  const zones = Array.isArray(worldZones) ? worldZones : worldZones?.zones;
  if (!Array.isArray(zones)) throw new Error('worldZones must be an array or { zones: [...] }');
  const fileByName = new Map();
  for (const entry of Array.isArray(orrZones) ? orrZones : Object.values(orrZones || {})) {
    if (entry && typeof entry.name === 'string' && typeof entry.file === 'string' && entry.name && entry.file) {
      fileByName.set(entry.name, entry.file);
    }
  }
  const { clusters, dngTiers } = parseWorldDocument(worldXml);
  const clustersByName = new Map();
  for (const cluster of clusters) {
    if (cluster.type && cluster.name) clustersByName.set(cluster.name, cluster);
  }
  const built = zones.map(zone => {
    if (!zone || typeof zone.name !== 'string' || !zone.name) throw new Error('World zone is missing a name');
    const file = fileByName.get(zone.name);
    if (!file) throw new Error(`World zone "${zone.name}": no cluster file in zones metadata`);
    const clusterXml = getClusterXml(clusterXmlByName, file);
    if (typeof clusterXml !== 'string') {
      const display = file.endsWith('.cluster.xml') ? file : file + '.cluster.xml';
      throw new Error(`World zone "${zone.name}": cluster file not found: ${display}`);
    }
    const worldCluster = clustersByName.get(zone.name);
    const markers = worldCluster?.markers || [];
    const markerTypes = new Set(markers.map(([type]) => type));
    const pois = [];
    for (const poi of parseClusterPois(clusterXml)) {
      if (poi.fallback) {
        if (markerTypes.has(FALLBACK_MARKERS[poi.kind])) continue;
        const { fallback, ...clean } = poi;
        pois.push(clean);
      } else {
        pois.push({ ...poi });
      }
    }
    for (const [type, pos] of markers) {
      const coords = parsePair(pos);
      if (!coords) continue;
      const kind = MARKER_KINDS[type];
      if (kind) {
        pois.push({ kind, x: coords.x, y: coords.y });
        continue;
      }
      const resource = RESOURCE_MARKERS[type];
      if (!resource) continue;
      let target = null;
      let best = HOTSPOT_RADIUS;
      for (const poi of pois) {
        if (poi.kind !== 'resourceHotspot' || poi.resource) continue;
        const distance = Math.hypot(poi.x - coords.x, poi.y - coords.y);
        if (distance < best) {
          best = distance;
          target = poi;
        }
      }
      if (target) target.resource = resource;
      else pois.push({ kind: 'resourceHotspot', x: coords.x, y: coords.y, resource });
    }
    for (const exit of worldCluster?.exits || []) {
      const coords = parsePair(exit.pos);
      if (!coords) throw new Error(`World zone "${zone.name}": static entrance has invalid pos: ${exit.pos}`);
      if (!STATIC_ENTRANCE_TYPES.includes(exit.entrance)) throw new Error(`World zone "${zone.name}": invalid static entrance: ${exit.entrance}`);
      const targetId = exit.targetid.split('@').pop();
      if (!dngTiers.has(targetId)) throw new Error(`World zone "${zone.name}": static dungeon tier not found for ${exit.targetid || '(empty targetid)'}`);
      const tier = dngTiers.get(targetId);
      if (!Number.isInteger(tier) || tier < STATIC_TIER_MIN || tier > STATIC_TIER_MAX) throw new Error(`World zone "${zone.name}": invalid static dungeon tier ${tier} for ${targetId}`);
      pois.push({ kind: 'static', entrance: exit.entrance, tier, x: coords.x, y: coords.y });
    }
    for (const territory of worldCluster?.territories || []) {
      if (territory.type !== 'WATCHTOWER') continue;
      const coords = parsePair(territory.center);
      if (!coords) continue;
      pois.push({ kind: 'territory', res: territory.res === 'Farm' ? 'farm' : 'resource', x: coords.x, y: coords.y });
    }
    pois.sort(comparePois);
    validateZonePois(zone.name, pois);
    const { pois: _previous, ...rest } = zone;
    return { ...rest, pois };
  });
  return { zones: built };
}

function summarize(result) {
  const kinds = {};
  const zonesByKind = {};
  const colors = {};
  const statics = { total: 0, main: 0, side: 0, zones: 0, mainZones: 0, sideZones: 0, tiers: {} };
  for (const zone of result.zones) {
    const zoneKinds = new Set();
    let zoneMain = 0;
    let zoneSide = 0;
    for (const poi of zone.pois) {
      kinds[poi.kind] = (kinds[poi.kind] || 0) + 1;
      zoneKinds.add(poi.kind);
      if (poi.kind === 'static') {
        if (poi.entrance === 'main') zoneMain++;
        if (poi.entrance === 'side') zoneSide++;
        const tierKey = `T${poi.tier}`;
        statics.tiers[tierKey] = (statics.tiers[tierKey] || 0) + 1;
      }
    }
    statics.total += zoneMain + zoneSide;
    statics.main += zoneMain;
    statics.side += zoneSide;
    if (zoneMain + zoneSide) statics.zones++;
    if (zoneMain) statics.mainZones++;
    if (zoneSide) statics.sideZones++;
    for (const kind of zoneKinds) zonesByKind[kind] = (zonesByKind[kind] || 0) + 1;
    const color = zone.color || 'unknown';
    const entry = colors[color] || (colors[color] = { zones: 0, withoutPois: 0, kinds: {}, staticMain: 0, staticSide: 0, staticMainZones: 0, staticSideZones: 0 });
    entry.zones++;
    if (!zone.pois.length) entry.withoutPois++;
    for (const kind of zoneKinds) entry.kinds[kind] = (entry.kinds[kind] || 0) + 1;
    entry.staticMain += zoneMain;
    entry.staticSide += zoneSide;
    if (zoneMain) entry.staticMainZones++;
    if (zoneSide) entry.staticSideZones++;
  }
  return { kinds, zonesByKind, colors, statics };
}

export function formatSummary(result) {
  const { kinds, zonesByKind, colors, statics } = summarize(result);
  const list = (map, keys) => keys.map(kind => `${kind}=${map[kind] || 0}`).join(', ');
  const lines = [];
  lines.push(`POIs by kind: ${list(kinds, POI_KINDS)}`);
  lines.push(`Zones with kind: ${list(zonesByKind, POI_KINDS)}`);
  lines.push(`Static entrances: total=${statics.total}, main=${statics.main}, side=${statics.side}; zones=${statics.zones} (main=${statics.mainZones}, side=${statics.sideZones})`);
  const tiers = [];
  for (let tier = STATIC_TIER_MIN; tier <= STATIC_TIER_MAX; tier++) tiers.push(`T${tier}=${statics.tiers[`T${tier}`] || 0}`);
  lines.push(`Static tiers: ${tiers.join(', ')}`);
  const colorNames = ['black', 'red', 'yellow', 'blue', 'city', 'city-black', ...Object.keys(colors).filter(name => !['black', 'red', 'yellow', 'blue', 'city', 'city-black'].includes(name))];
  for (const name of colorNames) {
    const entry = colors[name];
    if (!entry) continue;
    const kindList = POI_KINDS.filter(kind => entry.kinds[kind]).map(kind => `${kind}=${entry.kinds[kind]}`).join(', ') || 'none';
    lines.push(`  ${name}: zones=${entry.zones}, withPois=${entry.zones - entry.withoutPois}, withoutPois=${entry.withoutPois}; ${kindList}; static main=${entry.staticMain} (zones=${entry.staticMainZones}), side=${entry.staticSide} (zones=${entry.staticSideZones})`);
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = {
    worldXml: '',
    clusterDir: '',
    zones: '',
    input: path.join(repoRoot, 'src', 'data', 'world-zones.json'),
    output: path.join(repoRoot, 'src', 'data', 'world-zones.json')
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const requireValue = () => {
      if (!argv[i + 1]) throw new Error(`${flag} requires a path`);
      return argv[++i];
    };
    if (flag === '--world-xml') args.worldXml = path.resolve(requireValue());
    else if (flag === '--cluster-dir') args.clusterDir = path.resolve(requireValue());
    else if (flag === '--zones') args.zones = path.resolve(requireValue());
    else if (flag === '--input') args.input = path.resolve(requireValue());
    else if (flag === '--output') args.output = path.resolve(requireValue());
    else throw new Error(`Unknown argument: ${flag}`);
  }
  if (!args.worldXml) throw new Error('--world-xml is required');
  if (!args.clusterDir) throw new Error('--cluster-dir is required');
  if (!args.zones) throw new Error('--zones is required');
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (!existsSync(args.worldXml)) throw new Error(`world.xml not found: ${args.worldXml}`);
    if (!existsSync(args.clusterDir)) throw new Error(`cluster directory not found: ${args.clusterDir}`);
    if (!existsSync(args.zones)) throw new Error(`zones metadata not found: ${args.zones}`);
    if (!existsSync(args.input)) throw new Error(`input file not found: ${args.input}`);
    const worldXml = readFileSync(args.worldXml, 'utf8');
    const orrZones = JSON.parse(readFileSync(args.zones, 'utf8'));
    const worldZones = JSON.parse(readFileSync(args.input, 'utf8'));
    const clusterXmlByName = new Map();
    for (const entry of readdirSync(args.clusterDir)) {
      if (!entry.endsWith('.cluster.xml')) continue;
      clusterXmlByName.set(entry.slice(0, -'.cluster.xml'.length), readFileSync(path.join(args.clusterDir, entry), 'utf8'));
    }
    const result = buildWorldPois({ worldXml, clusterXmlByName, orrZones, worldZones });
    writeFileSync(args.output, JSON.stringify(result, null, 2) + '\n');
    console.log(`Saved ${result.zones.length} world zones with POIs to ${args.output}`);
    console.log(formatSummary(result));
  } catch (error) {
    console.error('build-world-pois: ' + error.message);
    process.exitCode = 1;
  }
}
