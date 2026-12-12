export const originPage='https://www.weather.go.kr/w/weather/land/city-obs.do';
export const sites=Object.freeze({'156':'광주','165':'목포','168':'여수','174':'순천','159':'부산','108':'서울','184':'제주'});
export const siteOrder=['156','165','168','174','108','159','184'];
export function koreanHour(v) {
  const m=/^(\d{4})\.(\d{1,2})\.(\d{1,2})\.(\d{1,2}):00$/.exec(v??'');
  if(!m) return null;
  const [month,day,hour]=m.slice(2).map(x=>x.padStart(2,'0'));
  const iso=m[1]+'-'+month+'-'+day+'T'+hour+':00:00+09:00';
  const ms=Date.parse(iso);
  if(!Number.isFinite(ms) || new Date(ms+9*3600e3).toISOString().slice(0,13)!==iso.slice(0,13)) return null;
  return iso;
}
export function isHour(v) {
  return typeof v==='string' && /^\d{4}-\d\d-\d\dT\d\d:00:00\+09:00$/.test(v) &&
    koreanHour(v.slice(0,13).replace(/[-T]/g,'.')+':00')===v;
}
export function sourceUrl(at) {
  if(!isHour(at)) return originPage;
  const params=new URLSearchParams({tm:at.slice(0,13).replace(/[-T]/g,'.')+':00',type:'t99',mode:'0',stn:'0'});
  return originPage+'?'+params;
}
export function readingValid(r) {
  return !!r && typeof r.id==='string' && Object.hasOwn(sites,r.id) && sites[r.id]===r.station && isHour(r.observedAt) &&
    Number.isFinite(r.temp) && r.temp>=-80 && r.temp<=65 && Number.isInteger(r.rh) && r.rh>=0 && r.rh<=100;
}
export function reportValid(b) {
  return b?.provider==='KMA-ASOS' && Array.isArray(b.rows) && b.rows.length>0 && b.rows.length<=siteOrder.length &&
    b.rows.every(r=>readingValid(r)&&r.observedAt===b.observedAt) && new Set(b.rows.map(r=>r.id)).size===b.rows.length;
}
export function stamp(value,seconds=false) {
  const d=new Date(value); if(!Number.isFinite(d.getTime())) return '시각 없음';
  const k=new Date(d.getTime()+9*3600e3).toISOString();
  return k.slice(0,10).replaceAll('-','.')+' '+k.slice(11,seconds?19:16);
}
export function availability(book,now=Date.now()) {
  if(book.mode==='pinned') return '수업에서 고른 실제 관측표';
  if(book.mode==='archive') return '보관된 실제 관측표';
  const age=now-Date.parse(book.observedAt);
  return age<0 || age>2*3600e3 ? '지난 실제 관측표' : '최근 기상청 관측표';
}
export function badgeReading(r) {
  if(!readingValid(r)) return null;
  const w=r.sky??'', hour=Number(r.observedAt.slice(11,13)), day=hour>=7 && hour<18;
  const kind=!w?'reading':/천둥|번개/.test(w)?'storm':/눈/.test(w)?'snow':/비|소나기|이슬비/.test(w)?'rain':
    /안개|박무|연무/.test(w)?'fog':/맑/.test(w)?(day?'sun':'moon'):/구름조금|구름 조금/.test(w)?'partly':'cloud';
  return {source:'kma',city:r.station+' 관측소',label:w||'관측 기록',kind,isDay:day,temperature:r.temp+'°C',humidity:r.rh,
    time:Date.parse(r.observedAt)/1000,stamp:stamp(r.observedAt),stationId:r.id,observedAt:r.observedAt,sourceUrl:sourceUrl(r.observedAt)};
}
