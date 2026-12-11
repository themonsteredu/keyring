export const inquirySteps=['예상 세우기','관측 비교','전달 오류 검증','키링 꾸미기'];
export const metrics={temp:{name:'기온',unit:'°C',gap:'°C'},rh:{name:'습도',unit:'%',gap:'%p'}};
export function records(room,plan=room.me?.plan){
  const a=room.report.rows.find(r=>r.id===room.station),b=room.report.rows.find(r=>r.id===plan?.peer);
  return {a,b};
}
export function comparison(a,b,metric){
  const n=Math.round(a[metric]*10)-Math.round(b[metric]*10);
  return {direction:n===0?'equal':n>0?'target':'peer',gap:Math.abs(n)/10};
}
export function directionText(key,a,b){
  return ({target:a.station+' 쪽이 높음',peer:(b?.station??'비교 지점')+' 쪽이 높음',equal:'두 값이 같음',unsure:'자료를 보고 판단'})[key]??'—';
}
export function packet(a,b,num){
  const mixed=(num+Number(a.id))%2===1?'rh':'temp';
  return Object.fromEntries(Object.keys(metrics).map(field=>{const source=field===mixed?b:a;
    return [field,{field,value:source[field],from:source.id}];
  }));
}
export function parseEntry(v){
  const raw=String(v??'').trim().replace('−','-');
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw))return null;
  const n=Number(raw);return Number.isFinite(n)?n:null;
}
