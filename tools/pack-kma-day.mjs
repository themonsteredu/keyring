// Use 00.html through 23.html, or YYYY-MM-DD-HH.html snapshots saved from sourceUrl().
// Check the timestamps in the table rows before producing the lesson's fixed day.
import {readFileSync,existsSync} from 'node:fs';
import {parseReport} from '../classroom/kma-source.mjs';
import {siteOrder} from '../web/badge/kma/record.mjs';
const [date,folder]=process.argv.slice(2);
const stations=Object.fromEntries(siteOrder.map(id=>[id,[]]));
for(let h=0;h<24;h++){
  const hh=String(h).padStart(2,'0');
  const name=folder+'/'+date+'-'+hh+'.html';
  const report=parseReport(readFileSync(existsSync(name)?name:folder+'/'+hh+'.html','utf8'));
  if(report.observedAt!==date+'T'+hh+':00:00+09:00')throw Error('Unexpected KMA hour '+hh);
  for(const id of siteOrder){
    const r=report.rows.find(r=>r.id===id);
    if(!r)throw Error('Missing '+id+' at '+hh);
    stations[id].push([r.temp,r.rh]);
  }
}
console.log('// KMA hourly observations in Korea Standard Time. Each pair is °C and % RH.');
console.log('// https://www.weather.go.kr/w/weather/land/city-obs.do – see tools/pack-kma-day.mjs');
console.log('export const day='+JSON.stringify(date)+';');
console.log('export const stations={');
for(const id of siteOrder)console.log('  '+JSON.stringify(id)+':'+JSON.stringify(stations[id])+',');
console.log('};');
