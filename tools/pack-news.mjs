// Usage: node tools/pack-news.mjs directory-of-YYYY-MM-DD-09.html
// KMA city-obs.do, KST. Write only the history to the static site.
import {readFile,writeFile} from 'node:fs/promises';
import {parseReport} from '../classroom/kma-source.mjs';
import {siteOrder,sourceUrl} from '../web/badge/kma/record.mjs';
import {stations,day} from '../web/badge/lab/model.mjs';
import assert from 'node:assert/strict';
const rows=[];
for(let i=0;i<24;i++){
  const date=new Date(Date.UTC(2026,7,17+i)).toISOString().slice(0,10);
  const at=date+'T09:00:00+09:00';
  const report=parseReport(await readFile(process.argv[2]+'/'+date+'-09.html','utf8'));
  assert.equal(report.observedAt,at,sourceUrl(at));
  const readings=Object.fromEntries(siteOrder.map(id=>{
    const obs=report.rows.find(row=>row.id===id);
    assert.ok(obs,sourceUrl(at)+' '+id);
    const pair=[obs.temp,obs.rh];
    if(date===day) assert.deepEqual(pair,stations[id][9]);
    return [id,pair];
  }));
  rows.push({date,readings});
}
const last=rows.pop();
const origin='// KMA city observations, 09:00 KST. See tools/pack-news.mjs.\n';
await writeFile('web/badge/lab/mornings.mjs',origin+'export const mornings=[\n  '+rows.map(r=>JSON.stringify(r)).join(',\n  ')+'\n];\n');
await writeFile('classroom/news-target.mjs',origin+'// '+last.date+' is withheld from the analogue model and from rounds 1–3.\nexport const actuals='+JSON.stringify(Object.fromEntries(siteOrder.map(id=>[id,last.readings[id][0]])))+';\n');
