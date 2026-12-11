import {sites,siteOrder,koreanHour,readingValid,reportValid,sourceUrl,originPage} from '../web/badge/kma/record.mjs';
const clean=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,'').replace(/&(?:nbsp|#160|#xA0);/gi,' ').trim();
const number=s=>/^-?\d+(?:\.\d+)?$/.test(s)?Number(s):null;
export function parseReport(html) {
  const table=/<table\b[^>]*\bid=["']weather_table["'][^>]*>([\s\S]*?)<\/table>/i.exec(html)?.[1];
  const head=table?.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1];
  const body=table?.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1];
  const header=head&&Array.from(head.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)).at(-1)?.[1];
  if(!header||!body) throw Error('Missing city observation table');
  const cols=Array.from(header.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi),m=>clean(m[1]).replace(/\s/g,''));
  const tc=cols.indexOf('현재기온'),hc=cols.findIndex(k=>/^습도%?$/.test(k)),sc=cols.indexOf('현재일기');
  if(tc<0||hc<0) throw Error('Missing temperature/humidity column');
  const rows=[];
  for(const m of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells=Array.from(m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),x=>x[1]); if(cells.length!==cols.length) continue;
    const href=cells[0].match(/href=["']([^"']+)["']/i)?.[1]; if(!href) continue;
    const url=new URL(href.replace(/&amp;/g,'&'),originPage);
    if(url.origin!==new URL(originPage).origin) continue;
    const id=url.searchParams.get('stn'),station=clean(cells[0]);
    if(!id||!Object.hasOwn(sites,id)||sites[id]!==station) continue;
    const r={id,station,observedAt:koreanHour(url.searchParams.get('tm')),temp:number(clean(cells[tc])),rh:number(clean(cells[hc])),sky:sc<0?'':clean(cells[sc]).slice(0,22)};
    if(readingValid(r)&&!rows.some(x=>x.id===id)) rows.push(r);
  }
  // A page heading can roll over before its rows. Each row's own timed KMA link is authoritative.
  const observedAt=(rows.find(r=>r.id==='156')??rows[0])?.observedAt;
  const result={provider:'KMA-ASOS',observedAt,rows:siteOrder.map(id=>rows.find(r=>r.id===id&&r.observedAt===observedAt)).filter(Boolean)};
  if(!reportValid(result)) throw Error('No complete, timestamped KMA observation');
  return result;
}
function hourAt(ms){const d=new Date(ms+9*3600e3).toISOString().slice(0,13);return d+':00:00+09:00';}
export async function loadHour(at,fetcher=fetch) {
  const response=await fetcher(sourceUrl(at),{headers:{Accept:'text/html'},signal:AbortSignal.timeout(4500)});
  if(!response.ok) throw Error('Hourly source unavailable');
  const html=await response.text();if(html.length>1500000) throw Error('Invalid hourly table');
  const b=parseReport(html);
  if(b.observedAt!==at) throw Error('The source returned a different hour');
  return b;
}
export async function loadKma(fetcher=fetch,now=Date.now(),usable=()=>true) {
  for(const n of [0,1]) {
    try {const b=await loadHour(hourAt(now-n*3600e3),fetcher);if(usable(b))return b;}
    catch { /* Try the previous published hourly table. */ }
  }
  throw Error('KMA did not return an hourly observation');
}
