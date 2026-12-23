import { readFileSync, writeFileSync } from 'node:fs';

// Usage: node build-spell-effects.mjs <spells.xml> [src/data/spell-effects.json]
// Reproduces the client's spell template numbering and keeps metadata for
// reading ActiveSpellEffectsUpdate (event 11) and rendering visible buffs.

const Registered = new Set(["IfCharge","activaterandomdungeon","adddestinyboardfishingfame","adddestinyboardgatheringfame","adddestinyboardpvefame","additionaldamage","addvanityconsumablecharges","applyeffectoneventactive","applyeffectoneventpassive","applyrandomspell","applyspell","attributechangeovertime","aura","awardcraftingfocus","awardlearningpoints","awardpremiumdays","awardsilver","awardstanding","buff","buffovertime","cancelmultispell","cannotaggro","cannotattack","cannotattackplayers","cannotenterhideout","cannotlootplayers","cannotreceivehealing","cannotuseexit","cannotuseobject","castspellafterdistancemoved","castspellaftermoving","cceffectimmunity","chainspell","changeaggro","changeequipment","changeflagging","claimloresnippet","clamphitpoints","clearvariableseffectinfo","coupdegrace","damageshield","dash","destroybuilding","directattributechange","dismount","drag","dropcarriableobject","dummy","dummypassive","endtransformation","enterobjecttimeoverride","escapedungeon","findtrack","forcedmovement","gainenergyondamage","generateloot","healonhit","healonhitpassive","hideharvestable","interruptcast","invincibility","invisibility","killmob","knockback","leaveisland","link","maketargettopthreat","marker","matchhighestthreatlevel","mobdamagemodifier","mobfamebycategoryovertime","mobhealthmodifier","movefreely","multispell","nop","nothittable","nothittablebyothers","notinterruptible","notselectable","playertracking","portalrestriction","pull","pulsingspell","pulsingspellpassive","reducethreatlevelbypercentage","reflectdamage","reflectdamageactive","removeactiveeffects","removeactivespell","removeeffectoneventactive","removefromthreatlist","removespelleffectareasaffectingtarget","removespelleffectareasinarea","removespelleffectareasoftarget","removestoredtargets","repairequipment","resetcooldowns","resourcegatheringbuff","resourcegatheringbuffovertime","resurrect","revivefrombleedout","root","setcarriable","setcooldowns","setcrowdcontroldiminishingreturns","settargetforcasterownedmobs","silence","silverspawn","smartclusterqueuejoin","spawnmob","spelleffectarea","spellimmunity","storage","storetargets","stun","targetableonlyfrommarker","targetsinarea","teleport","teleporttohome","terminatetogglespells","townportal","transformation","transparency","triggerpvpchallenge","turn","unlockavatar","unlockvanityunlock","useamplifiedzergdebuff","useobject","weightbonus","weightbonusovertime"]);
const Timed = new Set(["activaterandomdungeon","applyeffectoneventactive","attributechangeovertime","aura","buffovertime","cannotaggro","cannotattack","cannotattackplayers","cannotenterhideout","cannotlootplayers","cannotreceivehealing","cannotuseexit","cannotuseobject","castspellafterdistancemoved","castspellaftermoving","cceffectimmunity","clamphitpoints","damageshield","dash","drag","dummy","enterobjecttimeoverride","forcedmovement","gainenergyondamage","healonhit","invincibility","invisibility","knockback","link","marker","mobdamagemodifier","mobfamebycategoryovertime","mobhealthmodifier","movefreely","nothittable","nothittablebyothers","notinterruptible","notselectable","playertracking","portalrestriction","pull","pulsingspell","reflectdamageactive","removeeffectoneventactive","resourcegatheringbuffovertime","root","silence","spellimmunity","storage","stun","targetableonlyfrommarker","targetsinarea","teleport","teleporttohome","transformation","transparency","turn","useamplifiedzergdebuff","weightbonusovertime"]);

const hexByte = value => {
  if (!Number.isInteger(value) || value < 0 || value > 255) throw new Error('Registered child count out of range: ' + value);
  return value.toString(16).padStart(2, '0');
};
const BAD_CATEGORY = /damage|debuff|crowdcontrol|forcedmovement|cheat|randomdungeonmap|portalbuff|zergdebuff|healingsickness|^crime|hellbuff|hostiledismount|mountbuff/i;
const GOOD_CATEGORY = new Set(['buff', 'movementbuff', 'foodbuff', 'buff_damageshield', 'territorybuff', 'fishingbait_buffs', 'factionfortressweaponcachebuff', 'crimeprotectionbuff', 'invisibility', 'cape_cooldown', 'heal']);
const DEBUFF_CATEGORY = new Set(['debuff', 'crowdcontrol', 'healingsickness', 'crimedebuff', 'homesicknessdebuff', 'hostiledismountdebuff']);
const BUFF_NAME = /^[A-Za-z0-9_]{2,80}$/;
// Live 1.32.050 packets spend 3 effect slots on this spell even though the XML lists one dummy child.
const LIVE_REGS = { HEALINGBEAM_EFFECT_STACKS: 3 };
const MAX_INT32 = 2147483647;

function parseAttrs(text) {
  const attrs = {};
  const re = /([A-Za-z0-9_]+)="([^"]*)"/g;
  let match;
  while ((match = re.exec(text))) attrs[match[1]] = match[2];
  return attrs;
}

function directChildren(segment) {
  const out = [];
  let depth = 0;
  const re = /<(\/?)([A-Za-z0-9_]+)([^>]*?)(\/?)>/g;
  let match;
  while ((match = re.exec(segment))) {
    const closing = match[1] === '/';
    const self = match[4] === '/';
    if (!closing) out.push({ depth, tag: match[2], self, attrs: parseAttrs(match[3]), index: match.index });
    if (!self) { if (!closing) depth++; else depth--; }
    if (depth < 0) break;
  }
  return out;
}

function channelingBody(segment, index) {
  const sub = segment.slice(index);
  const open = /^<channelingspell\b([^>]*?)(\/?)>/.exec(sub);
  if (!open || open[2] === '/') return '';
  let depth = 0;
  let end = sub.length;
  const re = /<(\/?)([A-Za-z0-9_]+)([^>]*?)(\/?)>/g;
  re.lastIndex = open[0].length;
  let match;
  while ((match = re.exec(sub))) {
    const closing = match[1] === '/';
    const self = match[4] === '/';
    if (!self) { if (!closing) depth++; else depth--; }
    if (depth === 0) { end = re.lastIndex; break; }
  }
  return sub.slice(open[0].length, end).replace(/<\/channelingspell>\s*$/, '');
}

function timedDurationMs(attrs) {
  const seconds = Number(attrs.time);
  if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
  const count = Number(attrs.count);
  const interval = Number(attrs.interval);
  if (Number.isFinite(count) && count > 0 && Number.isFinite(interval) && interval > 0) return Math.round(count * interval * 1000);
  return 0;
}

function effectInfo(attrs, segment) {
  const registered = directChildren(segment).filter(child => child.depth === 0 && Registered.has(child.tag));
  let timed = 0;
  let longMs = 0;
  for (const child of registered) {
    if (!Timed.has(child.tag)) continue;
    const ms = timedDurationMs(child.attrs);
    if (ms > 0) {
      timed++;
      longMs = Math.max(longMs, ms);
    }
  }
  return { attrs, reg: registered.length, timed, longMs };
}

function buffKind(attrs, timed) {
  const category = attrs.category || '';
  const uitype = attrs.uitype || '';
  const assessment = attrs.assessment || '';
  if (timed <= 0 || attrs.hidespelleffecticon === 'true' || !attrs.uisprite) return '';
  if (/mountbuff|zergdebuff|portalbuff|randomdungeonmap|hellbuff|factionfortressweaponcachebuff|cheat/i.test(category)) return '';
  if (assessment === 'negative') {
    if (/damage|forcedmovement/i.test(category)) return '';
    if (DEBUFF_CATEGORY.has(category) || uitype === 'debuff' || uitype === 'crowdcontrol' || uitype === 'buff' || uitype === 'movement') return 'debuff';
    return '';
  }
  if (assessment === 'positive') {
    if (/damage|crowdcontrol|forcedmovement/i.test(uitype)) return '';
    if (BAD_CATEGORY.test(category)) return '';
    return 'buff';
  }
  if (BAD_CATEGORY.test(category)) return DEBUFF_CATEGORY.has(category) ? 'debuff' : '';
  if (uitype === 'debuff') return 'debuff';
  if (GOOD_CATEGORY.has(category) || uitype === 'buff' || uitype === 'movement' || category === 'heal') return 'buff';
  return '';
}

const xmlPath = process.argv[2];
const outPath = process.argv[3] || 'src/data/spell-effects.json';
if (!xmlPath) {
  console.error('Usage: node build-spell-effects.mjs <spells.xml> [src/data/spell-effects.json]');
  process.exit(1);
}
const xml = readFileSync(xmlPath, 'utf8');
const rootRe = /<(activespell|passivespell|togglespell)\b([^>]*)>/g;
const elements = [];
let rootMatch;
while ((rootMatch = rootRe.exec(xml))) {
  elements.push({
    kind: rootMatch[1],
    attrs: parseAttrs(rootMatch[2]),
    start: rootRe.lastIndex,
    self: /\/>\s*$/.test(rootMatch[0])
  });
}

const digits = [];
const buffs = {};
const debuffs = {};
const long = {};
const addVisible = (id, displayName, attrs, timed) => {
  if (!displayName || !BUFF_NAME.test(displayName) || /^TEST_/.test(displayName)) return;
  const kind = buffKind(attrs, timed);
  if (kind === 'buff') buffs[String(id)] = displayName;
  else if (kind === 'debuff') debuffs[String(id)] = displayName;
};
let next = 0;
for (let i = 0; i < elements.length; i++) {
  const element = elements[i];
  const end = i + 1 < elements.length ? elements[i + 1].start : xml.length;
  const segment = element.self ? '' : xml.slice(element.start, end);
  const name = element.attrs.uniquename || '';
  const info = effectInfo(element.attrs, segment);
  const id = next++;
  const reg = LIVE_REGS[name] ?? info.reg;
  digits.push(hexByte(reg));
  if (info.longMs > MAX_INT32) long[String(id)] = info.longMs;
  addVisible(id, name, element.attrs, info.timed);
  if (element.kind === 'passivespell' || element.self) continue;
  for (const child of directChildren(segment)) {
    if (child.depth !== 0 || child.tag !== 'channelingspell') continue;
    const body = child.self ? '' : channelingBody(segment, child.index);
    const bodyInfo = effectInfo(element.attrs, body);
    const cid = next++;
    const cname = name ? name + '_CHANNELING' : '';
    const bodyReg = LIVE_REGS[cname] ?? bodyInfo.reg;
    digits.push(hexByte(bodyReg));
    if (bodyInfo.longMs > MAX_INT32) long[String(cid)] = bodyInfo.longMs;
    addVisible(cid, cname, element.attrs, bodyInfo.timed);
  }
}

const data = { version: 1, reg: digits.join(''), buffs, debuffs, long };
writeFileSync(outPath, JSON.stringify(data));
console.log('Saved', outPath + ':', next, 'spell ids,', Object.keys(buffs).length, 'visible buffs,', Object.keys(debuffs).length, 'visible debuffs,', Object.keys(long).length, 'long timers,', data.reg.length, 'reg chars');
