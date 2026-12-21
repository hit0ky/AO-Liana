import test from 'node:test';
import assert from 'node:assert/strict';
import { statisticGroups, eventEntries, comparisonRows } from './player-stats.js';
test('all nested lifetime counters remain available',()=>{
  const groups=statisticGroups({PvE:{Total:100,Mists:20},Gathering:{Fiber:{Total:5,Royal:2},All:{Total:5}},FishingFame:9},'en');
  assert.equal(groups.find(g=>g.key==='Gathering').total,5);
  assert.deepEqual(groups.find(g=>g.key==='Gathering').rows.find(r=>r.path.join('/')==='Fiber/Royal Continent')?.value,2);
  assert.equal(groups.find(g=>g.key==='FishingFame').total,9);
});
test('event filters deduplicate and sort available events',()=>{
  const a={EventId:1,TimeStamp:'2025-01-01',TotalVictimKillFame:20};
  const b={EventId:2,TimeStamp:'2025-02-01',TotalVictimKillFame:10};
  assert.deepEqual(eventEntries([a,a],[b]).map(x=>x.e.EventId),[2,1]);
  assert.deepEqual(eventEntries([],[],[b,a],'top').map(x=>x.e.EventId),[1,2]);
});
test('comparison retains missing counters without treating them as zero',()=>{
  const rows=comparisonRows({KillFame:100,LifetimeStatistics:{PvE:{Total:50}}},
    {KillFame:70,LifetimeStatistics:{Gathering:{All:{Total:5}}}},'en');
  assert.equal(rows.find(r=>r.key==='KillFame').left,100);
  assert.equal(rows.find(r=>r.key==='LifetimeStatistics.PvE.Total').right,undefined);
  assert.equal(rows.find(r=>r.key==='LifetimeStatistics.Gathering.All.Total').right,5);
});
