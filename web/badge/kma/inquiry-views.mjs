import {el,btn,para,h,summary,table,sheetLink,pathway,face} from './ui.mjs';
import {stamp} from './record.mjs';
import {metrics,records,comparison,directionText,packet,parseEntry} from './inquiry-data.mjs';
import {plot} from './inquiry-chart.mjs';
import {student as originalStudent} from './scenes.mjs';
export function selectField(id,label,value,items,change){
 const select=el('select',{id,required:true,onchange:e=>change(e.target.value)},new Option('선택하세요',''),...items.map(([v,text])=>new Option(text,v)));
 select.value=value??'';return el('label',{class:'invest-field',for:id},el('span',{},label),select);
}
export function memoField(id,label,value,change,limit=240,placeholder=''){
 return el('label',{class:'invest-field',for:id},el('span',{},label),el('textarea',{id,rows:2,maxlength:limit,required:true,placeholder,oninput:e=>change(e.target.value)},value??''));
}
function numeric(id,label,value,change,unit){
 const input=el('input',{id,type:'number',step:'any',inputmode:unit==='°C'?'text':'decimal',required:true,autocomplete:'off',oninput:e=>change(e.target.value)});
 input.value=value??'';return el('label',{class:'invest-field',for:id},el('span',{},label),el('span',{class:'with-unit'},input,el('span',{},unit)));
}
function form(action,content){
 const n=el('form',{class:'invest-form',onsubmit:e=>{e.preventDefault();action();}},...content,el('p',{class:'inv-result',role:'alert',hidden:true}));return n;
}
const submit=(id,title)=>el('button',{id,class:'primary',type:'submit'},title);
const group=(...c)=>el('div',{class:'invest-fields'},...c);
const box=(label,text,cl='inquiry')=>el('div',{class:cl},el('strong',{},label),para(text));
const good=text=>para(text,'success');
const dirItems=(a,b,uncertain=false)=>['target','peer','equal',...(uncertain?['unsure']:[])].map(v=>[v,directionText(v,a,b)]);
const metItems=Object.entries(metrics).map(([v,m])=>[v,m.name]);
const read=(ui,key,source,fallback='')=>ui.choice[key]??source??fallback;
const part=(n,text)=>para('학생 탐구 '+n+' · '+text,'kicker');
export function sourceTable(room,a,b) {
 const rows=room.report.rows.filter(r=>r.id===a.id||r.id===b.id);
 return el('section',{class:'source-panel'},el('h3',{},'근거로 쓸 원본 두 줄'),para('기상청 관측 · '+stamp(room.report.observedAt)+' (한국 시각)','obs-time'),
 table(['관측소','지점 번호','기온','습도'],rows.map(r=>[r.station,r.id,r.temp+'°C',r.rh+'%']),'같은 시각 두 관측소의 실제 기상청 기록'),sheetLink(room.report));
}
export function mixedTable(a,b,num){
 const p=packet(a,b,num);
 return el('section',{class:'packet-training'},el('span',{class:'training-tag'},'교육용 오류가 있는 전달본'),
   el('h3',{},a.station+' 키링으로 들어온 데이터'),para('이 전달본에는 다른 관측소의 항목 한 개가 섞였어요. 기상청 원본은 그대로예요. 두 표의 지점 번호를 따라가 보세요.'),
   table(['전달 항목','전달된 값','보낸 지점 번호'],Object.values(p).map(x=>[metrics[x.field].name,x.value+metrics[x.field].unit,x.from]),'수업용 전달본의 항목과 출처'));
}
function planForm(room,ui){
 const {a}=records(room),old=room.me.plan,others=room.report.rows.filter(r=>r.id!==a.id);
 const pick=read(ui,'invPeer',old?.peer),metric=read(ui,'invMetric',old?.metric);
 const b=others.find(r=>r.id===pick);
 const view=el('section',{class:'card student-sheet'},part('01','질문과 예상'),h('어느 두 지점의 날씨를 비교할까요?'),
 para(a.station+' 관측소가 기준이에요. 같은 시각에 다른 관측소와 어떤 차이가 있을지 여러분이 조사할 질문을 정하세요. 예상이 빗나가도 괜찮아요.'));
 if(room.me.finding){view.append(good('처음 예상 · '+directionText(old.prediction,a,records(room).b)),para(old.reason));return view;}
 const hypothetical=read(ui,'invPrediction',old?.prediction),why=read(ui,'invWhy',old?.reason);
 view.append(form(()=>{
   const peer=read(ui,'invPeer',old?.peer),m=read(ui,'invMetric',old?.metric),prediction=read(ui,'invPrediction',old?.prediction),reason=read(ui,'invWhy',old?.reason).trim();
   if(!peer||!m||!prediction||!reason){ui.note('조사할 지점·항목과 처음 생각을 남겨 주세요.',true);return;}
   ui.send('plan',{peer,metric:m,prediction,reason},'첫 예상을 저장했어요. 결과가 달라도 이 예상은 기록에 남아요.');
 },[
   group(selectField('plan-peer','비교할 관측소',pick,others.map(r=>[r.id,r.station+' ('+r.id+')']),v=>{ui.edit('invPeer',v);ui.redraw();}),
   selectField('plan-metric','비교할 항목',metric,metItems,v=>{ui.edit('invMetric',v);ui.redraw();})),
   box('우리 모둠의 조사 질문',b&&metric?'같은 시각, '+a.station+'와 '+b.station+' 중 어느 지점의 '+metrics[metric].name+' 값이 더 높을까?':'비교 지점과 항목을 고르면 모둠의 조사 질문이 완성돼요.','student-task'),
   selectField('plan-prediction','원본 두 줄을 보기 전, 우리의 예상',hypothetical,dirItems(a,b,true),v=>ui.edit('invPrediction',v)),
   memoField('plan-reason','왜 그렇게 예상했나요? 판단하기 어렵다면 더 알고 싶은 정보를 쓰세요.',why,v=>ui.edit('invWhy',v),200),
   submit('submit-plan',old?'예상 다시 제출':'우리 모둠 예상 제출')
 ]));
 if(old)view.append(good('저장한 예상 · '+directionText(old.prediction,a,records(room).b)+' / '+old.reason));
 return view;
}
function findingForm(room,ui){
 const {a,b}=records(room),plan=room.me.plan,f=room.me.finding,m=metrics[plan.metric];
 const view=el('section',{class:'card student-sheet'},part('02','자료 비교와 해석'),h('우리 예상은 관측 기록과 맞았을까요?'),
 box('처음 예상',directionText(plan.prediction,a,b)+' · '+plan.reason,'student-task'),sourceTable(room,a,b));
 const direction=read(ui,'invDirection',f?.direction),gap=read(ui,'invGap',f?.gap),conclusion=read(ui,'invConclusion',f?.conclusion);
 view.append(form(()=>{
   const d=read(ui,'invDirection',f?.direction),g=parseEntry(read(ui,'invGap',f?.gap)),line=read(ui,'invConclusion',f?.conclusion).trim();
   if(g===null||!d||!line){ui.note('원본을 비교한 결과와 그 근거를 적어 주세요.',true);return;}
   ui.send('compare',{peer:plan.peer,metric:plan.metric,direction:d,gap:g,conclusion:line},'비교 결과와 모둠의 해석을 저장했어요.');
 },[
   group(selectField('finding-direction','원본을 비교하니 어느 쪽의 '+m.name+' 값이 높은가요?',direction,dirItems(a,b),v=>ui.edit('invDirection',v)),
     numeric('finding-gap','얼마나 차이 나나요? (큰 값 − 작은 값)',gap,v=>ui.edit('invGap',v),m.gap)),
   para(plan.metric==='rh'?'습도 60%와 65%의 차이는 5%p(퍼센트포인트)예요.':'두 지점의 기온을 같은 단위로 비교해요. 영하의 기온은 음수로 계산해요.','muted'),
   el('details',{class:'ai-prompt'},el('summary',{},'결론을 쓰기 전 생각할 질문'),para('“한 지점의 '+m.name+' 값이 이번에 높으면 일 년 내내 더 높다.” 이 주장을 확인하려면 언제, 어디의 기록을 더 모아야 할까요?')),
   memoField('finding-conclusion','원본이 내 예상을 어떻게 바꿨나요? 이번 관측으로 말할 수 있는 범위까지 써 보세요.',conclusion,v=>ui.edit('invConclusion',v)),
   submit('submit-finding',f?'해석 보완해서 제출':'비교 결과 제출')
 ]));
 if(f){const c=comparison(a,b,plan.metric);view.append(plot(a,b,plan.metric),good(a.station+' '+a[plan.metric]+m.unit+' · '+b.station+' '+b[plan.metric]+m.unit+' → 차이 '+c.gap+m.gap),
   para('모둠 결론 · '+f.conclusion));}
 return view;
}
function auditForm(room,ui){
 const {a,b}=records(room),me=room.me,old=me.proof;
 const view=el('section',{class:'card student-sheet'},part('03','전달 오류 추적'),h('이 전달본을 키링에 그대로 보내도 될까요?'),
 para('목표는 '+a.station+' ('+a.id+')에서 '+stamp(a.observedAt)+'에 잰 두 값을 보내는 거예요. 숫자가 우연히 같아도 출처가 다를 수 있어요.'),
 el('div',{class:'invest-sources'},mixedTable(a,b,me.num),sourceTable(room,a,b)));
 const field=read(ui,'invField',old?.field),src=read(ui,'invSource',old?.from);
 view.append(form(()=>{
   const f=read(ui,'invField',old?.field),from=read(ui,'invSource',old?.from),v=parseEntry(read(ui,'invRepair',old?.value)),why=read(ui,'invEvidence',old?.reason).trim();
   if(!f||!from||v===null||!why){ui.note('섞인 항목과 지점 번호, 원본값, 판단 근거를 적어 주세요.',true);return;}
   ui.send('audit',{field:f,from,value:v,reason:why},'원본과 대조한 수정 기록을 저장했어요.');
 },[
   group(selectField('audit-field','어느 항목의 출처가 어긋났나요?',field,metItems,v=>{ui.edit('invField',v);ui.redraw();}),
     selectField('audit-from','섞여 들어온 값은 어느 지점에서 보냈나요?',src,room.report.rows.map(r=>[r.id,r.id+' · '+r.station]),v=>ui.edit('invSource',v)),
     numeric('audit-value',a.station+' 원본에서 복구할 값',read(ui,'invRepair',old?.value),v=>ui.edit('invRepair',v),metrics[field]?.unit??'')),
   memoField('audit-evidence','어떤 단서로 오류를 찾았나요? 친구가 따라 확인할 수 있게 기록하세요.',read(ui,'invEvidence',old?.reason),v=>ui.edit('invEvidence',v)),
   submit('submit-audit',old?'검증 근거 보완':'수정본 검증하기')
 ]));
 if(old){
   const row=packet(a,b,me.num)[old.field],u=metrics[old.field];view.append(el('div',{class:'success'},el('strong',{},'검증한 수정본 · '+u.name),
    para('전달본 '+row.from+'번 '+row.value+u.unit+' → 기상청 원본 '+a.id+'번 '+a[old.field]+u.unit),para(old.reason)));
   if(!me.receipt)view.append(btn('검증한 기상청 원본 받기',()=>ui.send('receive',{},'공식 관측 기록을 받았어요. 이 기록만 키링에 전달돼요.'),{class:'primary',id:'receive'}));
   else {const r=me.receipt.record;view.append(el('div',{class:'receipt'},el('h3',{},'웹앱이 실제로 받은 기록'),summary(room.report,r),
    table(['과정','한국 시각'],[['관측소에서 측정',stamp(r.observedAt)],[ui.arrived?'이 기기의 웹앱에 도착':'수업 서버가 응답',stamp(ui.arrived||me.receipt.receivedAt,true)]],'관측과 수신 시각')));}
 }
 return view;
}
export function inquiryStudent(s,stage,r,ui){
 if(stage===0)return planForm(s,ui);
 const plan=s.me.plan;
 if(plan && (stage===1||stage===2)){
   const prefix='draft.'+plan.peer+'.'+plan.metric+'.';
   const local=Object.fromEntries(Object.entries(ui.choice).filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k.slice(prefix.length),v]));
   const scoped={...ui,choice:local,edit:(k,v)=>{local[k]=v;ui.edit(prefix+k,v);}};
   if(stage===1)return findingForm(s,scoped);
   if(s.me.finding)return auditForm(s,scoped);
 }
 if(stage===3&&s.me.receipt)return originalStudent(s,stage,r,ui);
 return el('section',{class:'card'},h('앞 단계의 탐구를 먼저 마쳐 주세요'),btn('작성하던 단계로',()=>ui.go(!s.me.plan?0:!s.me.finding?1:2)));
}
const slides=[
 ['0~8분','같은 시각, 다른 지점의 관측값도 같을까?','관측소 장비가 그곳 공기의 기온과 상대습도를 잰다는 점을 짚어 주세요. 기준 지점을 보여 준 뒤, 다른 지점의 수치는 열지 않고 모둠마다 비교할 지점과 항목을 정하게 합니다.','어떤 자료가 더 있으면 내 예상을 점검할 수 있을까요?','관측소와 기온·습도 중 하나를 골라 예상과 이유를 제출합니다.'],
 ['8~20분','원본 두 줄로 예상과 실제를 대조해요','같은 시각의 두 행을 읽고 큰 값에서 작은 값을 빼게 합니다. 습도 값의 차이는 퍼센트포인트(%p)로 나타냅니다. 예상이 빗나간 모둠의 설명도 함께 들어 보세요.','AI가 “이 지점은 늘 상대습도가 더 높다”고 답했다면, 이 두 줄만으로 뒷받침할 수 있을까요? 어떤 자료가 더 필요할까요?','직접 차이를 계산하고, 이 관측으로 말할 수 있는 결론을 한 문장으로 남깁니다.'],
 ['20~33분','숫자가 그럴듯하면 그대로 보내도 될까?','모둠별 교육용 전달본에는 실제 다른 관측소의 항목 한 개가 섞여 있어요. 기상청의 원본 행은 바꾸지 않았습니다. 무엇이 어긋났는지는 모둠이 직접 찾도록 기다려 주세요.','두 지점의 수치가 같아도 자료의 출처가 틀릴 수 있을까요? 어떻게 증명할까요?','전달본과 원본에서 지점 번호를 추적하고, 값을 복구해 근거를 쓴 뒤 원본을 요청합니다.'],
 ['33~45분','우리가 검증한 값으로 키링을 꾸며요','모둠 기록에서 한 팀의 예상과 판단을 띄워 주세요. 친구가 그 근거만 읽고 같은 결론을 확인할 수 있는지 토론한 뒤 키링을 꾸밉니다.','친구가 이 키링의 숫자를 내일 다시 본다면, 관측 장소와 시각을 어떻게 설명할까요?','검증한 관측값을 키링에 담고, 선생님의 추가 질문이 있으면 근거를 보완합니다.']
];
export function inquiryTeacher(s,r){
 const i=s.stage,[time,title,copy,q,activity]=slides[i];
 const left=el('div',{class:'teacher-copy'},para('교사용 설명 · 45분 수업 중 '+time,'kicker'),h(title),para(copy),box('교실에 던질 질문',q),box('지금 모둠 활동',activity,'student-task'));
 const g=s.groups.find(x=>x.plan),other=s.report.rows.find(x=>x.id===g?.plan?.peer)??s.report.rows.find(x=>x.id!==r.id);
 let visual;
 if(i===0)visual=el('div',{},summary(s.report,r),pathway(0));
 else if(i===1)visual=el('div',{},para(g?g.num+'모둠이 고른 지점으로 함께 읽기':'교사용 원본 예시','kicker'),sourceTable(s,r,other));
 else if(i===2)visual=el('div',{},pathway(2),el('details',{class:'ai-prompt'},el('summary',{},'토론용 전달본 펼치기'),mixedTable(r,other,g?.num??1),sheetLink(s.report)));
 else visual=el('div',{},face(r),summary(s.report,r));
 return el('section',{class:'card kma-grid'},left,visual);
}
