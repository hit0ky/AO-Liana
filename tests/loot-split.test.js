import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateSplit,validateSplit,defaultSplit,splitText,readSplit,saveSplit,readSplitSaves,saveSplitSaves} from '../src/loot-split.js';
const state=(extra={})=>({...defaultSplit(),total:'804006000',people:'10',bonus:'20',treasury:'10',positions:'1 6 4',...extra});
test('example follows treasury and weighted bonus, preserving every silver',()=>{
  const r=calculateSplit(state());
  assert.equal(r.treasury,80400600n);
  assert.equal(r.pool,723605400n);
  assert.equal(r.rows.filter(p=>p.bonus).length,3);
  assert.equal(r.rows.reduce((n,p)=>n+p.amount,0n)+r.treasury,r.total);
  const regular=r.rows[1].amount,bonus=r.rows[0].amount;
  assert.ok(bonus*5n>=regular*6n-6n&&bonus*5n<=regular*6n+6n);
  assert.match(splitText(r,'en'),/1\. Member\+/);
});
test('zero bonus, treasury extremes and fractional percentages',()=>{
  const r=calculateSplit(state({total:'101',people:'3',bonus:'0',treasury:'0',positions:''}));
  assert.deepEqual(r.rows.map(x=>x.amount),[34n,34n,33n]);
  const all=calculateSplit(state({treasury:'100'}));assert.equal(all.treasury,all.total);
  const decimal=calculateSplit(state({bonus:'12,5',treasury:'2.25'}));
  assert.equal(decimal.bonusBps,1250);assert.equal(decimal.treasuryBps,225);
});
test('rejects invalid numbers and duplicate or out of range positions',()=>{
  for(const [key,value] of [['total','-1'],['people','0'],['bonus','101'],['treasury','-1'],['positions','1 1'],['positions','11'],['positions','a']])
    assert.ok(validateSplit(state({[key]:value})));
  assert.equal(calculateSplit(state({total:'999999999999999999',people:'1',positions:''})).total,999999999999999999n);
});
test('inputs and saved calculations round trip',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  saveSplit(storage,state());assert.deepEqual(readSplit(storage),state());
  const list=[{id:'one',name:'Run',state:state()}];saveSplitSaves(storage,list);assert.deepEqual(readSplitSaves(storage),list);
});
