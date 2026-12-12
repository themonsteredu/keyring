import {stations,day} from './day.mjs';
export {stations,day};
export const hh=h=>String(h).padStart(2,'0')+':00';
export const when=h=>day+'T'+hh(h)+':00+09:00';
export function extremes(data){
  const temps=data.map(([t])=>t);
  return {low:Math.min(...temps),high:Math.max(...temps)};
}
export function rangeMatches(data,low,high){
  const e=extremes(data);
  return Number.isInteger(low)&&Number.isInteger(high)&&data[low]?.[0]===e.low&&data[high]?.[0]===e.high;
}
export function hours(data,cut){return data.filter(([t])=>t>=cut).length;}
export function meetsGoal(data,cut){
  const n=hours(data,cut);return Number.isFinite(cut)&&n>=4&&n<=7;
}
export function defaults(data,hot=28) {
  return {hot,cool:Math.round(extremes(data).low+1.5),wet:Math.round(Math.max(...data.map(p=>p[1]))-5),
    first:'temp',faces:{hot:'angry',cool:'sleepy',wet:'sad',normal:'happy'}};
}
export function active([temp,rh],rules){
  if(rules.first==='wet'&&rh>=rules.wet)return 'wet';
  if(temp>=rules.hot)return 'hot';
  if(temp<=rules.cool)return 'cool';
  return rh>=rules.wet?'wet':'normal';
}
export const outcomes=(data,rules)=>data.map(record=>rules.faces[active(record,rules)]);
export const transitions=items=>items.filter((v,i)=>i>0&&v!==items[i-1]).length;
// The badge plays a prerecorded timeline at 8 fps. Round cumulative boundaries
// so the day always occupies exactly 160 frames, even for a single-hour run.
export function compile(data,rules){
  const values=outcomes(data,rules),blocks=[];
  let start=0;
  for(let i=1;i<=values.length;i++){
    if(values[i]===values[i-1])continue;
    const end=Math.round(160*i/values.length);
    blocks.push({type:'emotion',value:values[i-1]},{type:'wait',seconds:Math.round((end-start)*10/8)/10});
    start=end;
  }
  return blocks;
}
