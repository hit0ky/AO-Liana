import { translate, localeOf } from './i18n.js';
export const SPLIT_KEY='ao-liana-split-v1';
export const SAVES_KEY='ao-liana-split-saves-v1';
export const defaultSplit=()=>({total:'',people:'',bonus:'',treasury:'',positions:''});
function percent(value){
  const s=String(value??'').trim();
  if(!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(s))return null;
  const [whole,fraction='']=s.replace(',','.').split('.');
  const bps=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  return bps<=10000?bps:null;
}
export function validateSplit(state){
  const total=String(state.total??'').replace(/\s/g,''),people=String(state.people??'').trim();
  if(!/^\d{1,18}$/.test(total)||BigInt(total)<=0n)return 'total';
  if(!/^\d{1,5}$/.test(people)||Number(people)<1||Number(people)>10000)return 'people';
  if(percent(state.bonus)===null)return 'bonus';
  if(percent(state.treasury)===null)return 'treasury';
  const raw=String(state.positions??'').trim();
  if(raw){
    const parts=raw.split(/[\s,;]+/),ids=parts.map(Number);
    if(parts.some(p=>!/^\d+$/.test(p))||ids.some(i=>i<1||i>Number(people))||new Set(ids).size!==ids.length)return 'positions';
  }
  return '';
}
export function calculateSplit(state){
  if(validateSplit(state))return null;
  const total=BigInt(String(state.total).replace(/\s/g,'')),people=Number(state.people);
  const bonusBps=percent(state.bonus),treasuryBps=percent(state.treasury);
  const positions=new Set(String(state.positions??'').trim().split(/[\s,;]+/).filter(Boolean).map(Number));
  const treasury=total*BigInt(treasuryBps)/10000n,pool=total-treasury;
  const weights=Array.from({length:people},(_,i)=>BigInt(10000+(positions.has(i+1)?bonusBps:0)));
  const weightSum=weights.reduce((a,b)=>a+b,0n);
  const rows=weights.map((w,i)=>({position:i+1,bonus:positions.has(i+1),amount:pool*w/weightSum,rest:pool*w%weightSum}));
  let left=pool-rows.reduce((n,r)=>n+r.amount,0n);
  const ordered=[...rows].sort((a,b)=>a.rest===b.rest?a.position-b.position:a.rest>b.rest?-1:1);
  for(let i=0;left>0n;i++,left--)ordered[i].amount++;
  return {total,people,treasury,pool,bonusBps,treasuryBps,rows:rows.map(({position,bonus,amount})=>({position,bonus,amount}))};
}
export function readSplit(storage){
  try{
    const d=JSON.parse(storage.getItem(SPLIT_KEY)||'null');
    return d&&typeof d.total==='string'&&typeof d.people==='string'?{...defaultSplit(),...d}:defaultSplit();
  }catch{return defaultSplit();}
}
export function saveSplit(storage,state){
  const d=Object.fromEntries(Object.keys(defaultSplit()).map(k=>[k,String(state[k]??'').slice(0,k==='positions'?60000:40)]));
  storage.setItem(SPLIT_KEY,JSON.stringify(d));
}
export function readSplitSaves(storage){
  try{
    const list=JSON.parse(storage.getItem(SAVES_KEY)||'[]');
    return Array.isArray(list)?list.filter(s=>s&&typeof s.id==='string'&&typeof s.name==='string'&&s.state&&!validateSplit(s.state)).slice(0,30):[];
  }catch{return [];}
}
export function saveSplitSaves(storage,list){
  if(list.length>30)throw Error('Too many saved splits');
  storage.setItem(SAVES_KEY,JSON.stringify(list));
}
export function splitText(result,lang='ru'){
  if(!result)return '';
  const n=v=>v.toLocaleString(localeOf(lang));
  const lines=[translate('Общий лут',lang)+': '+n(result.total),translate('Казна',lang)+': '+n(result.treasury),''];
  for(const r of result.rows)lines.push(r.position+'. '+translate('Участник',lang)+(r.bonus?'+':'')+' — '+n(r.amount));
  return lines.join('\n');
}
