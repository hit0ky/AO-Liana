import test from 'node:test';
import assert from 'node:assert/strict';
import { statisticGroups, statisticDetailRows, recentEventEntries, eventEntries, comparisonRows, eventAssists, assistSummary } from '../src/player-stats.js';
test('all nested lifetime counters remain available',()=>{
  const groups=statisticGroups({PvE:{Total:100,Mists:20},Gathering:{Fiber:{Total:5,Royal:2},All:{Total:5}},FishingFame:9},'en');
  assert.equal(groups.find(g=>g.key==='Gathering').total,5);
  assert.deepEqual(groups.find(g=>g.key==='Gathering').rows.find(r=>r.path.join('/')==='Fiber/Royal Continent')?.value,2);
  assert.equal(groups.find(g=>g.key==='FishingFame').total,9);
});
test('detail rows keep crafting and gathering totals without zone breakdown',()=>{
  const lifetime={Gathering:{Fiber:{Total:5,Royal:2,Outlands:1},All:{Total:5,Royal:2}},Crafting:{Total:100,Royal:10,Avalon:5},PvE:{Total:50,Mists:20}};
  const en=statisticGroups(lifetime,'en'),ru=statisticGroups(lifetime,'ru');
  const pick=(groups,key)=>statisticDetailRows(groups.find(g=>g.key===key),'en').map(r=>r.path.join('/'));
  const pickRu=(groups,key)=>statisticDetailRows(groups.find(g=>g.key===key),'ru').map(r=>r.path.join('/'));
  assert.deepEqual(pick(en,'Gathering'),['Fiber/Total','All resources/Total']);
  assert.deepEqual(pick(en,'Crafting'),['Total']);
  assert.deepEqual(pick(en,'PvE'),['Total','Mists']);
  assert.deepEqual(pickRu(ru,'Gathering'),['Волокно/Всего','Все ресурсы/Всего']);
  assert.deepEqual(pickRu(ru,'Crafting'),['Всего']);
});
test('event filters deduplicate and sort available events',()=>{
  const a={EventId:1,TimeStamp:'2025-01-01',TotalVictimKillFame:20};
  const b={EventId:2,TimeStamp:'2025-02-01',TotalVictimKillFame:10};
  assert.deepEqual(eventEntries([a,a],[b]).map(x=>x.e.EventId),[2,1]);
  assert.deepEqual(eventEntries([],[],[b,a],'top').map(x=>x.e.EventId),[1,2]);
});
test('event history is limited to the last week',()=>{
  const now=Date.parse('2026-12-22T12:00:00Z'),hour=60*60*1000;
  const e=(id,h)=>({EventId:id,TimeStamp:new Date(now-h*hour).toISOString(),TotalVictimKillFame:id});
  const entries=eventEntries([e(1,2),e(2,8*24)],[e(3,6*24)],[e(4,7*24+1),e(5,10)],'all');
  assert.deepEqual(recentEventEntries(entries,now).map(x=>x.e.EventId),[1,3]);
  const top=eventEntries([],[],[e(4,7*24+1),e(5,10)],'top');
  assert.deepEqual(recentEventEntries(top,now).map(x=>x.e.EventId),[5]);
  assert.deepEqual(recentEventEntries([{e:{EventId:9}}],now),[]);
});
test('nanosecond API timestamps stay inside the last-week window',()=>{
  const now=Date.parse('2026-12-23T20:00:00Z');
  const entries=eventEntries([],[{EventId:475906359,TimeStamp:'2026-12-22T12:52:10.522919900Z',TotalVictimKillFame:361017}],[]);
  assert.deepEqual(recentEventEntries(entries,now).map(x=>x.e.EventId),[475906359]);
});
test('comparison retains missing counters without treating them as zero',()=>{
  const rows=comparisonRows({KillFame:100,LifetimeStatistics:{PvE:{Total:50}}},
    {KillFame:70,LifetimeStatistics:{Gathering:{All:{Total:5}}}},'en');
  assert.equal(rows.find(r=>r.key==='KillFame').left,100);
  assert.equal(rows.find(r=>r.key==='KillFame').right,70);
  assert.equal(rows.find(r=>r.key==='LifetimeStatistics.PvE.Total').right,undefined);
  assert.equal(rows.find(r=>r.key==='LifetimeStatistics.Gathering.All.Total').right,5);
});
test('kill assists count participants other than the killer',()=>{
  const participants=[
    {Id:'killer',Name:'Self'},
    {Id:'a1',Name:'Ally1'},
    {Id:'a2',Name:'Ally2'}
  ];
  assert.equal(eventAssists({EventId:1,Killer:{Id:'killer',Name:'Self'},Participants:participants}),2);
  assert.equal(eventAssists({EventId:2,Killer:{Name:'Self'},Participants:[{Name:'Self'},{Name:'Ally1'}]}),1);
  assert.equal(eventAssists({EventId:3,Killer:{Id:'killer',Name:'Self'},Participants:[{Id:'killer',Name:'Self'}]}),0);
  assert.equal(eventAssists({EventId:4,Killer:{Id:'killer'},numberOfParticipants:4,Participants:[]}),0);
  assert.equal(eventAssists({EventId:5,Killer:{Name:'Self'},numberOfParticipants:4}),3);
  assert.equal(eventAssists({EventId:6,Killer:{Name:'Self'},numberOfParticipants:1}),0);
  assert.equal(eventAssists(null),0);
});
test('assist summary deduplicates events and totals assists',()=>{
  const kills=[
    {EventId:1,Killer:{Id:'k'},Participants:[{Id:'k'},{Id:'a'},{Id:'b'}]},
    {EventId:1,Killer:{Id:'k'},Participants:[{Id:'k'},{Id:'a'},{Id:'b'}]},
    {EventId:2,Killer:{Id:'k'},Participants:[{Id:'k'}]},
    {EventId:3,Killer:{Id:'k'},numberOfParticipants:3}
  ];
  assert.deepEqual(assistSummary(kills),{kills:3,assists:4,killsWithAssists:2});
  assert.deepEqual(assistSummary(null),{kills:0,assists:0,killsWithAssists:0});
});
