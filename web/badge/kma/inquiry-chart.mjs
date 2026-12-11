import {el} from './ui.mjs';
import {metrics} from './inquiry-data.mjs';
// Separate rows keep matching values visibly distinct; both markers use the same scale.
export function plot(a,b,field) {
 const u=metrics[field].unit,low=field==='rh'?0:Math.min(0,Math.floor(Math.min(a.temp,b.temp)/5)*5);
 let high=field==='rh'?100:Math.max(0,Math.ceil(Math.max(a.temp,b.temp)/5)*5);if(high===low) high=low+5;
 const rows=[a,b].map(r=>{
   const marker=el('span',{class:'dot-marker','aria-hidden':'true'});marker.style.left=(100*(r[field]-low)/(high-low))+'%';
   return el('div',{class:'dot-row'},el('span',{},r.station),el('div',{class:'dot-track','aria-hidden':'true'},marker),el('strong',{},r[field]+u));
 });
 return el('figure',{class:'pair-plot'},el('figcaption',{},'같은 눈금으로 본 두 지점의 '+metrics[field].name),...rows,
   el('div',{class:'dot-row dot-axis','aria-hidden':'true'},el('span',{}),el('div',{},el('span',{},low+u),el('span',{},high+u)),el('span',{})));
}
