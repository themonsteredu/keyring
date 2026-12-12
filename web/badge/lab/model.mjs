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

// Compare only the 24 on-the-hour readings. These are not the daily extrema
// of the continuously sampled series. Keep subtraction exact at 0.1 °C.
export function spread(data){
  const {low,high}=extremes(data);
  return Math.round((high-low)*10)/10;
}
export function peakHours(data){
  const {high}=extremes(data);
  return data.flatMap(([t],i)=>t===high?[i]:[]);
}
// Check only the evidence that the exercise asks for. The teacher and the
// class discuss wording and interpretation. This is not a language grader.
export function storyProblem(data,{low,high,gap,scope,script}){
  if(!rangeMatches(data,low,high))return 'RANGE';
  if(gap!==spread(data))return 'DIFFERENCE';
  if(scope!=='observed')return 'SCOPE';
  if(typeof script!=='string'||script.trim().length<10||script.length>160||!/[가-힣]/u.test(script))return 'SCRIPT';
  const line=script.normalize('NFKC').replace(/\s+/g,'');
  const temps=[...line.matchAll(/(\d+(?:\.\d+)?)(?:도|°)/g)].map(m=>Number(m[1]));
  if(!temps.includes(data[high][0]))return 'DEGREE';
  const times=[...line.matchAll(/(오전|오후)?(\d{1,2})(?:시|:00)/g)].map(([,side,h])=>side?Number(h)%12+(side==='오후'?12:0):Number(h));
  if(!peakHours(data).some(h=>times.includes(h)))return 'TIME';
  return null;
}
export const feedback={
  RANGE:'기온 그래프에서 가장 낮은 점과 가장 높은 점을 찾아보세요.',
  DIFFERENCE:'선택한 두 기온 중 큰 값에서 작은 값을 빼 보세요.',
  SCOPE:'표의 날짜를 보세요. 다음 날에 대한 예측 자료도 있나요?',
  SCRIPT:'직접 쓴 문장에 최고 기온과 시각을 넣어 주세요. (10~160자)',
  DEGREE:'가장 높았던 기온을 숫자와 단위로 적어 주세요. 자료 버튼을 써도 돼요.',
  TIME:'기온이 가장 높았던 시각을 숫자로 적어 주세요. 자료 버튼을 써도 돼요.'
};
