import {availability,stamp,sourceUrl,badgeReading} from './record.mjs';
import {prepareWeatherDisplay,drawWeatherFace} from '../weather-face.mjs';
export const by=id=>document.getElementById(id);
export function el(tag,attrs={},...kids) {
 const n=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs)) {
   if(v===false||v==null) continue;
   if(k.startsWith('on')) n.addEventListener(k.slice(2),v);else if(k==='class')n.className=v;else n.setAttribute(k,v===true?'':String(v));
 }
 n.append(...kids.filter(x=>x!=null));return n;
}
export const btn=(label,fn,opts={})=>el('button',{type:'button',onclick:fn,...opts},label);
export const para=(s,cl)=>el('p',{class:cl},s);
export const h=(s)=>el('h2',{},s);
export const href=(url,label,cls)=>el('a',{class:cls??'plain-link',href:url,target:'_blank',rel:'noopener noreferrer'},label);
export const labels=['측정한 곳','관측표 읽기','웹앱으로 받기','키링 꾸미기'];
export function sheetLink(b){return href(sourceUrl(b.observedAt),'이 시각의 기상청 원본 표 ↗');}
export function summary(book,r) {
 return el('div',{class:'observation-card'},el('div',{class:'eyeline'},el('span',{class:'tag'},availability(book)),el('span',{},'출처 · 기상청')),
   el('h3',{},r.station+' 관측소'),para('관측 시각 '+stamp(r.observedAt)+' (한국 시각)','obs-time'),
   el('div',{class:'values'},el('div',{},el('span',{},'기온'),el('strong',{},r.temp+'°C')),el('div',{},el('span',{},'습도'),el('strong',{},r.rh+'%'))),
   sheetLink(book));
}
export function face(r) {
 const canvas=el('canvas',{width:200,height:200,'aria-label':r.station+' 관측 기록이 담긴 키링 미리보기'});
 const wrap=el('div',{class:'ring-unit'},el('span',{class:'ring-loop','aria-hidden':'true'}),canvas);
 const draw=()=>drawWeatherFace(canvas,badgeReading(r),0);
 try{draw();}catch{} prepareWeatherDisplay().then(draw).catch(()=>{});return wrap;
}
export function table(head,rows,label) {
 return el('div',{class:'table-wrap'},el('table',{'aria-label':label},el('thead',{},el('tr',{},...head.map(v=>el('th',{scope:'col'},v)))),
 el('tbody',{},...rows.map(c=>el('tr',{},...c.map(v=>el('td',{},v)))))));
}
export function pathway(spot) {
 const parts=[['01','관측소 장비','공기의 기온과 습도를 측정'],['02','기상청 관측표','지점·시각과 함께 기록'],['03','우리 웹앱','선택한 기록 한 줄을 요청'],['04','내 키링','받은 숫자를 화면에 표시']];
 return el('ol',{class:'journey','aria-label':'관측 자료의 이동'},...parts.map(([i,a,b],j)=>el('li',{'aria-current':spot===j?'step':undefined},el('span',{},i),el('div',{},el('strong',{},a),el('small',{},b)))));
}
