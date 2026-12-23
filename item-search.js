import { isRefinedResource } from './production.js';

export function marketId(id) {
  return String(id || '').replace(/_LEVEL([1-4])$/, '_LEVEL$1@$1');
}
export function normalized(text) {
  return String(text || '').toLocaleLowerCase().replace(/ё/g,'е').normalize('NFKC').trim();
}
export function itemNames(id, localized, english={}) {
  const key=marketId(id);
  const pair=localized[key] || localized[id] || localized[String(id).split('@')[0]];
  if(pair)return pair;
  const fallback=english[id] || english[key] || String(id).replace(/^T\d+_/,'').replace(/@\d+$/,'').replace(/_/g,' ');
  return [fallback,fallback];
}
export function tierLabel(id) {
  const m=String(id).match(/^T(\d+)/), e=String(marketId(id)).match(/@(\d+)$/);
  return m ? 'T'+m[1]+(e?'.'+e[1]:'') : '';
}
export function tierChoices(id, recipes) {
  const suffix=String(id).match(/^T\d+_(.+)$/)?.[1];
  if(!suffix)return [];
  return recipes.filter(r=>isSelectableCraft(r)&&r.uniquename?.match(/^T\d+_(.+)$/)?.[1]===suffix)
    .map(r=>({id:r.uniquename,tier:Number(r.uniquename.match(/^T(\d+)_/)[1])}))
    .sort((a,b)=>a.tier-b.tier);
}
export function isSelectableCraft(recipe) {
  const id=recipe?.uniquename || '';
  if(!/^T[1-8]_/.test(id)||!recipe?.variants?.[0]?.resources?.length)return false;
  if(['artefacts','artifacts','mounts','mount','token','cityresources','materials'].includes(String(recipe.shopcategory).toLowerCase()))return false;
  if(/(?:^|_)(?:ARTEFACT|ARTIFACT|MOUNT)(?:_|$)/i.test(id))return false;
  if(recipe.shopcategory==='resources'&&!isRefinedResource(recipe))return false;
  return true;
}
export function enchantableRefinement(recipe) {
  return isRefinedResource(recipe) && /^T[4-8]_(PLANKS|METALBAR|LEATHER|CLOTH)$/.test(recipe.uniquename);
}
const enchantableMaterialPattern = /^T\d+_(WOOD|PLANKS|ROCK|METALBAR|HIDE|LEATHER|ORE|FIBER|CLOTH)$/;
export function isEnchantableMaterial(id) {
  return enchantableMaterialPattern.test(String(id || ''));
}
export function enchantedMaterialId(id, enchant) {
  const level = Math.floor(Number(enchant) || 0);
  if (level < 1 || level > 4 || !isEnchantableMaterial(id)) return marketId(id);
  return marketId(id + '_LEVEL' + level + '@' + level);
}
export function craftOutputId(id, enchant, recipe) {
  if(!enchant)return marketId(id);
  return enchantableRefinement(recipe)?marketId(id+'_LEVEL'+enchant):marketId(id)+'@'+enchant;
}
export function focusCostFor(recipe, enchant, focusCosts, variant) {
  if(!recipe)return 0;
  const level=Math.floor(Number(enchant)||0);
  const enchanted=level>0?recipe.enchantments?.[level]:null;
  if(Number(enchanted?.focusCost)>0)return Number(enchanted.focusCost);
  const output=craftOutputId(recipe.uniquename,level,recipe);
  const match=output.match(/@(\d+)$/);
  const entry=focusCosts?.[output.replace(/@\d+$/,'')]||focusCosts?.[recipe.uniquename];
  const listed=entry&&Number(entry[match?Number(match[1]):0]??entry[0]);
  if(Number(listed)>0)return Number(listed);
  const selected=variant||enchanted||recipe.variants?.[0];
  return Math.max(0,Number(selected?.focusCost)||0);
}
export function searchItems(query, index, limit=12) {
  const q=normalized(query);
  if(!q)return [];
  return index.filter(x=>x.search.includes(q))
    .sort((a,b)=>Number(b.search.startsWith(q))-Number(a.search.startsWith(q)) || a.id.localeCompare(b.id))
    .slice(0,limit);
}
export function makeSearchIndex(recipes, localized, english) {
  return recipes.filter(isSelectableCraft)
    .map(r=>{
      const [en,ru]=itemNames(r.uniquename,localized,english);
      return {id:r.uniquename,search:normalized([en,ru,r.uniquename].join(' '))};
    });
}
