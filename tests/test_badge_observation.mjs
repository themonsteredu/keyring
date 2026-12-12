import test from 'node:test';
import assert from 'node:assert/strict';
import {date,suncheon,visibilityHours,neighbor,getRow,difference,timeGap,placeGap,observerStep,scanProblem,reviewProblem} from '../web/badge/lab/observation.mjs';
import {day,stations} from '../web/badge/lab/model.mjs';

test('observer case uses the same hourly series, distinguishes the lower bound and never fills gaps between hours',()=>{
  assert.equal(day,date);
  assert.deepEqual(suncheon.map(r=>r.h),[1,2,3,4,5,6,7,8,9]);
  for(const r of suncheon)assert.deepEqual([r.t,r.rh],stations[174][r.h]);
  assert.equal(suncheon.filter(r=>r.rh===99).length,7);
  assert.deepEqual(visibilityHours,[3,4,5,6,7]);
  assert.equal(timeGap,9.3);assert.equal(placeGap,13.9);
  assert.equal(difference(getRow(1),neighbor(1)),7.5);
  assert.equal(difference(getRow(9),getRow(4)),null);
});
test('a student compares time and place, withholds equipment diagnosis and writes a note',()=>{
  const draft={marked:[7,3,5,4,6],timeDiff:'9.3'};
  assert.equal(observerStep(draft),'scan');assert.equal(scanProblem(draft),'');
  draft.checkedTimes=true;
  assert.equal(observerStep(draft),'review');
  Object.assign(draft,{placeDiff:'13.9',verdict:'check',handover:'분 단위 습도를 따로 확인하자.',checkedReport:true});
  assert.equal(observerStep(draft),'complete');
  assert.equal(observerStep({...draft,marked:[2,3,4,5,6,7]}),'scan');
  assert.equal(observerStep({...draft,marked:[3,4,5]}),'scan');
  for(const verdict of ['normal','fault',''])assert.ok(reviewProblem({...draft,verdict}));
  for(const handover of ['',null,'12345678901','좋아요'])assert.ok(reviewProblem({...draft,handover}));
});
