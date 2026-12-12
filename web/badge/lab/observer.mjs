import {el} from '../kma/ui.mjs';
import {tag,pill,icon} from '../relay/visuals.mjs';
import {sourceUrl} from '../kma/record.mjs';
import {date,suncheon,hourLabel,getRow,neighbor,distance,visibilityHours,timeGap,placeGap,scanProblem,reviewProblem,observerStep} from './observation.mjs';

const stamp=date.replaceAll('-','.');
const source=h=>sourceUrl(date+'T'+hourLabel(h)+':00+09:00');
const origin=(h,label='기상청 원본')=>el('a',{class:'attribution',href:source(h),target:'_blank',rel:'noopener noreferrer'},label,icon('external',14));
const header=(name,h)=>el('div',{class:'obs-line'},el('b',{class:'display'},name),origin(h,hourLabel(h)+' 원본'));
const subhead=()=>el('div',{class:'obs-line obs-date'},tag('',stamp+'  ·  한국 시각'),tag('','기상청 관측 자료'));
function columns(selectable=false){
  return el('div',{class:'obs-line obs-fields'},selectable?tag('',''):null,...['시각','기온 (°C)','습도 (%)','시정 (km)'].map(s=>tag('',s)));
}
function record(r,attrs){
  const check=!!attrs;
  return el(check?'button':'div',{class:'obs-line obs-row',...attrs},
    check?el('span',{class:'obs-check'},icon('check',15)):null,
    el('b',{},hourLabel(r.h)),tag('',r.t.toFixed(1)),tag('',r.rh),el('b',{class:'km'},distance(r)));
}
export function recordTable({draft,memo,note}={}){
  const interactive=!!draft,selected=new Set(draft?.marked??[]);
  const title=header('순천 관측소',4);
  const table=el('section',{class:'obs-data '+(interactive?'selectable':''),'aria-label':'순천 시간별 기온, 상대습도, 시정'},
    title,subhead(),columns(interactive));
  const rows=suncheon.filter(r=>r.h>=2).map(r=>{
    const chosen=()=>selected.has(r.h);
    const b=record(r,interactive?{type:'button','data-hour':r.h,'aria-pressed':String(chosen()),
      'aria-label':r.h+'시 기온 '+r.t+'도, 습도 '+r.rh+'%, 시정 '+r.km+'km'+(r.atLeast?' 이상':''),
      onclick:()=>{
        if(chosen())selected.delete(r.h);else selected.add(r.h);
        b.setAttribute('aria-pressed',String(chosen()));
        memo({marked:[...selected].sort((a,b)=>a-b),checkedTimes:false,checkedReport:false});
        title.querySelector('a').replaceWith(origin(r.h,hourLabel(r.h)+' 원본'));note();
      }}:null);
    return b;
  });
  table.append(...rows);
  return table;
}
function differenceInput(ctx,id,key,label){
  const input=el('input',{id,type:'number',min:0,step:.1,inputmode:'decimal',autocomplete:'off',placeholder:'?',value:ctx.draft[key]??'',
    oninput:()=>{ctx.memo({[key]:input.value,checkedReport:false});ctx.note();}});
  return el('label',{class:'obs-gap',for:id},tag('',label),input,'km');
}
function warn(ctx,message){
  ctx.note(message,true);
  ctx.status.scrollIntoView({block:'nearest'});
}
function go(ctx,patch){
  ctx.memo(patch);ctx.redraw();
  const title=document.querySelector('#room .activity-card :is(h1,h2)');
  title?.focus({preventScroll:true});
  window.scrollTo(0,0);
}
function title(step,text,detail){
  return el('div',{class:'obs-title'},tag('eyebrow','기상관측원  ·  '+step),el('h1',{tabindex:'-1'},text),el('p',{},detail));
}
export function scan(ctx){
  const {draft}=ctx;
  function submit(){
    const error=scanProblem(draft);
    if(error)return warn(ctx,error);
    go(ctx,{checkedTimes:true,checkedReport:false});
  }
  return [title('시간별 비교','습도 99%가 일곱 번, 보이는 거리도 같았을까요?','시정은 물체를 알아볼 수 있는 거리예요.'),
    recordTable(ctx),
    el('div',{class:'obs-work'},
      el('div',{class:'obs-prompt'},tag('display','시정이 1 km 미만인 시각을 모두 고르세요.'),tag('selection-count','표에서 시간을 눌러 표시하세요.')),
      differenceInput(ctx,'time-diff','timeDiff','02시와 04시의 시정 차이'),
      pill('관측소 비교하기',submit,{id:'check-hours'}))];
}

// Bar lengths use one linear scale. The numeric label stays outside the bar
// so that a 100 metre reading is still readable next to a 14 km reading.
export function comparison(h=4){
  const local=getRow(h),near=neighbor(h);
  const panel=el('section',{class:'obs-data compare-data'},header(hourLabel(h)+' 관측 기록',h),subhead());
  for(const [name,r] of [['순천',local],['보성군',near]]){
    panel.append(el('div',{class:'obs-place'},
      el('div',{class:'obs-line'},el('strong',{class:'display'},name),tag('','기온 '+r.t.toFixed(1)+'°C'),tag('','습도 '+r.rh+'%')),
      el('div',{class:'obs-distance'},tag('','시정'),el('b',{class:'display'},distance(r)+' km')),
      el('div',{class:'obs-ruler','aria-hidden':'true'},el('div',{style:'width:'+r.km/20*100+'%'})),
      el('div',{class:'obs-line ticks','aria-hidden':'true'},...['0','5','10','15','20 km'].map(v=>tag('',v)))));
  }
  if(h===4)panel.append(el('div',{class:'obs-facts'},el('b',{},'순천 습도'),
    tag('','02~08시 정시 7회 모두 99%'),tag('','09시 '+getRow(9).rh+'%')));
  return panel;
}
export function review(ctx){
  const {draft,memo,note}=ctx;
  const verdict=el('select',{id:'sensor-result',onchange:()=>{memo({verdict:verdict.value,checkedReport:false});note();}},
    new Option('장비 상태 판단',''),new Option('정상으로 확정','normal'),new Option('판단 보류 · 추가 확인','check'),new Option('고장으로 확정','fault'));
  verdict.value=draft.verdict??'';
  const message=el('textarea',{id:'handover',rows:2,maxlength:140,placeholder:'어떤 자료를 왜 확인할까요?',oninput:()=>{
    memo({handover:message.value,checkedReport:false});note();
  }},draft.handover??'');
  const submit=()=>{
    const error=reviewProblem(draft);
    if(error)return warn(ctx,error);
    go(ctx,{checkedReport:true,handover:message.value.trim()});
  };
  return [title('지점별 비교','순천 습도계가 멈춘 걸까요?','같은 시각 보성군의 기록과 순천의 09시 습도를 확인하세요.'),
    comparison(),el('div',{class:'obs-work'},
    differenceInput(ctx,'place-diff','placeDiff','두 지점의 시정 차이'),
    el('label',{class:'sr-only',for:'sensor-result'},'순천 습도계 판단'),verdict,
    el('label',{for:'handover',class:'obs-label'},'다음 근무자에게 남길 메모'),message,
    el('details',{class:'obs-tip'},el('summary',{},'어떤 자료를 더 볼 수 있을까?'),
      el('p',{},'한 시간 사이의 변화는 분 단위 기록으로, 장비 문제는 같은 지점의 예비 습도계나 점검 기록으로 확인할 수 있어요.')),
    el('div',{class:'obs-buttons'},el('button',{type:'button',class:'text-link',id:'back-scan',onclick:()=>go(ctx,{checkedTimes:false,checkedReport:false})},icon('back',17),'시간별 표'),
      pill('관측 일지 완성',submit,{id:'file-report'})))];
}
export function findings(){
  return el('div',{class:'obs-result'},
    el('div',{},el('b',{},'시정 1 km 미만'),el('p',{},'순천 '+visibilityHours.map(h=>String(h).padStart(2,'0')).join('·')+'시 정시 기록 '+visibilityHours.length+'건')),
    el('div',{},el('b',{},'같은 습도, 다른 시정'),el('p',{},'습도가 99%였던 02시와 04시의 시정은 9.4 km와 0.1 km로 '+timeGap+' km 차이가 났어요.')),
    el('div',{},el('b',{},'같은 시각, 다른 지점'),el('p',{},'04시 보성군은 14.0 km로 순천보다 '+placeGap+' km 더 멀리 보였어요.')),
    el('div',{},el('b',{},'장비 판단 보류'),el('p',{},'정시 사이에 습도가 달라졌을 수도 있어요. 장비가 정확했는지는 더 확인해야 해요.')));
}
export function report(draft){
  return el('article',{class:'obs-log'},tag('eyebrow','기상관측원  ·  '+stamp+'  ·  순천'),el('h2',{tabindex:'-1'},'관측 일지'),findings(),
    el('div',{class:'handover-copy'},el('b',{},'다음 근무자에게'),el('p',{},draft.handover)),
    el('div',{class:'obs-line'},tag('obs-credits','자료 · 기상청'),origin(2,'02시 원본'),origin(4,'04시 원본'),origin(9,'09시 원본'),
      el('button',{type:'button',class:'text-link',onclick:()=>window.print()},'일지 인쇄')));
}
export function recall(draft){
  if(observerStep(draft)!=='complete')return null;
  return el('details',{class:'obs-recall'},el('summary',{},'순천 관측 일지 보기'),report(draft));
}

// Both the classroom and the direct practice page use the same prompts.
// Judgement and notes stay in this tab like the school's broadcast script.
export function debrief(ctx){
  const actions=el('div',{class:'obs-buttons'},el('button',{type:'button',class:'text-link',id:'edit-report',onclick:()=>go(ctx,{checkedReport:false})},icon('pencil',16),'메모 수정'),
    ctx.room?pill(ctx.row.station+' 관측표 분석',()=>go(ctx,{reportRead:true}),{id:'to-daily'}):
    el('button',{type:'button',class:'action',id:'repeat-case',onclick:ctx.reset},'다시 분석하기'));
  return [el('div',{class:'obs-summary'},report(ctx.draft),
    el('p',{class:'peer-review'},'짝에게 설명해 보세요. 적어 둔 자료가 있다면 무엇을 확인할 수 있을까요?'),actions)];
}
