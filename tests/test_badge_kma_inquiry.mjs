import test from 'node:test';
import assert from 'node:assert/strict';
import {comparison,packet,metrics,parseEntry,directionText} from '../web/badge/kma/inquiry-data.mjs';
import {archive} from '../web/badge/kma/archive.mjs';
test('signed temperatures, tenths and humidity percentage-point differences have distinct units',()=>{
 const a={temp:-1.2,rh:75},b={temp:0.1,rh:71};
 assert.deepEqual(comparison(a,b,'temp'),{direction:'peer',gap:1.3});
 assert.deepEqual(comparison(a,b,'rh'),{direction:'target',gap:4});
 assert.equal(metrics.rh.gap,'%p');assert.equal(metrics.rh.unit,'%');
 assert.deepEqual(comparison(a,a,'rh'),{direction:'equal',gap:0});
});
test('each group inspects a deliberate mix of genuine values without mutating the authentic record',()=>{
 const [a,b]=archive.rows, before=JSON.stringify(archive);
 for(const n of [1,2,3,4]){
   const mixed=packet(a,b,n);
   assert.deepEqual(Object.keys(mixed),['temp','rh']);
   const bad=Object.values(mixed).filter(x=>x.from!==a.id);assert.equal(bad.length,1);
   assert.equal(bad[0].from,b.id);assert.equal(bad[0].value,b[bad[0].field]);
 }
 assert.notEqual(packet(a,b,1).rh.from,packet(a,b,2).rh.from);
 assert.equal(JSON.stringify(archive),before);
});
test('identical numbers still have different station provenance, and blank is never a zero answer',()=>{
 const a={id:'156',station:'광주',rh:71,temp:8},b={id:'165',station:'목포',rh:71,temp:8};
 assert.equal(packet(a,b,1).rh.from,'165');assert.equal(packet(a,b,1).rh.value,a.rh);
 assert.equal(parseEntry(''),null);assert.equal(parseEntry('  '),null);assert.equal(parseEntry('0'),0);
 assert.equal(parseEntry('−2.3'),-2.3);assert.equal(parseEntry('4%'),null);
 assert.equal(directionText('unsure',a,b),'자료를 보고 판단');
});
