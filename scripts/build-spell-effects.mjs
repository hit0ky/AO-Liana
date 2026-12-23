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
const BAD_CATEGORY = /damage|debuff|crowdcontrol|forcedmovement|cheat|randomdungeonmap|portalbuff|zergdebuff|healingsickness|^crime|hellbuff|hostiledismount/i;
const GOOD_CATEGORY = new Set(['buff', 'movementbuff', 'foodbuff', 'buff_damageshield', 'territorybuff', 'fishingbait_buffs', 'factionfortressweaponcachebuff', 'crimeprotectionbuff', 'invisibility', 'cape_cooldown', 'mountbuff', 'heal']);
const BUFF_NAME = /^[A-Za-z0-9_]{2,80}$/;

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

function effectInfo(attrs, segment) {
  const registered = directChildren(segment).filter(child => child.depth === 0 && Registered.has(child.tag));
  const timed = registered.filter(child => Timed.has(child.tag)).length;
  return { attrs, reg: registered.length, timed };
}

function isVisibleBuff(attrs, timed) {
  const category = attrs.category || '';
  const uitype = attrs.uitype || '';
  const assessment = attrs.assessment || '';
  if (timed <= 0 || attrs.hidespelleffecticon === 'true' || !attrs.uisprite) return false;
  if (/damage|crowdcontrol|forcedmovement/i.test(uitype)) return false;
  if (uitype === 'debuff' || assessment === 'negative') return false;
  if (BAD_CATEGORY.test(category)) return false;
  return assessment === 'positive' || GOOD_CATEGORY.has(category) || uitype === 'buff' || uitype === 'movement' || category === 'heal';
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
let next = 0;
for (let i = 0; i < elements.length; i++) {
  const element = elements[i];
  const end = i + 1 < elements.length ? elements[i + 1].start : xml.length;
  const segment = element.self ? '' : xml.slice(element.start, end);
  const name = element.attrs.uniquename || '';
  const info = effectInfo(element.attrs, segment);
  const id = next++;
  digits.push(hexByte(info.reg));
  if (name && BUFF_NAME.test(name) && !/^TEST_/.test(name) && isVisibleBuff(element.attrs, info.timed)) buffs[String(id)] = name;
  if (element.kind === 'passivespell' || element.self) continue;
  for (const child of directChildren(segment)) {
    if (child.depth !== 0 || child.tag !== 'channelingspell') continue;
    const body = child.self ? '' : channelingBody(segment, child.index);
    const bodyInfo = effectInfo(element.attrs, body);
    const cid = next++;
    digits.push(hexByte(bodyInfo.reg));
    const cname = name ? name + '_CHANNELING' : '';
    if (cname && BUFF_NAME.test(cname) && isVisibleBuff(element.attrs, bodyInfo.timed)) buffs[String(cid)] = cname;
  }
}

const data = { version: 1, reg: digits.join(''), buffs };
writeFileSync(outPath, JSON.stringify(data));
console.log('Saved', outPath + ':', next, 'spell ids,', Object.keys(buffs).length, 'visible buffs,', data.reg.length, 'reg chars');
