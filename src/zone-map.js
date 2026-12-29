import { translate } from './i18n.js';

export const ZONE_MAP_WIDTH = 480;
export const ZONE_MAP_HEIGHT = 270;

const RESOURCES = ['ore', 'wood', 'fiber', 'hide', 'rock'];
const DUNGEONS = ['solo', 'group', 'elite'];
const CHEST_TYPES = ['green', 'blueBig', 'goldSmall', 'goldBig'];
const WORLD_POI_KINDS = ['castle', 'castleOutpost', 'smuggler', 'static', 'factionOutpost', 'resourceHotspot', 'territory'];
const STATIC_ENTRANCES = ['main', 'side'];
const TERRITORY_TYPES = ['resource', 'farm'];

export const ZONE_MAP_MODELS = {
  resources: RESOURCES.slice(),
  dungeons: DUNGEONS.slice(),
  chests: CHEST_TYPES.slice(),
  pois: WORLD_POI_KINDS.slice()
};

const RESOURCE_NAMES = { ore: 'Руда', wood: 'Древесина', fiber: 'Волокно', hide: 'Шкуры', rock: 'Камень' };
const CHEST_LABELS = { green: 'Зелёный', blueBig: 'Синий', goldSmall: 'Малый золотой', goldBig: 'Большой золотой' };
const CHEST_FULL = { green: 'Зелёный сундук', blueBig: 'Синий сундук', goldSmall: 'Малый золотой сундук', goldBig: 'Большой золотой сундук' };
const CHEST_SOURCES = [['green', 'Green Chest'], ['blueBig', 'Blue Chest'], ['goldSmall', 'Small Gold Chest'], ['goldBig', 'Big Gold Chest']];
const DUNGEON_LABELS = { solo: 'Соло-подземелье', group: 'Групповое подземелье', elite: 'Элитное подземелье' };
const CHEST_SIZES = { green: 28, blueBig: 32, goldSmall: 26, goldBig: 38 };
const CHEST_ACCENTS = { green: '#7fe0a0', blueBig: '#8ec8ff', goldSmall: '#f0c060', goldBig: '#ffd86b' };
const DUNGEON_SIZES = { solo: 36, group: 38, elite: 40 };
const DUNGEON_ACCENTS = { solo: '#b9aef2', group: '#8ec8ff', elite: '#f2b84b' };
const RESOURCE_SIZES = { normal: 44, big: 56, sub: 22, subGap: 5 };
const RESOURCE_COLORS = { ore: '#7fb2e8', wood: '#d08a4f', fiber: '#6ccf68', hide: '#e0a96a', rock: '#9aa7b5' };

const PALETTES = {
  black: { bg1: '#1a1528', bg2: '#2e2547', land: '#8b7cc0', trail: '#c9bcf2', tree: '#5b4d86', accent: '#b9a8e6' },
  red: { bg1: '#3a1018', bg2: '#6a1c28', land: '#ff8f99', trail: '#ffc2c8', tree: '#8c2a35', accent: '#ff9aa4' },
  yellow: { bg1: '#39290f', bg2: '#64481a', land: '#e2b055', trail: '#ffe1a1', tree: '#7d5c1f', accent: '#f5c766' },
  blue: { bg1: '#0d2637', bg2: '#15465f', land: '#6fb4e6', trail: '#bfe4ff', tree: '#1f5b78', accent: '#8ec8ff' }
};

const FONT = 'system-ui,-apple-system,Segoe UI,sans-serif';
const LABEL_FONT = 10;
const LABEL_LINE = 11.2;
const LABEL_PAD_X = 4;
const LABEL_PAD_Y = 2.5;
const LABEL_GAP = 4;
const GRID = { x0: 20, x1: 460, y0: 16, y1: 254 };
const SAFE = { x0: 12, x1: 468, y0: 12, y1: 258 };
const WORLD_LABEL_MAX = 132;

const ASSET_VERSION = '2';
const assetUrl = name => '/assets/' + name + '.png?v=' + ASSET_VERSION;

const DUNGEON_ASSETS = {
  solo: assetUrl('poi-dungeon-solo'),
  group: assetUrl('poi-dungeon-group'),
  elite: assetUrl('poi-dungeon-elite')
};
const CHEST_ASSETS = {
  green: assetUrl('poi-chest-green'),
  blueBig: assetUrl('poi-chest-blue'),
  goldSmall: assetUrl('poi-chest-gold-small'),
  goldBig: assetUrl('poi-chest-gold-big')
};
const WORLD_POI_ASSETS = {
  castle: assetUrl('poi-castle'),
  castleOutpost: assetUrl('poi-castle-outpost'),
  smuggler: assetUrl('poi-smuggler'),
  territory: assetUrl('poi-territory')
};
const FACTION_OUTPOST_ASSETS = {
  forest: assetUrl('poi-faction-outpost-forest'),
  highland: assetUrl('poi-faction-outpost-highland'),
  mountain: assetUrl('poi-faction-outpost'),
  steppe: assetUrl('poi-faction-outpost-steppe'),
  swamp: assetUrl('poi-faction-outpost-swamp')
};
const STATIC_ASSETS = {
  main: assetUrl('poi-static-main'),
  mainGroup: assetUrl('poi-static-main-group'),
  mainElite: assetUrl('poi-static-main-elite'),
  mainRaid: assetUrl('poi-static-main-raid'),
  side: assetUrl('poi-static-side')
};
const HOTSPOT_ASSETS = {
  ore: assetUrl('poi-hotspot-ore'),
  wood: assetUrl('poi-hotspot-wood'),
  fiber: assetUrl('poi-hotspot-fiber'),
  hide: assetUrl('poi-hotspot-hide'),
  rock: assetUrl('poi-hotspot-rock')
};

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => String(Math.round(n * 10) / 10);
const round1 = n => Math.round(n * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function hashString(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BIOMES = ['forest', 'highland', 'mountain', 'steppe', 'swamp'];

export function zoneBiome(z) {
  const biome = String(z?.biome || '').toLowerCase();
  if (Array.isArray(z?.pois)) return BIOMES.includes(biome) ? biome : 'generic';
  if (!z || typeof z !== 'object') return 'generic';
  if (biome === 'avalon') return 'avalon';
  if (Array.isArray(z.resNodes) || (z.dungeons && typeof z.dungeons === 'object') || (z.chests && typeof z.chests === 'object')) return 'avalon';
  return 'generic';
}

export function zoneColor(z) {
  const direct = String(z?.color || '').toLowerCase();
  if (direct === 'city') return 'blue';
  if (direct === 'city-black') return 'black';
  if (direct === 'black' || direct === 'red' || direct === 'yellow' || direct === 'blue') return direct;
  const raw = String(z?.type || '').toLowerCase();
  const parts = raw.split(',').map(p => p.trim());
  const hasPart = s => parts.some(p => p.includes(s));
  const tier = Number(z?.tier) || 0;
  if (parts.includes('black') || hasPart('openpvp_black') || hasPart('playercity_black')) return 'black';
  if (parts.includes('red') || hasPart('openpvp_red')) return 'red';
  if (parts.includes('yellow') || hasPart('openpvp_yellow')) return 'yellow';
  if (parts.includes('blue') || hasPart('openpvp_blue') || hasPart('safeara') || hasPart('playercity')) return 'blue';
  if (parts.includes('royal')) return tier <= 4 ? 'blue' : tier === 5 ? 'yellow' : tier === 6 ? 'red' : 'black';
  return tier <= 4 ? 'blue' : tier <= 6 ? 'yellow' : 'black';
}

export function zoneMapItems(z) {
  if (Array.isArray(z?.pois)) return worldZoneItems(z.pois, z?.tier, zoneBiome(z));
  const items = [];
  const nodes = Array.isArray(z?.resNodes) ? z.resNodes : [];
  const fallbackTier = Number(z?.resTier) || Number(z?.tier) || 6;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const main = RESOURCES.includes(node.main) ? node.main : 'rock';
    const sub = node.sub && RESOURCES.includes(node.sub) ? node.sub : null;
    items.push({ kind: 'resource', main, sub, big: node.big === true, tier: Number(node.tier) || fallbackTier });
  }
  const dungeons = z?.dungeons && typeof z.dungeons === 'object' ? z.dungeons : {};
  for (const type of DUNGEONS) {
    const count = Math.max(0, Math.floor(Number(dungeons[type]) || 0));
    if (count > 0) items.push({ kind: 'dungeon', type, count });
  }
  const chests = z?.chests && typeof z.chests === 'object' ? z.chests : {};
  for (const [type, key] of CHEST_SOURCES) {
    const count = Math.max(0, Math.floor(Number(chests[key]) || 0));
    if (count > 0) items.push({ kind: 'chest', type, count });
  }
  return items;
}

function worldZoneItems(pois, tier, biome) {
  const tierValue = Number(tier);
  const hotspotTier = Number.isFinite(tierValue) ? clamp(Math.round(tierValue), 2, 8) : 6;
  const items = [];
  for (const poi of pois) {
    if (!poi || typeof poi !== 'object') continue;
    if (!WORLD_POI_KINDS.includes(poi.kind)) continue;
    const x = Number(poi.x), y = Number(poi.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const item = { kind: poi.kind, x, y };
    if (poi.kind === 'static') {
      item.entrance = poi.entrance === 'main' ? 'main' : 'side';
      const rawTier = Number(poi.tier);
      item.tier = Number.isFinite(rawTier) ? clamp(Math.round(rawTier), 3, 8) : 5;
    }
    if (poi.kind === 'resourceHotspot') {
      item.resource = RESOURCES.includes(poi.resource) ? poi.resource : 'rock';
      item.tier = hotspotTier;
    }
    if (poi.kind === 'territory') item.res = TERRITORY_TYPES.includes(poi.res) ? poi.res : 'resource';
    if (poi.kind === 'factionOutpost') item.biome = biome;
    items.push(item);
  }
  return items;
}

function resourceAsset(kind) {
  const res = RESOURCES.includes(kind) ? kind : 'rock';
  return assetUrl('poi-res-' + res);
}

function staticAsset(item) {
  if (item.entrance !== 'main') return STATIC_ASSETS.side;
  const tier = Number(item.tier);
  if (!Number.isFinite(tier)) return STATIC_ASSETS.main;
  if (tier <= 5) return STATIC_ASSETS.main;
  if (tier === 6) return STATIC_ASSETS.mainGroup;
  if (tier === 7) return STATIC_ASSETS.mainElite;
  return STATIC_ASSETS.mainRaid;
}

function factionOutpostAsset(biome) {
  const key = String(biome || '').toLowerCase();
  return FACTION_OUTPOST_ASSETS[key] || FACTION_OUTPOST_ASSETS.mountain;
}

function itemAsset(item) {
  if (!item || typeof item !== 'object') return '';
  if (WORLD_POI_KINDS.includes(item.kind)) {
    if (item.kind === 'static') return staticAsset(item);
    if (item.kind === 'resourceHotspot') return HOTSPOT_ASSETS[item.resource] || HOTSPOT_ASSETS.rock;
    if (item.kind === 'factionOutpost') return factionOutpostAsset(item.biome);
    return WORLD_POI_ASSETS[item.kind] || '';
  }
  if (item.kind === 'resource') return resourceAsset(item.main);
  if (item.kind === 'dungeon') return DUNGEON_ASSETS[item.type] || '';
  if (item.kind === 'chest') return CHEST_ASSETS[item.type] || '';
  return '';
}

const imgTag = (href, x, y, size, cls = 'zm-ico') => `<image class="${cls}" href="${href}" x="${num(x)}" y="${num(y)}" width="${num(size)}" height="${num(size)}" preserveAspectRatio="xMidYMid meet"/>`;

function defsSvg(palette, id) {
  return `<defs><linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette.bg1}"/><stop offset="1" stop-color="${palette.bg2}"/></linearGradient><radialGradient id="${id}-vg" cx=".5" cy=".48" r=".72"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient><filter id="${id}-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="10"/></filter></defs>`;
}

function pineTree(x, y, s, fill, op) {
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${num(s)})" fill="${fill}" fill-opacity="${op}"><path d="M0 -14 L6 -4 H-6 Z"/><path d="M0 -8 L7 3 H-7 Z"/><path d="M0 -1 L8 9 H-8 Z"/><rect x="-1.2" y="9" width="2.4" height="5"/></g>`;
}

function genericTerrain(p, r, id) {
  let out = '', blobs = '';
  for (let i = 0; i < 4; i++) {
    const cx = r(60, 420), cy = r(50, 220), rx = r(45, 95), ry = r(28, 58), rot = r(-35, 35);
    blobs += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" transform="rotate(${num(rot)} ${num(cx)} ${num(cy)})" fill="${p.land}" fill-opacity="${num(r(.08, .15))}"/>`;
  }
  out += `<g filter="url(#${id}-soft)">${blobs}</g>`;
  for (let i = 0; i < 2; i++) {
    const x0 = r(-10, 40), y0 = r(40, 230), x1 = r(120, 180), y1 = r(40, 230), x2 = r(260, 320), y2 = r(40, 230), x3 = r(430, 490), y3 = r(40, 230);
    out += `<path d="M ${num(x0)} ${num(y0)} C ${num(x1)} ${num(y1)}, ${num(x2)} ${num(y2)}, ${num(x3)} ${num(y3)}" fill="none" stroke="${p.trail}" stroke-opacity=".16" stroke-width="1.6" stroke-dasharray="3 7" stroke-linecap="round"/>`;
  }
  const trees = Math.round(r(9, 15));
  for (let i = 0; i < trees; i++) {
    const x = r(22, 458), y = r(26, 246), s = r(.8, 1.3);
    out += `<g transform="translate(${num(x)} ${num(y)}) scale(${num(s)})" fill="${p.tree}" fill-opacity=".28"><path d="M0 -8 L5 2 H-5 Z"/><path d="M0 -3 L4.5 6 H-4.5 Z"/></g>`;
  }
  for (let i = 0; i < 14; i++) {
    out += `<circle cx="${num(r(20, 460))}" cy="${num(r(24, 246))}" r="${num(r(.8, 1.8))}" fill="${p.accent}" fill-opacity=".16"/>`;
  }
  return out;
}

function forestTerrain(p, r, id) {
  let out = '', blobs = '';
  for (let i = 0; i < 5; i++) {
    const cx = r(40, 440), cy = r(50, 240), rx = r(50, 100), ry = r(22, 44), rot = r(-30, 30);
    blobs += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" transform="rotate(${num(rot)} ${num(cx)} ${num(cy)})" fill="${p.land}" fill-opacity="${num(r(.07, .12))}"/>`;
  }
  out += `<g filter="url(#${id}-soft)">${blobs}</g>`;
  const ridgeY = r(140, 162);
  out += `<path d="M 0 ${num(ridgeY + 12)} C 120 ${num(ridgeY - 18)}, 250 ${num(ridgeY + 6)}, 480 ${num(ridgeY - 10)} L 480 270 L 0 270 Z" fill="${p.tree}" fill-opacity=".2"/>`;
  const far = Math.round(r(15, 21));
  for (let i = 0; i < far; i++) out += pineTree(r(10, 470), r(ridgeY + 8, ridgeY + 30), r(.5, .78), p.tree, '.22');
  const mid = Math.round(r(11, 15));
  for (let i = 0; i < mid; i++) out += pineTree(r(18, 462), r(178, 258), r(.85, 1.35), p.tree, '.3');
  const crowns = Math.round(r(5, 8));
  for (let i = 0; i < crowns; i++) {
    const x = r(30, 450), y = r(170, 252), rx = r(10, 18), ry = r(7, 12);
    out += `<ellipse cx="${num(x)}" cy="${num(y)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.land}" fill-opacity="${num(r(.1, .16))}"/>`;
  }
  for (let i = 0; i < 16; i++) {
    const x = r(16, 464), y = r(186, 262), s = r(.7, 1.2);
    out += `<path d="M ${num(x)} ${num(y)} l ${num(-3 * s)} ${num(-6 * s)} M ${num(x)} ${num(y)} l ${num(s)} ${num(-8 * s)} M ${num(x)} ${num(y)} l ${num(3.4 * s)} ${num(-5 * s)}" fill="none" stroke="${p.land}" stroke-opacity=".24" stroke-width="1.1" stroke-linecap="round"/>`;
  }
  for (let i = 0; i < 10; i++) out += `<circle cx="${num(r(20, 460))}" cy="${num(r(30, 250))}" r="${num(r(.8, 1.7))}" fill="${p.accent}" fill-opacity=".2"/>`;
  return out;
}

function highlandTerrain(p, r, id) {
  let out = '', mist = '';
  for (let i = 0; i < 4; i++) {
    const base = 96 + i * 40 + r(-8, 8);
    const lift = r(14, 30), dip = r(6, 16), m1 = r(-40, 60), m2 = r(-40, 60);
    const top = `M 0 ${num(base)} C ${num(110 + m1)} ${num(base - lift)}, ${num(250 + m2)} ${num(base + dip)}, 480 ${num(base - dip * .6)}`;
    out += `<path d="${top} L 480 270 L 0 270 Z" fill="${i % 2 ? p.land : p.tree}" fill-opacity="${num(.09 + i * .035)}"/>`;
    out += `<path d="${top}" fill="none" stroke="${p.trail}" stroke-opacity=".12" stroke-width="1.1"/>`;
  }
  const rocks = Math.round(r(6, 9));
  for (let i = 0; i < rocks; i++) {
    const x = r(28, 452), y = r(130, 250), s = r(1, 1.7);
    out += `<g transform="translate(${num(x)} ${num(y)}) scale(${num(s)})"><path d="M -9 5 L -6 -4 L 2 -7 L 8 -2 L 7 5 Z" fill="${p.tree}" fill-opacity=".34"/><path d="M -6 -4 L 2 -7 L 4 -1 L -3 1 Z" fill="${p.land}" fill-opacity=".16"/></g>`;
  }
  for (let i = 0; i < 3; i++) {
    const cx = r(70, 410), cy = r(76, 210), rx = r(60, 110), ry = r(10, 18);
    mist += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.trail}" fill-opacity=".08"/>`;
  }
  out += `<g filter="url(#${id}-soft)">${mist}</g>`;
  for (let i = 0; i < 8; i++) out += `<circle cx="${num(r(20, 460))}" cy="${num(r(40, 246))}" r="${num(r(.8, 1.6))}" fill="${p.accent}" fill-opacity=".16"/>`;
  return out;
}

function mountainTerrain(p, r, id) {
  let out = '', haze = '';
  const backPeaks = Math.round(r(4, 6));
  for (let i = 0; i < backPeaks; i++) {
    const cx = r(10, 470), top = r(96, 156), w = r(50, 90), skew = r(-16, 16);
    out += `<path d="M ${num(cx - w)} 270 L ${num(cx + skew)} ${num(top)} L ${num(cx + w)} 270 Z" fill="${p.tree}" fill-opacity=".16"/>`;
  }
  const peaks = Math.round(r(3, 5));
  for (let i = 0; i < peaks; i++) {
    const cx = 30 + (i + r(.2, .8)) * (420 / peaks);
    const top = r(58, 122), w = r(58, 104), skew = r(-18, 18), ax = cx + skew;
    const h = 270 - top;
    const lsx = ax - w * .28, lsy = top + h * .35, rsx = ax + w * .3, rsy = top + h * .3;
    out += `<path d="M ${num(cx - w)} 270 L ${num(lsx)} ${num(lsy)} L ${num(ax)} ${num(top)} L ${num(rsx)} ${num(rsy)} L ${num(cx + w)} 270 Z" fill="${p.tree}" fill-opacity=".3"/>`;
    const t = r(.62, .76);
    const lx = ax + (lsx - ax) * t, ly = top + (lsy - top) * t;
    const rx = ax + (rsx - ax) * t, ry = top + (rsy - top) * t;
    out += `<path d="M ${num(ax)} ${num(top)} L ${num(rx)} ${num(ry)} L ${num(ax + (rx - ax) * .45)} ${num(ry - h * .04)} L ${num(ax + (rx - ax) * .05)} ${num(ry + h * .03)} L ${num(ax - (ax - lx) * .45)} ${num(ly - h * .02)} L ${num(lx)} ${num(ly)} Z" fill="${p.trail}" fill-opacity=".42"/>`;
    out += `<path d="M ${num(ax)} ${num(top + h * .24)} L ${num(ax + r(-14, 14))} 255" fill="none" stroke="${p.accent}" stroke-opacity=".14" stroke-width="1.2"/>`;
    out += `<path d="M ${num(ax)} ${num(top + h * .1)} L ${num(ax - w * r(.25, .45))} 255" fill="none" stroke="${p.trail}" stroke-opacity=".1" stroke-width="1"/>`;
  }
  out += `<path d="M 0 ${num(r(238, 250))} C 160 ${num(r(228, 246))}, 320 ${num(r(240, 256))}, 480 ${num(r(230, 248))} L 480 270 L 0 270 Z" fill="${p.trail}" fill-opacity=".06"/>`;
  for (let i = 0; i < 14; i++) out += `<ellipse cx="${num(r(18, 462))}" cy="${num(r(212, 262))}" rx="${num(r(1.6, 3.4))}" ry="${num(r(1, 2))}" fill="${p.land}" fill-opacity=".18"/>`;
  for (let i = 0; i < 2; i++) {
    const cx = r(80, 400), cy = r(90, 200), rx = r(70, 120), ry = r(12, 20);
    haze += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.land}" fill-opacity=".08"/>`;
  }
  out += `<g filter="url(#${id}-soft)">${haze}</g>`;
  return out;
}

function steppeTerrain(p, r, id) {
  let out = '';
  const hy = r(138, 160);
  const horizon = `M 0 ${num(hy + 6)} C 130 ${num(hy - 10)}, 300 ${num(hy + 10)}, 480 ${num(hy - 4)}`;
  out += `<path d="${horizon} L 480 270 L 0 270 Z" fill="${p.land}" fill-opacity=".1"/>`;
  out += `<path d="${horizon}" fill="none" stroke="${p.trail}" stroke-opacity=".14" stroke-width="1.2"/>`;
  const sx = r(90, 390), sy = r(44, 84);
  out += `<g filter="url(#${id}-soft)"><circle cx="${num(sx)}" cy="${num(sy)}" r="20" fill="${p.accent}" fill-opacity=".16"/></g>`;
  out += `<circle cx="${num(sx)}" cy="${num(sy)}" r="9" fill="${p.accent}" fill-opacity=".2"/>`;
  for (let i = 0; i < 2; i++) {
    const x = r(30, 330), y = hy + r(-4, 14), rx = r(50, 100), ry = r(6, 12);
    out += `<ellipse cx="${num(x + rx)}" cy="${num(y)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.tree}" fill-opacity=".12"/>`;
  }
  for (let i = 0; i < 28; i++) {
    const x = r(14, 466), y = r(hy + 14, 260), s = r(.7, 1.3);
    out += `<path d="M ${num(x)} ${num(y)} q ${num(-2 * s)} ${num(-6 * s)} ${num(-4 * s)} ${num(-9 * s)} M ${num(x)} ${num(y)} q ${num(.4 * s)} ${num(-7 * s)} ${num(s)} ${num(-11 * s)} M ${num(x)} ${num(y)} q ${num(3 * s)} ${num(-5 * s)} ${num(5 * s)} ${num(-8 * s)}" fill="none" stroke="${p.land}" stroke-opacity=".28" stroke-width="1.1" stroke-linecap="round"/>`;
  }
  const bushes = Math.round(r(5, 7));
  for (let i = 0; i < bushes; i++) {
    const x = r(26, 454), y = r(hy + 18, 252), s = r(.8, 1.4);
    out += `<g transform="translate(${num(x)} ${num(y)}) scale(${num(s)})" fill="${p.tree}" fill-opacity=".24"><path d="M -9 0 Q -8 -8 -2 -9 Q 0 -12 4 -9 Q 10 -8 9 0 Z"/></g>`;
  }
  for (let i = 0; i < 5; i++) out += `<ellipse cx="${num(r(20, 460))}" cy="${num(r(hy + 20, 256))}" rx="${num(r(2, 4))}" ry="${num(r(1.2, 2.2))}" fill="${p.accent}" fill-opacity=".16"/>`;
  for (let i = 0; i < 3; i++) {
    const y = r(60, 200);
    out += `<path d="M ${num(r(-10, 60))} ${num(y)} C ${num(r(120, 200))} ${num(y - r(4, 14))}, ${num(r(260, 340))} ${num(y + r(4, 12))}, ${num(r(400, 490))} ${num(y - r(0, 8))}" fill="none" stroke="${p.trail}" stroke-opacity=".12" stroke-width="1.2" stroke-dasharray="18 26" stroke-linecap="round"/>`;
  }
  return out;
}

function swampTerrain(p, r, id) {
  let out = '', mist = '';
  const pools = Math.round(r(4, 6));
  for (let i = 0; i < pools; i++) {
    const cx = r(50, 430), cy = r(86, 226), rx = r(42, 88), ry = r(16, 34);
    out += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.tree}" fill-opacity=".42"/>`;
    out += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx * .82)}" ry="${num(ry * .72)}" fill="none" stroke="${p.land}" stroke-opacity=".2" stroke-width="1"/>`;
    out += `<ellipse cx="${num(cx + r(-8, 8))}" cy="${num(cy + r(-4, 4))}" rx="${num(rx * .45)}" ry="${num(ry * .4)}" fill="none" stroke="${p.trail}" stroke-opacity=".16" stroke-width=".9"/>`;
  }
  for (let i = 0; i < 12; i++) {
    const x = r(30, 440), y = r(96, 244), len = r(8, 18);
    out += `<path d="M ${num(x)} ${num(y)} h ${num(len)}" fill="none" stroke="${p.trail}" stroke-opacity=".22" stroke-width="1.1" stroke-linecap="round"/>`;
  }
  for (let i = 0; i < 7; i++) {
    const bx = r(20, 460), by = r(110, 252), n = Math.round(r(4, 6));
    for (let j = 0; j < n; j++) {
      const dx = r(-11, 11), h = r(14, 26), lean = r(-5, 5);
      out += `<path d="M ${num(bx + dx)} ${num(by)} q ${num(lean * .4)} ${num(-h * .6)} ${num(lean)} ${num(-h)}" fill="none" stroke="${p.tree}" stroke-opacity=".4" stroke-width="1.2" stroke-linecap="round"/>`;
      if (j % 2 === 0) out += `<ellipse cx="${num(bx + dx + lean)}" cy="${num(by - h - 2)}" rx="1.8" ry="3.6" fill="${p.accent}" fill-opacity=".28"/>`;
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = r(36, 444), y = r(120, 240), s = r(.8, 1.3);
    out += `<g transform="translate(${num(x)} ${num(y)}) scale(${num(s)})" fill="none" stroke="${p.tree}" stroke-opacity=".34" stroke-width="1.4" stroke-linecap="round"><path d="M 0 0 C -3 -12 3 -22 -1 -34"/><path d="M -1 -24 C -12 -30 -18 -26 -22 -16"/><path d="M -1 -28 C 10 -34 16 -30 20 -20"/><path d="M -14 -27 C -15 -18 -14 -12 -12 -8"/><path d="M 12 -31 C 13 -22 12 -16 10 -12"/></g>`;
  }
  for (let i = 0; i < 3; i++) {
    const cx = r(70, 410), cy = r(70, 214), rx = r(60, 110), ry = r(10, 18);
    mist += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.land}" fill-opacity=".08"/>`;
  }
  out += `<g filter="url(#${id}-soft)">${mist}</g>`;
  return out;
}

function avalonTerrain(p, r, id) {
  let out = '', glow = '';
  for (let i = 0; i < 3; i++) {
    const cx = r(60, 420), cy = r(60, 210), rx = r(40, 80), ry = r(20, 40);
    glow += `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="${p.accent}" fill-opacity=".12"/>`;
  }
  out += `<g filter="url(#${id}-soft)">${glow}</g>`;
  for (let i = 0; i < 3; i++) {
    const y0 = r(50, 220);
    out += `<path d="M -10 ${num(y0)} C ${num(r(90, 170))} ${num(r(30, 240))}, ${num(r(240, 340))} ${num(r(40, 230))}, 490 ${num(r(50, 220))}" fill="none" stroke="${p.trail}" stroke-opacity=".14" stroke-width="1.3" stroke-dasharray="6 7" stroke-linecap="round"/>`;
  }
  const islands = Math.round(r(2, 3));
  for (let i = 0; i < islands; i++) {
    const cx = 60 + (i + r(.2, .8)) * (360 / islands), cy = r(74, 150), s = r(.8, 1.3);
    const w = 34 * s, h = 18 * s;
    out += `<g transform="translate(${num(cx)} ${num(cy)})">`;
    out += `<ellipse cx="0" cy="${num(h * 1.7)}" rx="${num(w * .8)}" ry="${num(h * .35)}" fill="${p.accent}" fill-opacity=".08"/>`;
    out += `<path d="M ${num(-w)} 0 L ${num(w)} 0 L ${num(w * .52)} ${num(h * .8)} L ${num(w * .14)} ${num(h * 1.35)} L ${num(-w * .3)} ${num(h * 1.1)} L ${num(-w * .74)} ${num(h * .5)} Z" fill="${p.tree}" fill-opacity=".42"/>`;
    out += `<ellipse cx="0" cy="0" rx="${num(w)}" ry="${num(h * .26)}" fill="${p.land}" fill-opacity=".24"/>`;
    out += `<path d="M ${num(-w * .1)} 0 L ${num(w * .1)} 0 L ${num(w * .3)} ${num(h * .55)} Z" fill="${p.accent}" fill-opacity=".12"/>`;
    for (let j = 0; j < 2; j++) {
      const px = r(-w * .5, w * .5), py = h * r(.5, .9), len = r(8, 14);
      out += `<path d="M ${num(px)} ${num(py)} l 3 ${num(len * .45)} l -3 ${num(len * .55)} l -3 ${num(-len * .55)} Z" fill="${p.accent}" fill-opacity=".34"/>`;
    }
    out += `</g>`;
  }
  const clusters = Math.round(r(3, 4));
  for (let i = 0; i < clusters; i++) {
    const cx = r(36, 444), cy = r(190, 250), s = r(.8, 1.3);
    out += `<g transform="translate(${num(cx)} ${num(cy)}) scale(${num(s)})" fill="${p.accent}" fill-opacity=".32" stroke="${p.trail}" stroke-opacity=".18" stroke-width=".7"><path d="M 0 0 L -6 -18 L 0 -26 L 6 -18 Z"/><path d="M -8 0 L -11 -11 L -7 -15 L -4 -9 Z"/><path d="M 8 0 L 11 -12 L 7 -16 L 4 -10 Z"/></g>`;
  }
  const runes = Math.round(r(2, 3));
  for (let i = 0; i < runes; i++) {
    const cx = r(50, 430), cy = r(70, 215), rad = r(11, 16);
    out += `<g transform="translate(${num(cx)} ${num(cy)})" fill="none" stroke="${p.accent}" stroke-linecap="round"><circle r="${num(rad)}" stroke-opacity=".24" stroke-width="1.1" stroke-dasharray="3 4"/><path d="M ${num(-rad * .4)} ${num(-rad * .35)} L 0 ${num(rad * .4)} L ${num(rad * .4)} ${num(-rad * .35)} M 0 ${num(rad * .4)} L 0 ${num(-rad * .55)}" stroke-opacity=".26" stroke-width="1.1"/></g>`;
  }
  const rx = r(70, 410), ry = r(100, 170), rh = r(44, 64);
  out += `<g transform="translate(${num(rx)} ${num(ry)})"><path d="M 0 ${num(-rh)} Q 14 0 0 ${num(rh)} Q -14 0 0 ${num(-rh)} Z" fill="${p.accent}" fill-opacity=".14"/><path d="M 0 ${num(-rh * .8)} Q 4 0 0 ${num(rh * .8)} Q -4 0 0 ${num(-rh * .8)} Z" fill="${p.trail}" fill-opacity=".28"/></g>`;
  for (let i = 0; i < 14; i++) out += `<circle cx="${num(r(16, 464))}" cy="${num(r(24, 250))}" r="${num(r(.8, 1.8))}" fill="${p.accent}" fill-opacity=".22"/>`;
  return out;
}

const TERRAIN_BIOMES = {
  generic: genericTerrain,
  forest: forestTerrain,
  highland: highlandTerrain,
  mountain: mountainTerrain,
  steppe: steppeTerrain,
  swamp: swampTerrain,
  avalon: avalonTerrain
};

function terrainSvg(palette, seed, id, biome = 'generic') {
  const key = TERRAIN_BIOMES[biome] ? biome : 'generic';
  const rnd = mulberry32((seed ^ 0x51ed270b) >>> 0);
  const r = (a, b) => a + (b - a) * rnd();
  const body = TERRAIN_BIOMES[key](palette, r, id);
  return `<g class="zm-terrain zm-biome-${key}">${body}</g>`;
}

function frameSvg(palette) {
  return `<g class="zm-frame" pointer-events="none"><rect x="7" y="7" width="466" height="256" rx="12" fill="none" stroke="${palette.accent}" stroke-opacity=".34" stroke-width="1.4"/><rect x="10.5" y="10.5" width="459" height="249" rx="9" fill="none" stroke="${palette.accent}" stroke-opacity=".12" stroke-width="1"/></g>`;
}

function zoneSeed(name, z) {
  if (name) return hashString(name);
  return hashString(zoneColor(z) + '|' + String(z?.type || '') + '|' + String(z?.tier || ''));
}

function textWidth(text, size) {
  let w = 0;
  for (const ch of String(text || '')) {
    if (ch === ' ') w += .3;
    else if ('ilI1.,:;!|()[]·\'’'.includes(ch)) w += .34;
    else if ('mwMWШЩЖЮшщжю@#%'.includes(ch)) w += .82;
    else if (/[A-ZА-ЯЁÄÖÜ0-9×]/.test(ch)) w += .68;
    else w += .58;
  }
  return w * size;
}

function wrapText(text, maxWidth, fontSize) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && textWidth(next, fontSize) > maxWidth && !/^×\d+$/.test(word)) { lines.push(cur); cur = word; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function labelLines(item, lang, maxWidth) {
  const raw = [];
  if (item.kind === 'static') {
    raw.push(translate(WORLD_POI_LABELS.static, lang) + ' T' + item.tier);
    raw.push(translate(item.entrance === 'main' ? 'главный вход' : 'боковой вход', lang));
  } else if (WORLD_POI_KINDS.includes(item.kind)) raw.push(worldPoiLabel(item, lang));
  else if (item.kind === 'resource') {
    raw.push(translate(RESOURCE_NAMES[item.main], lang) + ' T' + item.tier);
    if (item.big) raw.push(translate('большая нода', lang));
    if (item.sub) raw.push('+ ' + translate(RESOURCE_NAMES[item.sub], lang));
  } else if (item.kind === 'dungeon') raw.push(translate(DUNGEON_LABELS[item.type], lang) + (item.count > 1 ? ' ×' + item.count : ''));
  else if (item.kind === 'chest') raw.push(translate(CHEST_FULL[item.type], lang) + (item.count > 1 ? ' ×' + item.count : ''));
  const lines = [];
  for (const line of raw) lines.push(...wrapText(line, maxWidth, LABEL_FONT));
  return lines.length ? lines : [''];
}

function labelBox(lines) {
  const maxText = Math.max(...lines.map(line => textWidth(line, LABEL_FONT)));
  return { lines, w: Math.ceil(maxText + LABEL_PAD_X * 2), h: round1(lines.length * LABEL_LINE + LABEL_PAD_Y * 2) };
}

function itemIconSize(item) {
  if (item.kind === 'static') return item.entrance === 'main' ? WORLD_POI_SIZES.staticMain : WORLD_POI_SIZES.staticSide;
  if (WORLD_POI_KINDS.includes(item.kind)) return WORLD_POI_SIZES[item.kind] || 28;
  if (item.kind === 'resource') return item.big ? RESOURCE_SIZES.big : RESOURCE_SIZES.normal;
  if (item.kind === 'dungeon') return DUNGEON_SIZES[item.type] || 34;
  if (item.kind === 'chest') return CHEST_SIZES[item.type] || 28;
  return 28;
}

function itemBox(item) {
  if (item.kind === 'resource') {
    const main = itemIconSize(item);
    const pad = item.big ? 4.5 : 2.5;
    const sub = item.sub ? RESOURCE_SIZES.sub : 0;
    const gap = sub ? RESOURCE_SIZES.subGap : 0;
    return { w: main + pad * 2 + gap + sub, h: main + pad * 2, main, sub, pad };
  }
  const main = itemIconSize(item);
  return { w: main, h: main, main, sub: 0, pad: 0 };
}

function worldPoiAccent(item) {
  if (item.kind === 'castle') return '#f2b84b';
  if (item.kind === 'castleOutpost') return '#c7d9f2';
  if (item.kind === 'smuggler') return '#c3a6ff';
  if (item.kind === 'static') return item.entrance === 'main' ? '#ffcf5c' : '#b9a8e6';
  if (item.kind === 'factionOutpost') return '#ffb37a';
  if (item.kind === 'resourceHotspot') return RESOURCE_COLORS[item.resource];
  if (item.kind === 'territory') return item.res === 'farm' ? '#9fe896' : '#f0c060';
  return '#b9a8e6';
}

function labelAccent(item) {
  if (WORLD_POI_KINDS.includes(item.kind)) return worldPoiAccent(item);
  if (item.kind === 'resource') return item.big ? '#f2b84b' : RESOURCE_COLORS[item.main];
  if (item.kind === 'dungeon') return DUNGEON_ACCENTS[item.type];
  if (item.kind === 'chest') return CHEST_ACCENTS[item.type];
  return '#b9a8e6';
}

function resolveLabels(entries) {
  const iconRects = entries.map(e => ({ x: e.x - e.w / 2, y: e.y - e.h / 2, w: e.w, h: e.h }));
  const labelRects = [];
  for (const e of entries) {
    const { w: bw, h: bh } = e.box;
    const base = { x: e.x - bw / 2, y: e.y + e.h / 2 + LABEL_GAP };
    let best = null, bestPen = Infinity, bestDist = Infinity;
    const tryCand = cand => {
      const rect = {
        x: clamp(cand.x, SAFE.x0, SAFE.x1 - bw),
        y: clamp(cand.y, SAFE.y0, SAFE.y1 - bh),
        w: bw, h: bh
      };
      let pen = 0;
      for (const icon of iconRects) pen += rectOverlapArea(rect, icon, 1);
      for (const other of labelRects) pen += rectOverlapArea(rect, other, 2);
      const dist = Math.abs(rect.x - base.x) + Math.abs(rect.y - base.y);
      if (pen < bestPen || (pen === bestPen && dist < bestDist)) { bestPen = pen; bestDist = dist; best = rect; }
      return pen === 0;
    };
    const quick = [
      { x: base.x, y: base.y },
      { x: base.x, y: e.y - e.h / 2 - LABEL_GAP - bh },
      { x: e.x + e.w / 2 + 4, y: e.y - bh / 2 },
      { x: e.x - e.w / 2 - 4 - bw, y: e.y - bh / 2 }
    ];
    for (const dx of [-26, 26, -52, 52]) {
      quick.push({ x: base.x + dx, y: base.y });
      quick.push({ x: base.x + dx, y: e.y - e.h / 2 - LABEL_GAP - bh });
    }
    for (const dy of [-14, 14, -28, 28]) {
      quick.push({ x: e.x + e.w / 2 + 4, y: e.y - bh / 2 + dy });
      quick.push({ x: e.x - e.w / 2 - 4 - bw, y: e.y - bh / 2 + dy });
    }
    let found = false;
    for (const cand of quick) if (tryCand(cand)) { found = true; break; }
    if (!found) {
      const extended = [];
      for (let dx = -120; dx <= 120; dx += 24) {
        if (dx === 0) continue;
        extended.push({ x: base.x + dx, y: base.y });
        extended.push({ x: base.x + dx, y: e.y - e.h / 2 - LABEL_GAP - bh });
      }
      for (let dy = -72; dy <= 72; dy += 12) {
        extended.push({ x: e.x + e.w / 2 + 4, y: e.y - bh / 2 + dy });
        extended.push({ x: e.x - e.w / 2 - 4 - bw, y: e.y - bh / 2 + dy });
      }
      for (const cand of extended) if (tryCand(cand)) { found = true; break; }
    }
    if (!found && bestPen > 0) {
      for (let dx = -160; dx <= 160; dx += 4) {
        if (tryCand({ x: base.x + dx, y: base.y })) { found = true; break; }
        if (tryCand({ x: base.x + dx, y: e.y - e.h / 2 - LABEL_GAP - bh })) { found = true; break; }
      }
    }
    if (!found && bestPen > 0) {
      for (let dy = -84; dy <= 84; dy += 4) {
        if (tryCand({ x: e.x + e.w / 2 + 4, y: e.y - bh / 2 + dy })) { found = true; break; }
        if (tryCand({ x: e.x - e.w / 2 - 4 - bw, y: e.y - bh / 2 + dy })) { found = true; break; }
      }
    }
    if (!found) {
      let near = null, nearDist = Infinity;
      for (let dy = -140; dy <= 140; dy += 4) {
        for (let dx = -200; dx <= 200; dx += 4) {
          const rect = {
            x: clamp(e.x + dx - bw / 2, SAFE.x0, SAFE.x1 - bw),
            y: clamp(e.y + dy - bh / 2, SAFE.y0, SAFE.y1 - bh),
            w: bw, h: bh
          };
          let pen = 0;
          for (const icon of iconRects) pen += rectOverlapArea(rect, icon, 1);
          if (pen > 0) continue;
          for (const other of labelRects) pen += rectOverlapArea(rect, other, 2);
          if (pen > 0) continue;
          const dist = Math.abs(rect.x - base.x) + Math.abs(rect.y - base.y);
          if (dist < nearDist) { nearDist = dist; near = rect; }
        }
      }
      if (near) { best = near; bestPen = 0; }
    }
    labelRects.push(best);
    e.lx = round1(best.x);
    e.ly = round1(best.y);
  }
  return entries;
}

function layoutGrid(items, seed, lang) {
  const count = items.length;
  if (!count) return [];
  const cols = count <= 9 ? 3 : 4;
  const rows = count <= 6 ? 2 : 3;
  const cw = (GRID.x1 - GRID.x0) / cols;
  const ch = (GRID.y1 - GRID.y0) / rows;
  const maxLabelW = Math.max(60, cw - 16);
  const rnd = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r]);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = cells[i]; cells[i] = cells[j]; cells[j] = t;
  }
  const out = [];
  for (let i = 0; i < count; i++) {
    const item = items[i];
    const cell = cells[i % cells.length];
    const box = itemBox(item);
    const label = labelBox(labelLines(item, lang, maxLabelW));
    const jx = (rnd() - .5) * Math.min(6, cw * .05);
    const jy = (rnd() - .5) * Math.min(3, ch * .035);
    const x = clamp(GRID.x0 + (cell[0] + .5) * cw + jx, SAFE.x0 + box.w / 2, SAFE.x1 - box.w / 2);
    const y = clamp(GRID.y0 + (cell[1] + .5) * ch + jy - (LABEL_GAP + label.h) / 2, SAFE.y0 + box.h / 2, SAFE.y1 - box.h / 2);
    out.push({
      x: round1(x),
      y: round1(y),
      w: box.w,
      h: box.h,
      box: label
    });
  }
  return resolveLabels(out);
}

const WORLD_POI_LABELS = {
  castle: 'Замок',
  castleOutpost: 'Застава',
  smuggler: 'Логово контрабандистов',
  static: 'Статик',
  factionOutpost: 'Фракционный аванпост',
  resourceHotspot: 'Ресурсный хотспот',
  territory: 'Клайм'
};
const WORLD_TERRITORY_RES = { resource: 'ресурсы', farm: 'ферма' };
const WORLD_POI_SIZES = { castle: 44, castleOutpost: 36, smuggler: 42, static: 30, staticMain: 52, staticSide: 30, factionOutpost: 42, resourceHotspot: 42, territory: 44 };
const WORLD_BOUNDS = { x0: 36, x1: 444, y0: 36, y1: 234 };
const WORLD_MAX_SCALE = 0.55;
const WORLD_MIN_DIST = 58;
const WORLD_OFFSETS = [[32, -20], [-32, -20], [32, 20], [-32, 20], [0, -40], [0, 40], [40, 0], [-40, 0], [64, -28], [-64, -28], [64, 28], [-64, 28], [0, -76], [0, 76], [76, 0], [-76, 0]];

function worldPoiLabel(item, lang) {
  if (item.kind === 'static') return translate(WORLD_POI_LABELS.static, lang) + ' T' + item.tier + ' · ' + translate(item.entrance === 'main' ? 'главный вход' : 'боковой вход', lang);
  if (item.kind === 'resourceHotspot') return translate('Хотспот', lang) + ': ' + translate(RESOURCE_NAMES[item.resource], lang);
  if (item.kind === 'territory') return translate(WORLD_POI_LABELS.territory, lang);
  return translate(WORLD_POI_LABELS[item.kind], lang);
}

function rectOverlapArea(a, b, pad) {
  const x0 = Math.max(a.x, b.x - pad), x1 = Math.min(a.x + a.w, b.x + b.w + pad);
  const y0 = Math.max(a.y, b.y - pad), y1 = Math.min(a.y + a.h, b.y + b.h + pad);
  return x1 > x0 && y1 > y0 ? (x1 - x0) * (y1 - y0) : 0;
}

function layoutWorld(items, lang) {
  if (!items.length) return [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const item of items) {
    if (item.x < minX) minX = item.x;
    if (item.x > maxX) maxX = item.x;
    if (item.y < minY) minY = item.y;
    if (item.y > maxY) maxY = item.y;
  }
  const spanX = maxX - minX, spanY = maxY - minY;
  const areaW = WORLD_BOUNDS.x1 - WORLD_BOUNDS.x0;
  const areaH = WORLD_BOUNDS.y1 - WORLD_BOUNDS.y0;
  let scale = WORLD_MAX_SCALE;
  if (spanX > 0) scale = Math.min(scale, areaW / spanX);
  if (spanY > 0) scale = Math.min(scale, areaH / spanY);
  const cx = (WORLD_BOUNDS.x0 + WORLD_BOUNDS.x1) / 2;
  const cy = (WORLD_BOUNDS.y0 + WORLD_BOUNDS.y1) / 2;
  const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
  const clampPos = (x, y) => ({
    x: round1(clamp(x, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1)),
    y: round1(clamp(y, WORLD_BOUNDS.y0, WORLD_BOUNDS.y1))
  });
  const placed = [];
  for (const item of items) {
    const base = clampPos(cx + (item.x - midX) * scale, cy + (item.y - midY) * scale);
    let pos = base;
    if (placed.some(p => Math.hypot(p.x - pos.x, p.y - pos.y) < WORLD_MIN_DIST)) {
      for (const off of WORLD_OFFSETS) {
        const next = clampPos(base.x + off[0], base.y + off[1]);
        if (!placed.some(p => Math.hypot(p.x - next.x, p.y - next.y) < WORLD_MIN_DIST)) { pos = next; break; }
      }
    }
    placed.push(pos);
  }
  const entries = items.map((item, i) => {
    const box = itemBox(item);
    return {
      x: placed[i].x,
      y: placed[i].y,
      w: box.w,
      h: box.h,
      box: labelBox(labelLines(item, lang, WORLD_LABEL_MAX))
    };
  });
  return resolveLabels(entries);
}

function worldPoiTitle(item, lang) {
  if (item.kind === 'static') return translate(WORLD_POI_LABELS.static, lang) + ' T' + item.tier + ' · ' + translate(item.entrance === 'main' ? 'главный вход' : 'боковой вход', lang);
  if (item.kind === 'resourceHotspot') return translate(WORLD_POI_LABELS.resourceHotspot, lang) + ': ' + translate(RESOURCE_NAMES[item.resource], lang);
  if (item.kind === 'territory') return translate(WORLD_POI_LABELS.territory, lang) + ' · ' + translate(WORLD_TERRITORY_RES[item.res] || WORLD_TERRITORY_RES.resource, lang);
  return translate(WORLD_POI_LABELS[item.kind], lang);
}

function resourceTitle(item, lang) {
  const parts = [translate(RESOURCE_NAMES[item.main], lang) + ' T' + item.tier, translate(item.big ? 'большая нода' : 'малая нода', lang)];
  if (item.sub) parts.push(translate('доп. ресурс', lang) + ': ' + translate(RESOURCE_NAMES[item.sub], lang));
  return parts.join(' · ');
}

function dungeonTitle(item, lang) {
  return translate(DUNGEON_LABELS[item.type], lang) + (item.count > 1 ? ' ×' + item.count : '');
}

function chestTitle(item, lang) {
  return translate('Сундук', lang) + ': ' + translate(CHEST_LABELS[item.type], lang) + (item.count > 1 ? ' ×' + item.count : '');
}

function plate(cx, cy, size, rx, accent, strokeWidth, fillOpacity = .5) {
  return `<rect x="${num(cx - size / 2 - 1.2)}" y="${num(cy - size / 2 - 1.2)}" width="${num(size + 2.4)}" height="${num(size + 2.4)}" rx="${num(rx)}" fill="#0f0e18" fill-opacity="${fillOpacity}" stroke="${accent}" stroke-width="${strokeWidth}"/>`;
}

function markerSvg(item, entry, lang) {
  const box = itemBox(item);
  const w = box.w, h = box.h;
  let body = '', title = '';
  const cls = 'zm-item zm-item-' + item.kind;
  if (WORLD_POI_KINDS.includes(item.kind)) {
    title = worldPoiTitle(item, lang);
    const size = box.main;
    const accent = worldPoiAccent(item);
    const mainStatic = item.kind === 'static' && item.entrance === 'main';
    if (item.kind === 'castle' || item.kind === 'smuggler' || mainStatic || item.kind === 'resourceHotspot') {
      body += `<circle cx="0" cy="0" r="${num(size / 2 + 3.5)}" fill="${item.kind === 'castle' ? '#f2b84b' : item.kind === 'smuggler' ? '#a06be0' : mainStatic ? '#ffcf5c' : accent}" fill-opacity="${item.kind === 'resourceHotspot' ? '.2' : '.15'}"/>`;
    }
    if (mainStatic) body += `<circle cx="0" cy="0" r="${num(size / 2 + 2.2)}" fill="none" stroke="#ffe6a1" stroke-opacity=".45" stroke-width="3.4"/>`;
    body += plate(0, 0, size, size * .22, accent, mainStatic ? 2.2 : 1.4, .42);
    body += imgTag(itemAsset(item), -size / 2, -size / 2, size);
  } else if (item.kind === 'resource') {
    title = resourceTitle(item, lang);
    const { main, sub, pad } = box;
    const gap = sub ? RESOURCE_SIZES.subGap : 0;
    const mainCx = -w / 2 + pad + main / 2;
    const subCx = w / 2 - pad - sub / 2;
    if (item.big) {
      body += `<rect x="${num(mainCx - main / 2 - 4)}" y="${num(-main / 2 - 4)}" width="${num(main + 8)}" height="${num(main + 8)}" rx="13" fill="#f2b84b" fill-opacity=".14" stroke="#f2b84b" stroke-width="2.1"/>`;
    }
    body += `<rect x="${num(mainCx - main / 2 - 1.2)}" y="${num(-main / 2 - 1.2)}" width="${num(main + 2.4)}" height="${num(main + 2.4)}" rx="${num(main * .2)}" fill="#0f0e18" fill-opacity=".48" stroke="${RESOURCE_COLORS[item.main]}" stroke-width="${item.big ? 1.5 : 1.3}"/>`;
    body += imgTag(itemAsset(item), mainCx - main / 2, -main / 2, main, 'zm-ico zm-ico-main');
    if (sub) {
      body += `<circle cx="${num(subCx)}" cy="0" r="${num(sub / 2 + 2)}" fill="#0f0e18" stroke="${RESOURCE_COLORS[item.sub]}" stroke-width="1.2"/>`;
      body += imgTag(resourceAsset(item.sub), subCx - sub / 2, -sub / 2, sub, 'zm-ico zm-ico-sub');
    }
  } else if (item.kind === 'dungeon') {
    title = dungeonTitle(item, lang);
    const size = box.main;
    const accent = DUNGEON_ACCENTS[item.type];
    body += plate(0, 0, size, size * .22, accent, item.type === 'elite' ? 1.9 : 1.4, .42);
    body += imgTag(itemAsset(item), -size / 2, -size / 2, size);
  } else if (item.kind === 'chest') {
    title = chestTitle(item, lang);
    const size = box.main;
    const accent = CHEST_ACCENTS[item.type];
    if (item.type === 'goldBig' || item.type === 'blueBig') {
      body += `<circle cx="0" cy="0" r="${num(size / 2 + 3.2)}" fill="${item.type === 'goldBig' ? '#f2b84b' : '#62a8ff'}" fill-opacity=".16"/>`;
    }
    body += plate(0, 0, size, size * .22, accent, item.type === 'goldBig' ? 2.1 : 1.4, .42);
    body += imgTag(itemAsset(item), -size / 2, -size / 2, size);
  }
  const shadow = `<ellipse cx="0" cy="${num(h / 2 - 1)}" rx="${num(w * .36)}" ry="3.4" fill="#000" fill-opacity=".32"/>`;
  return `<g class="${cls}" transform="translate(${num(entry.x)} ${num(entry.y)})"><title>${esc(title)}</title>${shadow}${body}</g>`;
}

function labelSvg(item, entry) {
  const { lines, w, h } = entry.box;
  const x = entry.lx, y = entry.ly;
  const cx = x + w / 2;
  const first = y + LABEL_PAD_Y + LABEL_FONT * 0.86;
  const tspans = lines.map((line, i) => `<tspan x="${num(cx)}" y="${num(first + i * LABEL_LINE)}">${esc(line)}</tspan>`).join('');
  return `<g class="zm-label zm-label-${item.kind}"><rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="4.4" fill="#0b0914" fill-opacity=".88" stroke="${labelAccent(item)}" stroke-opacity=".6" stroke-width=".8"/><text text-anchor="middle" font-family="${FONT}" font-size="${LABEL_FONT}" font-weight="600" fill="#f7f4ff">${tspans}</text></g>`;
}

export function zoneMapIconSvg(item, opts = {}) {
  const href = itemAsset(item);
  if (!href) return '';
  const staticCls = item?.kind === 'static' ? (item.entrance === 'main' ? ' zm-chip-main' : ' zm-chip-side') : '';
  const cls = 'zm-chip' + staticCls + (opts.className ? ' ' + esc(opts.className) : '');
  return '<svg class="' + cls + '" viewBox="0 0 32 32" aria-hidden="true">' + imgTag(href, 0, 0, 32, 'zm-ico') + '</svg>';
}

export function zoneMapSvg(z, opts = {}) {
  const color = zoneColor(z);
  const palette = PALETTES[color] || PALETTES.black;
  const name = String(opts.name ?? z?.name ?? '').trim();
  const lang = opts.language || 'en';
  const items = zoneMapItems(z);
  const world = Array.isArray(z?.pois);
  const biome = zoneBiome(z);
  const seed = zoneSeed(name, z);
  const id = 'zm' + seed.toString(36);
  const entries = world ? layoutWorld(items, lang) : layoutGrid(items, seed, lang);
  const markers = items.map((item, i) => markerSvg(item, entries[i], lang)).join('');
  const labels = items.length
    ? '<g class="zm-labels" pointer-events="none">' + items.map((item, i) => labelSvg(item, entries[i])).join('') + '</g>'
    : '';
  const empty = world && !items.length
    ? '<text class="zm-empty" x="240" y="139" text-anchor="middle" font-size="14" font-weight="600" font-family="' + FONT + '" fill="' + palette.accent + '" fill-opacity=".72">' + esc(translate('Нет данных о POI', lang)) + '</text>'
    : '';
  const label = name ? name + ' · ' + translate('Схема локации', lang) : translate('Схема локации', lang);
  return '<svg class="zone-map" viewBox="0 0 480 270" role="img" aria-label="' + esc(label) + '" preserveAspectRatio="xMidYMid slice">' +
    '<title>' + esc(label) + '</title>' +
    defsSvg(palette, id) +
    '<rect width="480" height="270" fill="url(#' + id + '-bg)"/>' +
    terrainSvg(palette, seed, id, biome) +
    '<rect width="480" height="270" fill="url(#' + id + '-vg)"/>' +
    '<g class="zm-items">' + markers + empty + '</g>' +
    labels +
    frameSvg(palette) +
    '</svg>';
}
