import test from 'node:test';
import assert from 'node:assert/strict';
import {siteOrder} from '../web/badge/kma/record.mjs';
import {stations} from '../web/badge/lab/model.mjs';
import {mornings} from '../web/badge/lab/mornings.mjs';
import {actuals} from '../classroom/news-target.mjs';
import {rounds,visibility,check,news,compare,cities,series,predict} from '../web/badge/lab/live-model.mjs';

test('five newsroom challenges use a unique station and accept both counterexamples',()=>{
  assert.equal(rounds.reduce((sum,r)=>sum+r[2],0),30);
  assert.equal(visibility.length,7);
  assert.ok(visibility.every(v=>v.rh===99));
  assert.deepEqual(visibility.filter(v=>v.km>=1).map(v=>v.h),[2,8]);
  for(const [hour,gap,ok] of [[2,9.3,true],[2,9,false],[8,1.9,true],[4,0,false]]){
    assert.equal(check('156',{round:1},{body:{hour,gap}}).ok,ok);
  }
  const eligible=cities.filter(k=>{
    const [[t,h],[t1,h1]]=stations[k].slice(8,10);
    return t1-t>2&&h>h1&&h-h1<10&&stations[k][7][1]<90;
  });
  assert.deepEqual(eligible,['156']);
  assert.equal(check('156',{round:2},{body:{city:'156',rise:2.6,drop:9}}).ok,true);
});
test('training has 22 complete pairs, with 9 September withheld for evaluation',()=>{
  assert.equal(mornings.length,23);
  mornings.forEach(({date},i)=>assert.equal(date,new Date(Date.UTC(2026,7,17+i)).toISOString().slice(0,10)));
  for(const id of siteOrder){
    const xs=series(id);
    assert.deepEqual(xs.at(-1),stations[id][9]);
    assert.ok(xs.flat().every(Number.isFinite));
    const p=predict(xs);
    assert.equal(p.near.length,3);
    assert.ok(p.near.every(({i,next})=>i<22&&xs[i+1][0]===next));
    assert.equal(p.temp,Math.round(p.near.reduce((s,v)=>s+v.next,0)*10/3)/10);
    assert.equal(compare(id,actuals[id],p.temp).winner,'tie');
    assert.equal(compare(id,actuals[id],null).temp,stations[id][9][0]);
  }
  assert.equal(compare('156',actuals['156'],24.9).human,.8);
  assert.equal(compare('156',actuals['156'],24.9).winner,'ai');
  assert.equal(predict([[1,20],[1,20],[1,20],[1,20]]).temp,1);
});
test('reverse news checks real deltas, with percentage points and rounded decimals',()=>{
  const b={from:8,to:9,metric:'temp',up:true,amount:2.6};
  assert.equal(news('156',b).truth,true);
  assert.equal(news('156',{...b,amount:2.5}).truth,false);
  const humidity=news('156',{...b,metric:'rh',up:false,amount:9});
  assert.ok(humidity.truth);assert.match(humidity.line,/9%p/);
});
