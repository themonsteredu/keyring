import test from 'node:test';
import assert from 'node:assert/strict';
import {koreanHour,sites} from '../web/badge/kma/record.mjs';
import {stations,rangeMatches,meetsGoal,when,extremes,defaults,outcomes,compile,hours,active} from '../web/badge/lab/model.mjs';
import {makeSequence} from '../web/badge/sequence.mjs';

test('KMA rows with unpadded calendar fields and single-digit hours retain their true local timestamp',()=>{
  assert.equal(koreanHour('2026.9.8.0:00'),when(0));
  assert.equal(koreanHour('2026.9.8.23:00'),when(23));
  assert.equal(koreanHour('2026.9.8.24:00'),null);
  assert.equal(koreanHour('2026.2.30.9:00'),null);
});

test('each station has a solvable daily challenge, including ties, and an exact 20 second export',async()=>{
  assert.deepEqual(Object.keys(stations).sort(),Object.keys(sites).sort());
  for(const data of Object.values(stations)){
    assert.equal(data.length,24);
    const {low,high}=extremes(data);
    const n=data.findIndex(r=>r[0]===low);
    for(const [i,[t,rh]] of data.entries()){
      assert.ok(rh>=0&&rh<=100&&Number.isFinite(t));
      assert.equal(rangeMatches(data,n,i),t===high);
    }
    assert.equal(rangeMatches(data,null,null),false);
    const solutions=Array.from({length:80},(_,i)=>i/2).filter(c=>meetsGoal(data,c));
    assert.ok(solutions.length);
    for(const hot of solutions){
      const rules=defaults(data,hot);
      const values=outcomes(data,rules);
      assert.equal(values.filter(v=>v==='angry').length,hours(data,hot));
      const blocks=compile(data,rules);
      const {segments,totalFrames}=await makeSequence(blocks,{});
      assert.equal(totalFrames,160);
      assert.ok(blocks.length<=48);
      for(let i=0;i<24;i++){
        const f=(i+.5)*160/24;
        assert.equal(segments.find(s=>s.start<=f&&s.start+s.frames>f).emotion,values[i]);
      }
    }
  }
});

test('examples in the two films match the source, and overlapping rules use the selected priority',()=>{
  const series=stations['156'];
  assert.deepEqual(series[9],[25,72]);assert.deepEqual(series[12],[28.2,54]);
  assert.equal(series[11][0],27.9);assert.equal(hours(series,28),7);
  const rules={...defaults(series),wet:70};
  assert.equal(active([28,70],rules),'hot');
  assert.equal(active([28,70],{...rules,first:'wet'}),'wet');
});

test('broadcast evidence accepts all tied peak hours and excludes forecasts from one observed day',async()=>{
  const {storyProblem,spread,peakHours}=await import('../web/badge/lab/model.mjs');
  for(const data of Object.values(stations)){
    const {low,high}=extremes(data);
    assert.ok(high>data[12][0]);
    for(const h of peakHours(data)){
      const story={low:data.findIndex(x=>x[0]===low),high:h,gap:spread(data),scope:'observed',
        script:'정시 관측값은 '+h+'시 '+high+'도로 가장 높았습니다.'};
      assert.equal(storyProblem(data,story),null);
      assert.equal(storyProblem(data,{...story,script:'오후 '+(h-12)+'시에는 '+high+'°C였습니다.'}),null);
      assert.equal(storyProblem(data,{...story,scope:'forecast'}),'SCOPE');
      assert.equal(storyProblem(data,{...story,gap:0}),'DIFFERENCE');
      assert.equal(storyProblem(data,{...story,script:'정오에 기록한 기온은 '+high+'도였습니다.'}),'TIME');
      assert.equal(storyProblem(data,{...story,script:'오후 세 시 기온은 0도였습니다.'}),'DEGREE');
    }
  }
  assert.deepEqual(peakHours(stations['174']),[14,16]);
  assert.deepEqual(peakHours(stations['108']),[15,16]);
});
