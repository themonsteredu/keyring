import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReport,loadKma} from '../classroom/kma-source.mjs';
import {archive} from '../web/badge/kma/archive.mjs';
import {reportValid,badgeReading,sourceUrl,stamp,availability,koreanHour} from '../web/badge/kma/record.mjs';
const html=(raw,h='습도<br/>%',temp='현재<br/>기온',date='2026.12.11.18:00')=>'<div>기상실황표2026.12.11.19:00</div><table id="weather_table"><thead><tr><th>이름</th><th>'+h+'</th><th>'+temp+'</th><th>현재일기</th></tr></thead><tbody>'+raw.replaceAll('TIME',date)+'</tbody></table>';
const row=(id,name,humidity,t)=>'<tr><td><a href="city-obs.do?tm=TIME&amp;stn='+id+'">'+name+'</a></td><td>'+humidity+'</td><td>'+t+'</td><td>흐림</td></tr>';
test('KMA column names and row timestamps determine values, zero is preserved and missing is never zero',()=>{
 const b=parseReport(html(row('156','광주','0','-4.2')+row('165','목포','&nbsp;','0')));
 assert.deepEqual(b.rows.map(({station,temp,rh})=>[station,temp,rh]),[['광주',-4.2,0]]);
 assert.equal(b.observedAt,'2026-12-11T18:00:00+09:00');
 assert.equal(new URL(sourceUrl(b.observedAt)).searchParams.get('tm'),'2026.12.11.18:00');
 assert.throws(()=>parseReport(html(row('156','광주','65','3'),'습도','이슬점온도')));
 assert.throws(()=>parseReport(html(row('156','광주','101','3'))));
 assert.throws(()=>parseReport(html(row('156','다른지점','65','3'))));
 assert.equal(koreanHour('2025.02.30.17:00'),null);
});
test('requests the previous hourly report if the newest is not ready and refuses mismatched hours',async()=>{
 const hit=[];const b=await loadKma(async url=>{const t=new URL(url).searchParams.get('tm');hit.push(t);return new Response(html(row('156','광주','75','8')));},Date.parse('2026-12-11T19:06:00+09:00'));
 assert.deepEqual(hit,['2026.12.11.19:00','2026.12.11.18:00']); assert.equal(b.rows[0].temp,8);
 await assert.rejects(loadKma(async()=>new Response('no upstream data',{status:503})));
});
test('verified archive, exact stamp, provider, weather and units survive the keyring handoff',()=>{
 assert.ok(reportValid(archive));assert.equal(availability(archive),'보관된 실제 관측표');
 assert.equal(availability({...archive,mode:'online'},Date.parse(archive.observedAt)+25*3600000),'지난 실제 관측표');
 const input=archive.rows[0],w=badgeReading(input);
 assert.equal(w.source,'kma');assert.equal(w.humidity,input.rh);assert.equal(w.temperature,input.temp+'°C');
 assert.equal(stamp(w.time*1000),w.stamp);assert.equal(w.stationId,input.id);assert.equal(badgeReading({...input,observedAt:'10:00'}),null);
});
