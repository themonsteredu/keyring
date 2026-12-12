import {el} from '../kma/ui.mjs';
import {stamp,badgeReading,sourceUrl} from '../kma/record.mjs';
import {prepareWeatherDisplay,drawWeatherFace} from '../weather-face.mjs';

const paths={
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-4 0h8',
  forecast:'M5 19a4 4 0 0 1 0-8 6 6 0 0 1 11.6-1 4.5 4.5 0 1 1 1 9ZM16 5l1-2m2 5 2-1M12 3V2',

  mark:'M7 6.5V5a5 5 0 0 1 10 0v1.5 M5.5 7h13a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3 M8 13h.2m7.6 0h.2 M9 16.5q3 3 6 0',
  arrow:'M4 12h16m-6.5-6.5L20 12l-6.5 6.5',
  back:'M20 12H4m6.5-6.5L4 12l6.5 6.5',
  pin:'M12 22S4.5 15 4.5 9.5a7.5 7.5 0 1 1 15 0C19.5 15 12 22 12 22ZM14.6 9.5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Z',
  pencil:'m15 4 5 5 M3 21l5.3-1.2L21 7.1a1.7 1.7 0 0 0 0-2.4l-1.7-1.8a1.7 1.7 0 0 0-2.4 0L4.1 15.7Z',
  copy:'M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM3 16V4a2 2 0 0 1 2-2h10',
  board:'M2 3h20v13H2ZM12 16v5m-5 0h10M6 12l4-4 3 2 4-4',
  time:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0ZM12 6v6l3.5 2',
  down:'m6 9 6 6 6-6', external:'M6 18 18 6M7 6h11v11',
  drop:'M12 2C10.5 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5.5-9-7-13ZM9 15a3 3 0 0 0 3 3',
  temp:'M9 14V5a3 3 0 1 1 6 0v9a4.8 4.8 0 1 1-6 0Zm3-5v8m6-12h2m-2 4h2',
  check:'m4 12 5 5 11-11',refresh:'M3 4v6h6M4 10a8.5 8.5 0 1 1 1 7',
  station:'M12 9v12m-5 0h10m-9-8a6.6 6.6 0 0 1 0-9m8 0a6.6 6.6 0 0 1 0 9M5 16a10 10 0 0 1 0-14m14 0a10 10 0 0 1 0 14M13.2 8a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0Z',
  server:'M4 3h16v7H4ZM4 14h16v7H4ZM8 6.5h.1M8 17.5h.1M12 6.5h4m-4 11h4',
  app:'M3 4h18v16H3ZM3 9h18M7 6.5h.1M8 13h3m-3 3h8',
  play:'M8 5v14l11-7Z',chev:'m9 6 6 6-6 6',people:'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21a8 8 0 0 1 16 0M18 5a4 4 0 0 1 0 7m1 3a7 7 0 0 1 3 6'
};
export function icon(name,size=19){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':name==='mark'?1.9:1.85,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,String(v));
  const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',paths[name]);svg.append(shape);return svg;
}
export function careerBrand(){
  return el('a',{class:'word',href:'/badge/'},el('span',{class:'brand-tile'},icon('forecast',23)),'기상 뉴스룸');
}
export function brand(){
  return el('a',{class:'word',href:'/badge/'},el('span',{class:'brand-tile'},icon('mark',23)),'키링 스튜디오');
}
export function source(book,label='기상청 원본'){
  return el('a',{class:'attribution',href:sourceUrl(book.observedAt),target:'_blank',rel:'noopener noreferrer'},label,icon('external',14));
}
export function shortStamp(r) {
  const k=stamp(r.observedAt);return k.slice(0,10)+'  '+k.slice(-5);
}
export function badge(r,blank=false){
  const canvas=el('canvas',{width:440,height:440,'aria-label':blank?'빈 날씨 키링':r.station+' '+r.temp+'도, 습도 '+r.rh+'%'});
  const screen=el('div',{class:'glass'},canvas);
  const unit=el('div',{class:'keyring'},el('div',{class:'fastener','aria-hidden':'true'},el('i',{}),el('b',{}),el('span',{})),el('div',{class:'shell'},screen));
  const data=badgeReading(r);
  const paint=()=>drawWeatherFace(canvas,data,0,{hideValues:blank});
  paint();
  prepareWeatherDisplay().then(paint).catch(()=>{
    if(!blank)screen.append(el('strong',{class:'ring-alt'},r.temp+'°C　'+r.rh+'%'));
  });
  return unit;
}
export function studioURL(room){
  const r=room.role==='teacher'?room.report.rows.find(row=>row.id===room.station):room.me.receipt.record;
  return '/badge/studio/?'+new URLSearchParams({tab:'weather',kma:r.id,at:r.observedAt,
    [room.role==='solo'?'solo':'class']:room.code,via:'relay'});
}
export function tag(className,text){return el('span',{class:className},text);}
export function pill(label,fn,attrs={}) {
  return el('button',{class:'action',type:'button',onclick:fn,...attrs},label,icon('arrow'));
}
