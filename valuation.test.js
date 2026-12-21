import test from 'node:test';
import assert from 'node:assert/strict';
import { valuationItems, estimateValue, valuationEvents, mergeHistory, averageMarketPrices } from './valuation.js';
test('valuation includes equipped and inventory items with quality and quantity',()=>{
  const items=valuationItems({Equipment:{Head:{Type:'T4_HEAD_CLOTH_SET1',Quality:2},Empty:null},
    Inventory:[{Type:'T4_CLOTH',Count:8}]});
  assert.equal(items.length,2);
  assert.deepEqual(estimateValue(items,{'T4_HEAD_CLOTH_SET1|2':100,'T4_CLOTH|1':10}),{value:180,missing:0});
  assert.deepEqual(estimateValue(items,{}),{value:0,missing:2});
});
test('history and valuation avoid duplicate events',()=>{
  const event={EventId:1,TimeStamp:'2026-01-01T00:00:00Z',Victim:{Equipment:{}}};
  const history=mergeHistory({deaths:[event]},[],[event]);
  assert.equal(history.deaths.length,1);
  assert.equal(valuationEvents([], [event,event]).length,1);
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
