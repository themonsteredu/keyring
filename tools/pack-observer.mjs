// Supply the original hourly KMA city tables from sourceUrl(when(hour)).
// Limit flags are part of the published observation, never exact distances.
import {readFileSync,existsSync} from 'node:fs';
import {day,stations,when} from '../web/badge/lab/model.mjs';
import {koreanHour,originPage} from '../web/badge/kma/record.mjs';
const dir=process.argv[2];
const clean=html=>html.replace(/<[^>]*>/g,'').replace(/&nbsp;|\s+/g,'');
function collect(html,h,id,name){
  const table=html.match(/<table\b[^>]*id="weather_table"[^>]*>([\s\S]*?)<\/table>/i)?.[1];
  if(!table)throw Error('Missing KMA city table');
  const cols=Array.from(table.match(/<thead>([\s\S]*?)<\/thead>/i)[1].split(/<tr\b[^>]*>/i).at(-1)
    .matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi),m=>clean(m[1]));
  for(const tr of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const cells=Array.from(tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),m=>m[1]);
    if(!cells.length||clean(cells[0])!==name)continue;
    const href=cells[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;','&');
    const url=new URL(href,originPage);
    if(url.origin!==new URL(originPage).origin||url.searchParams.get('stn')!==id||
      koreanHour(url.searchParams.get('tm'))!==when(h)||cells.length!==cols.length)throw Error('Wrong station or time');
    const get=k=>clean(cells[cols.indexOf(k)]||'');
    const t=get('현재기온'),rh=get('습도%'),v=/^(\d+(?:\.\d+)?)(이상)?$/.exec(get('시정km'));
    if(!v||!/^\d+(\.\d+)?$/.test(t)||!/^\d+$/.test(rh)||+rh>100)throw Error('Missing quantity');
    if(stations[id]&&(stations[id][h][0]!==+t||stations[id][h][1]!==+rh))throw Error('Inconsistent with daily data');
    return {h,t:+t,rh:+rh,km:+v[1],...(v[2]?{atLeast:true}:{})};
  }
  throw Error('Missing station '+name);
}
const records={순천:[],보성군:[]};
for(let h=1;h<=9;h++){
  const hh=String(h).padStart(2,'0'),path=dir+'/'+day+'-'+hh+'.html';
  const html=readFileSync(existsSync(path)?path:dir+'/'+hh+'.html','utf8');
  records.순천.push(collect(html,h,'174','순천'));
  if(h===1||h===4)records.보성군.push(collect(html,h,'258','보성군'));
}
console.log('// KMA city observation tables, '+day+' KST. Rebuild with tools/pack-observer.mjs.');
console.log('export const date='+JSON.stringify(day)+';');
for(const [k,data] of Object.entries(records))
  console.log('export const '+(k==='순천'?'suncheon':'boseong')+'=[\n'+data.map(r=>'  '+JSON.stringify(r)).join(',\n')+'\n];');
