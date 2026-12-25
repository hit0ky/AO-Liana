import test from 'node:test';
import assert from 'node:assert/strict';
import { valuationItems, estimateValue, valuationEvents, valuationEntries, summarizeValuation, mergeHistory, averageMarketPrices } from '../src/valuation.js';
test('valuation includes equipped and inventory items with quality and quantity',()=>{
  const items=valuationItems({Equipment:{Head:{Type:'T4_HEAD_CLOTH_SET1',Quality:2},Empty:null},
    Inventory:[{Type:'T4_CLOTH',Count:8}]});
  assert.equal(items.length,2);
  assert.deepEqual(estimateValue(items,{'T4_HEAD_CLOTH_SET1|2':100,'T4_CLOTH|1':10}),{value:180,missing:0});
  assert.deepEqual(estimateValue(items,{}),{value:0,missing:2});
});
test('history and valuation avoid duplicate events',()=>{
  const event={EventId:1,TimeStamp:'2026-01-01T00:00:00Z',Victim:{Equipment:{}}};
  const history=mergeHistory({deaths:[event]},[],[event],Date.parse('2026-01-02T00:00:00Z'));
  assert.equal(history.deaths.length,1);
  assert.equal(valuationEvents([], [event,event]).length,1);
});
test('history keeps a week of events with both builds and loot',()=>{
  const now=Date.parse('2026-12-22T12:00:00Z'),day=24*60*60*1000;
  const iso=ms=>new Date(ms).toISOString();
  const kill={EventId:10,TimeStamp:iso(now-2*day),TotalVictimKillFame:500,numberOfParticipants:3,
    Participants:[{Id:'self',Name:'Self',GuildName:'G',DamageDone:900,SupportHealingDone:0},{Id:'mate',Name:'Mate',GuildName:'G',DamageDone:300,SupportHealingDone:50},{Id:'heal',Name:'Heal',GuildName:'G',DamageDone:0,SupportHealingDone:400}],
    Killer:{Name:'Self',GuildName:'G',AllianceName:'',AverageItemPower:1500.4,
      Equipment:{MainHand:{Type:'T6_MAIN_SWORD@1',Quality:4,Count:1,ActiveSpells:['x'],PassiveSpells:[]},OffHand:null},
      Inventory:[{Type:'T8_PLATE',Quality:5,Count:1}]},
    Victim:{Name:'Enemy',GuildName:'E',AllianceName:'A',AverageItemPower:1200,
      Equipment:{Head:{Type:'T4_HEAD_CLOTH_SET1',Quality:2,Count:1},Armor:null},
      Inventory:[{Type:'T4_CLOTH',Quality:1,Count:8,ActiveSpells:[]}],
      Tools:{Pickaxe:{Type:'T4_TOOL_PICKAXE',Quality:1,Count:1}}}};
  const fresh={EventId:11,TimeStamp:iso(now-1*day),Victim:{Equipment:{}}};
  const tooOld={EventId:12,TimeStamp:iso(now-8*day),Victim:{Equipment:{}}};
  const badDate={EventId:13,TimeStamp:'not a date',Victim:{Equipment:{}}};
  const history=mergeHistory({
    deaths:[{EventId:20,TimeStamp:iso(now-4*day),Victim:{Equipment:{}},Killer:{Name:'Legacy',Equipment:{}}}],
    kills:[{EventId:10,TimeStamp:iso(now-2*day),TotalVictimKillFame:1,Victim:{Name:'Stale',Equipment:{}}},tooOld]
  },[kill,fresh,badDate],[{EventId:21,TimeStamp:iso(now-9*day),Victim:{Equipment:{}}}],now);
  assert.deepEqual(history.kills.map(e=>e.EventId),[11,10]);
  assert.deepEqual(history.deaths.map(e=>e.EventId),[20]);
  const stored=history.kills[1];
  assert.equal(stored.TotalVictimKillFame,500);
  assert.equal(stored.numberOfParticipants,3);
  assert.deepEqual(stored.Participants,[
    {Id:'self',Name:'Self',GuildName:'G',DamageDone:900,SupportHealingDone:0},
    {Id:'mate',Name:'Mate',GuildName:'G',DamageDone:300,SupportHealingDone:50},
    {Id:'heal',Name:'Heal',GuildName:'G',DamageDone:0,SupportHealingDone:400}
  ]);
  assert.equal(stored.Killer.Name,'Self');
  assert.equal(stored.Killer.AverageItemPower,1500.4);
  assert.deepEqual(stored.Killer.Equipment,{MainHand:{Type:'T6_MAIN_SWORD@1',Quality:4,Count:1}});
  assert.equal(stored.Killer.Inventory,undefined);
  assert.equal(stored.Victim.Name,'Enemy');
  assert.deepEqual(stored.Victim.Equipment,{Head:{Type:'T4_HEAD_CLOTH_SET1',Quality:2,Count:1}});
  assert.deepEqual(stored.Victim.Inventory,[{Type:'T4_CLOTH',Quality:1,Count:8}]);
  assert.deepEqual(stored.Victim.Tools,[{Type:'T4_TOOL_PICKAXE',Quality:1,Count:1}]);
  assert.equal(valuationEvents(history.kills,history.deaths).length,3);
  assert.equal(valuationEvents(history.kills,history.deaths)[1].items.length,3);
  assert.equal(history.deaths[0].Killer.Name,'Legacy');
});
test('history survives malformed stored data and keeps nanosecond event timestamps',()=>{
  const now=Date.parse('2026-12-23T20:00:00Z');
  const death={EventId:475906359,TimeStamp:'2026-12-22T12:52:10.522919900Z',TotalVictimKillFame:361017,
    Killer:{Name:'Mateuszzz',Equipment:{}},Victim:{Name:'Kiriewka123',Equipment:{}}};
  const history=mergeHistory({kills:{broken:true},deaths:'broken'},[], [death],now);
  assert.equal(history.kills.length,0);
  assert.deepEqual(history.deaths.map(e=>e.EventId),[475906359]);
  assert.equal(history.deaths[0].Killer.Name,'Mateuszzz');
  assert.deepEqual(mergeHistory(null,'bad',{bad:true},now),{kills:[],deaths:[]});
});
test('market average uses one positive price per city and quality',()=>{
  const rows=[
    {item_id:'T4_CLOTH',quality:1,city:'A',sell_price_min:100},
    {item_id:'T4_CLOTH',quality:1,city:'B',sell_price_min:200},
    {item_id:'T4_CLOTH',quality:1,city:'C',sell_price_min:0},
    {item_id:'T4_CLOTH',quality:2,city:'A',sell_price_min:500}
  ];
  assert.deepEqual(averageMarketPrices(rows,['A','B','C']),{'T4_CLOTH|1':150,'T4_CLOTH|2':500});
});
test('valuation entries and day/week summary filter events by timestamp',()=>{
  const now=Date.parse('2026-12-22T12:00:00Z');
  const hour=60*60*1000;
  const events=valuationEvents([
    {EventId:1,TimeStamp:new Date(now-2*hour).toISOString(),Killer:{Name:'Self'},Participants:[{Name:'Self'},{Name:'Mate1'},{Name:'Mate2'}],Victim:{Equipment:{MainHand:{Type:'T4_MAIN_SWORD',Quality:1}}}},
    {EventId:2,TimeStamp:new Date(now-30*hour).toISOString(),numberOfParticipants:2,Killer:{Name:'Self'},Victim:{Equipment:{MainHand:{Type:'T4_MAIN_SWORD',Quality:1}}}}
  ],[
    {EventId:3,TimeStamp:new Date(now-9*24*hour).toISOString(),Victim:{Equipment:{Head:{Type:'T8_HEAD_PLATE_SET1',Quality:1}}}},
    {EventId:4,TimeStamp:new Date(now-3*24*hour).toISOString(),Victim:{Equipment:{Head:{Type:'T8_HEAD_PLATE_SET1',Quality:1},Bag:{Type:'T4_BAG'}}}}
  ]);
  const entries=valuationEntries(events,{'T4_MAIN_SWORD|1':1000,'T8_HEAD_PLATE_SET1|1':500});
  assert.equal(entries.length,4);
  assert.deepEqual(entries.map(e=>[e.id,e.value,e.missing,e.assists]),[[1,1000,0,2],[2,1000,0,1],[3,500,0,0],[4,500,1,0]]);

  const day=summarizeValuation(entries,'day',now);
  assert.equal(day.kills,1);
  assert.equal(day.assists,2);
  assert.equal(day.deaths,0);
  assert.equal(day.gained,1000);
  assert.equal(day.lost,0);
  assert.equal(day.killItems,1);
  assert.equal(day.deathItems,0);
  assert.equal(day.missing,0);
  assert.equal(day.from,now-2*hour);
  assert.equal(day.to,now-2*hour);

  const week=summarizeValuation(entries,'week',now);
  assert.equal(week.kills,2);
  assert.equal(week.assists,3);
  assert.equal(week.deaths,1);
  assert.equal(week.gained,2000);
  assert.equal(week.lost,500);
  assert.equal(week.killItems,2);
  assert.equal(week.deathItems,1);
  assert.equal(week.missing,1);
  assert.equal(week.from,now-3*24*hour);
  assert.equal(week.to,now-2*hour);

  const empty=summarizeValuation([],'day',now);
  assert.deepEqual(empty,{gained:0,lost:0,kills:0,assists:0,deaths:0,killItems:0,deathItems:0,missing:0,from:null,to:null});
  assert.deepEqual(summarizeValuation(null,'week',now),empty);
});
test('valuation ignores non-tradable items and normalizes market ids',()=>{
  const items=valuationItems({
    Equipment:{MainHand:{Type:'T4_PLANKS_LEVEL1',Quality:1}},
    Inventory:[{Type:'T1_SILVERBAG_NONTRADABLE'},{Type:'T4_SKILLBOOK_NONTRADABLE'},{Type:'T7_POTION_REVIVE',Count:3}]
  });
  assert.deepEqual(items,[
    {id:'T4_PLANKS_LEVEL1@1',quality:1,count:1},
    {id:'T7_POTION_REVIVE',quality:1,count:3}
  ]);
});
test('valuation rounds silver and falls back to nearest priced quality',()=>{
  assert.deepEqual(estimateValue([{id:'T4_SWORD',quality:3,count:1}],{'T4_SWORD|2':100,'T4_SWORD|4':201}),{value:151,missing:0});
  assert.deepEqual(estimateValue([{id:'T4_CLOTH',quality:1,count:3}],{'T4_CLOTH|1':100.6}),{value:302,missing:0});
  assert.deepEqual(estimateValue([{id:'T7_POTION_REVIVE',quality:1,count:3}],{'T7_POTION_REVIVE|1':14251.2}),{value:42754,missing:0});
  assert.deepEqual(estimateValue([{id:'T4_SWORD',quality:1,count:1}],{}),{value:0,missing:1});
});
test('market average rejects absurd listings, stale quotes and uses buy fallback',()=>{
  const now=Date.parse('2026-12-25T18:00:00Z');
  const rows=[
    {item_id:'T7_POTION_REVIVE',quality:1,city:'A',sell_price_min:13577,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T7_POTION_REVIVE',quality:1,city:'B',sell_price_min:14566,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T7_POTION_REVIVE',quality:1,city:'C',sell_price_min:14345,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T7_POTION_REVIVE',quality:1,city:'D',sell_price_min:12098000,sell_price_min_date:'2026-12-25T07:00:00Z'},
    {item_id:'T7_POTION_REVIVE',quality:1,city:'E',sell_price_min:351110111,sell_price_min_date:'2026-12-25T16:00:00Z'},
    {item_id:'T4_CLOTH',quality:1,city:'A',sell_price_min:100,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T4_CLOTH',quality:1,city:'B',sell_price_min:120,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T4_CLOTH',quality:1,city:'C',sell_price_min:999999,sell_price_min_date:'2026-12-25T17:00:00Z'}
  ];
  const prices=averageMarketPrices(rows,['A','B','C','D','E'],now);
  assert.equal(prices['T7_POTION_REVIVE|1'],(13577+14345+14566)/3);
  assert.equal(prices['T4_CLOTH|1'],110);
  assert.equal(averageMarketPrices([
    {item_id:'T4_BAG',quality:1,city:'A',sell_price_min:10000,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T4_BAG',quality:1,city:'B',sell_price_min:2000000,sell_price_min_date:'2026-12-25T17:00:00Z'}
  ],['A','B'],now)['T4_BAG|1'],10000);
  assert.deepEqual(averageMarketPrices([
    {item_id:'T4_BAG',quality:1,city:'A',sell_price_min:5000,sell_price_min_date:'2026-11-01T00:00:00Z'}
  ],['A'],now),{});
  const soup=averageMarketPrices([
    {item_id:'T5_MEAL_SOUP',quality:1,city:'A',sell_price_min:5682,sell_price_min_date:'2026-12-24T21:30:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'B',sell_price_min:5895,sell_price_min_date:'2026-12-25T17:45:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'C',sell_price_min:6397,sell_price_min_date:'2026-12-25T17:45:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'D',sell_price_min:9800000,sell_price_min_date:'2026-12-25T07:35:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'E',sell_price_min:39111011,sell_price_min_date:'2026-12-25T15:35:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'F',sell_price_min:41110111,sell_price_min_date:'2026-12-25T16:20:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'G',sell_price_min:67111011,sell_price_min_date:'2026-12-25T19:40:00Z'}
  ],['A','B','C','D','E','F','G'],now);
  assert.equal(soup['T5_MEAL_SOUP|1'],(5682+5895+6397)/3);
  assert.equal(averageMarketPrices([
    {item_id:'T5_MEAL_SOUP',quality:1,city:'A',sell_price_min:67111011,sell_price_min_date:'2026-12-25T17:00:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'B',sell_price_min:0,buy_price_max:5000,buy_price_max_date:'2026-12-25T17:00:00Z'},
    {item_id:'T5_MEAL_SOUP',quality:1,city:'C',sell_price_min:0,buy_price_max:6000,buy_price_max_date:'2026-12-25T17:00:00Z'}
  ],['A','B','C'],now)['T5_MEAL_SOUP|1'],5500);
  const buys=averageMarketPrices([
    {item_id:'T4_BAG',quality:1,city:'A',sell_price_min:0,buy_price_max:80,buy_price_max_date:'2026-12-25T17:00:00Z'},
    {item_id:'T4_BAG',quality:1,city:'B',sell_price_min:0,buy_price_max:100,buy_price_max_date:'2026-12-25T17:00:00Z'}
  ],['A','B'],now);
  assert.equal(buys['T4_BAG|1'],90);
});
