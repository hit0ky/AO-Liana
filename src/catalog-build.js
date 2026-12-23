export function buildCatalog(formatted,raw) {
  if(!Array.isArray(formatted)||!Array.isArray(raw?.items?.equipmentitem))throw Error('Invalid item data');
  const itemNames={},recipes=[],names={},wanted=new Set();
  for(const item of formatted){
    const id=item.UniqueName||item.LocalizationNameVariable?.replace(/^@ITEMS_/,'');
    const en=item.LocalizedNames?.['EN-US'],ru=item.LocalizedNames?.['RU-RU'];
    if(id&&en&&ru&&/^[A-Z0-9_@.-]+$/.test(id))itemNames[id]=[en,ru];
  }
  for(const item of formatted){
    const id=item.LocalizationNameVariable?.replace(/^@ITEMS_/,'');
    const en=item.LocalizedNames?.['EN-US'],ru=item.LocalizedNames?.['RU-RU'];
    if(id&&en&&ru&&!itemNames[id])itemNames[id]=[en,ru];
  }
  function focusValue(r){
    for(const c of [r||[]].flat()){
      const value=Number(c?.['@craftingfocus']);
      if(Number.isFinite(value)&&value>0)return value;
    }
    return 0;
  }
  function requirements(r){
    const resources=[r?.craftresource||[]].flat().map(m=>{
      wanted.add(m['@uniquename']);
      return {item:m['@uniquename'],count:Number(m['@count']),...(m['@maxreturnamount']==='0'?{noReturn:true}:{})};
    });
    return {resources,amountCrafted:1,silver:Number(r?.['@silver']||0),focusCost:focusValue(r)};
  }
  const focusCosts={};
  for(const list of Object.values(raw.items)){
    if(!Array.isArray(list))continue;
    for(const item of list){
      const id=item?.['@uniquename'];
      if(!id||!item.craftingrequirements)continue;
      const levels=[focusValue(item.craftingrequirements)];
      for(const e of [item.enchantments?.enchantment||[]].flat()){
        const level=Number(e?.['@enchantmentlevel']);
        if(level>0&&level<=4)levels[level]=focusValue(e.craftingrequirements);
      }
      if(!levels.some(value=>value>0))continue;
      const arr=levels.map(value=>value||0);
      while(arr.length>1&&!arr[arr.length-1])arr.pop();
      focusCosts[id]=arr;
    }
  }
  for(const item of raw.items.equipmentitem){
    const id=item['@uniquename'];
    if(!/^T[4-8]_(ARMOR|HEAD|SHOES)_LEATHER_DRAGON$/.test(id||''))continue;
    const variant=requirements(item.craftingrequirements),enchantments={};
    for(const e of [item.enchantments?.enchantment||[]].flat())enchantments[e['@enchantmentlevel']]=requirements(e.craftingrequirements);
    wanted.add(id);
    recipes.push({uniquename:id,tier:Number(id[1]),shopcategory:'armor',
      craftingcategory:'leather_armor',variants:[variant],enchantments});
  }
  for(const id of wanted)if(itemNames[id])names[id]=itemNames[id];
  if(Object.keys(itemNames).length<1000||recipes.length<15||Object.keys(focusCosts).length<100)throw Error('Incomplete item data');
  return {itemNames,dragon:{recipes,names,focusCosts}};
}
