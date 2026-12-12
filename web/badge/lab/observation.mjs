import {date,suncheon,boseong} from './observer-data.mjs';
export {date,suncheon,boseong};

export const hourLabel=h=>String(h).padStart(2,'0')+':00';
export const getRow=h=>suncheon.find(r=>r.h===h);
export const neighbor=h=>boseong.find(r=>r.h===h);
export const distance=r=>r.km.toFixed(1)+(r.atLeast?' 이상':'');
export const visibilityHours=suncheon.filter(r=>!r.atLeast&&r.km<1).map(r=>r.h);
export function difference(a,b){
  // A lower bound such as "20 km or more" cannot be used for exact subtraction.
  if(!a||!b||a.atLeast||b.atLeast)return null;
  return Math.abs(Math.round(a.km*10)-Math.round(b.km*10))/10;
}
export const timeGap=difference(getRow(2),getRow(4));
export const placeGap=difference(getRow(4),neighbor(4));

export function scanProblem({marked=[],timeDiff}){
  if(!marked.length)return '시정이 1 km보다 짧은 시각을 표에서 모두 골라 보세요.';
  if(marked.some(h=>!visibilityHours.includes(h)))return '고른 행의 시정을 다시 읽어 보세요. 1 km 이상인 행이 섞여 있어요.';
  if(!visibilityHours.every(h=>marked.includes(h)))return '시정이 1 km 미만인 시각이 더 있어요. 소수점도 살펴보세요.';
  if(Number(timeDiff)!==timeGap)return '02시와 04시의 시정 중 큰 값에서 작은 값을 빼 보세요.';
  return '';
}
export function reviewProblem({placeDiff,verdict,handover}){
  if(Number(placeDiff)!==placeGap)return '04시 두 관측소의 시정 차이를 km로 계산해 보세요.';
  if(!verdict)return '현재 자료로 판단할 수 있는 범위를 골라 보세요.';
  if(verdict==='fault')return '09시에는 습도가 달라졌어요. 반복된 값만으로 고장을 확정할 수 있을까요?';
  if(verdict==='normal')return '09시 값이 바뀌어도 앞선 측정이 정확했는지는 별도로 확인해야 해요.';
  if(verdict!=='check')return '장비 상태를 확정할 근거가 충분한가요?';
  if(typeof handover!=='string'||handover.trim().length<10||handover.length>140||!/[가-힣a-zA-Z]/u.test(handover))
    return '더 확인할 자료와 그 이유를 한 문장으로 적어 주세요. (10~140자)';
  return '';
}
export function observerStep(draft){
  if(!draft.checkedTimes||scanProblem(draft))return 'scan';
  if(!draft.checkedReport||reviewProblem(draft))return 'review';
  return 'complete';
}
