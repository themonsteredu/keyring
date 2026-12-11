import {el,para,h,btn,summary,face,sheetLink,table,pathway} from './ui.mjs';
import {stamp} from './record.mjs';
const times=['0~7분','7~17분','17~30분','30~45분'];
const box=(label,text,cls='inquiry')=>el('div',{class:cls},el('strong',{},label),para(text));
const success=msg=>para(msg,'success');
const sourceHint=()=>para('학교 운동장에서 직접 측정하려면 그곳에 별도의 온습도계가 필요해요. 이 활동은 기상청 관측소의 장비가 잰 자료를 사용해요.','school-tip');
function readingTable(book,station,choose,selected) {
 const saved=book.rows.find(r=>r.id===station), list=book.rows.slice(0,3);
 if(saved&&!list.some(r=>r.id===station))list[list.length-1]=saved;
 const headline=el('div',{},el('h3',{},'기상청 도시별 관측표'),para(stamp(book.observedAt)+' (한국 시각) · 수업에 사용할 지점 발췌','obs-time'));
 const row=r=>[r.station+' ('+r.id+')',r.temp+'°C',r.rh+'%',...(choose?[btn(r.station+' 선택',()=>choose(r.id),{'aria-pressed':selected===r.id,'data-station':r.id})]:[])];
 return el('div',{class:'record-packet'},headline,table(['관측 지점','기온','습도',...(choose?['기록 선택']:[])],list.map(row),'기상청 관측 원본 표에서 가져온 기온과 습도'),sheetLink(book));
}
export function teacher(s,r) {
 const i=s.stage,materials=[
  ['키링에 뜬 '+r.temp+'°C, 누가 어디서 쟀을까?',
   r.station+' 기상관측소의 기온 센서는 그 지점의 공기 온도를 재고, 습도 센서는 공기의 상대습도를 재요. 키링은 전달받은 두 숫자를 보여줘요.',
   '이 수치를 지금 우리 학교 운동장에 그대로 붙여도 될까요? 그 이유는 무엇일까요?',
   '모둠 화면에서 이 값을 처음 측정한 곳을 고릅니다.'],
  ['여러 관측소의 값은 어떻게 모일까?',
   '기상청은 여러 관측소에서 받은 기온과 습도를 지점별·시각별로 정리해요. 원본 표에서 지점 이름, 관측 시각, 단위를 짚어 주세요.',
   r.station+' 기록을 다른 지역의 기록과 구별하는 두 가지 단서는 무엇일까요?',
   '기상청 표에서 지정된 관측소의 행을 선택하고, 표에 적힌 시각의 의미를 확인합니다.'],
  ['측정한 시간과 받은 시간은 왜 다를까?',
   '학생이 자료 받기를 누르면 웹앱이 수업 서버에 요청해요. 서버는 수업 시작 때 기상청에서 가져온 표에서 한 행을 골라 응답해요. 관측 시각은 처음 장비가 잰 시각 그대로예요.',
   '같은 모둠 기록을 10분 뒤에 열어도 바뀌지 않아야 하는 정보는 무엇일까요?',
   '기온과 습도를 웹앱으로 받고, 관측 시각과 자료가 도착한 시각을 비교합니다.'],
  ['기상청의 한 줄을 키링에 어떻게 담을까?',
   '모둠이 받은 기온과 습도로 키링의 날씨 화면을 만들어요. 저장한 영상에는 그 관측 시점의 숫자가 남아요. 다음 시각의 날씨를 보려면 새 자료가 필요해요.',
   '친구가 “이게 어디 날씨야?”라고 물으면 장소와 시각을 넣어 어떻게 답할까요?',
   '받은 기록을 키링 꾸미기에서 열고, 숫자를 확인한 뒤 영상으로 저장하거나 키링에 보냅니다.']
 ];
 const [title,concept,question,task]=materials[i];
 const left=el('div',{class:'teacher-copy'},para('교사용 설명 · 45분 수업 중 '+times[i],'kicker'),h(title),para(concept),box('함께 생각하기',question),box('지금 학생 활동',task,'student-task'));
 let right=i===1?readingTable(s.report,r.id):i===3?el('div',{},face(r),summary(s.report,r)):el('div',{},summary(s.report,r),pathway(i));
 return el('section',{class:'card kma-grid'},left,right);
}
function extra(r,received) {
 const feedback=para('','muted'),opts=el('div',{class:'activity-choices'});
 for(const [label,ok] of [['그대로 써도 된다',false],['장소와 시각을 고쳐야 한다',true]]) opts.append(btn(label,()=>{
   feedback.textContent=ok?'맞아요. 출처에 맞춰 “'+stamp(r.observedAt)+'에 '+r.station+' 관측소에서 '+r.temp+'°C를 관측했다”라고 고칠 수 있어요.':
   '원본 표의 지점 이름과 관측 시각을 다시 보세요. 앱에서 자료를 열었다고 해서 측정 장소나 시각이 달라지지는 않아요.';
 }));
 return el('details',{class:'ai-prompt'},el('summary',{},'선택 활동 · AI 답변의 근거 따져 보기'),
  para('검토용 예시 문장입니다. “이 값은 우리 학교 운동장에서 '+stamp(received).slice(-5)+'에 직접 잰 기온이다.”'),opts,feedback);
}
export function student(s,stage,r,ui) {
 const me=s.me,b=s.report,root=el('section',{class:'card student-sheet'});
 if(stage===0) {
   root.append(para('학생 활동 01 · 측정한 곳 찾기','kicker'),h('이 기온을 실제로 잰 곳은 어디일까요?'),summary(b,r));
   const opts=el('div',{class:'activity-choices'});
   for(const [id,label] of [['school','우리 학교 운동장'],['station',r.station+' 기상관측소'],['badge','내 키링 안']]) opts.append(btn(label,()=>{
     if(id!=='station') {ui.note(id==='school'?'운동장에 온습도계를 설치한 기록은 없어요. 자료의 관측소 이름을 찾아보세요.':'키링은 받은 기록을 보여줘요. 어떤 관측 장비가 처음 측정했을까요?',true);return;}
     ui.send('identify',{source:id},'관측소를 확인했어요.');
   },{'data-answer':id,disabled:me.identified}));
   root.append(opts,me.identified?success('확인했어요. '+r.station+' 관측소에서 측정한 공기의 기온과 습도예요.'):null,sourceHint());
 } else if(stage===1) {
   if(!me.identified) {root.append(h('측정한 곳부터 확인하세요'),btn('측정한 곳으로',()=>ui.go(0)));return root;}
   const picked=ui.choice.station;
   root.append(para('학생 활동 02 · 관측표 읽기','kicker'),h(r.station+' 관측소의 기록 한 줄을 찾으세요'),
     para('아래는 기상청 원본 표에서 기온과 습도 열을 가져온 거예요. 같은 시각에 장소별로 어떤 값이 기록됐는지 읽어 보세요.'),
     readingTable(b,r.id,id=>{if(me.matched)return;ui.edit('station',id);ui.redraw();if(id!==r.id)ui.note('이번 수업의 지점은 '+r.station+' 관측소예요. 해당 행을 찾아보세요.',true);},me.matched?r.id:picked));
   root.append(el('label',{class:'field',for:'time-meaning'},'표 위에 적힌 '+stamp(b.observedAt).slice(-5)+'는 무엇을 뜻할까요?'));
   const select=el('select',{id:'time-meaning',disabled:me.matched,onchange:e=>ui.edit('meaning',e.target.value)},new Option('시각의 의미 선택',''),new Option('관측소에서 측정한 시각','observed'),new Option('내가 웹앱을 연 시각','opened'));
   select.value=me.matched?'observed':ui.choice.meaning??'';
   root.append(el('div',{class:'activity-choices'},select,btn('읽은 기록 확인',()=>{
     if(ui.choice.station!==r.id||ui.choice.meaning!=='observed'){ui.note('지점 이름과 관측소가 측정한 시각을 다시 확인해 주세요.',true);return;}
     ui.send('read',{station:ui.choice.station,meaning:ui.choice.meaning},'원본에서 지점과 시각을 확인했어요.');
   },{class:'primary',id:'confirm-row',disabled:me.matched})));
   if(me.matched) root.append(success(r.station+' · '+stamp(r.observedAt)+' 관측 · '+r.temp+'°C · 습도 '+r.rh+'%'));
 } else if(stage===2) {
   if(!me.matched){root.append(h('원본에서 관측 기록을 먼저 찾으세요'),btn('관측표 읽기로',()=>ui.go(me.identified?1:0)));return root;}
   root.append(para('학생 활동 03 · 데이터 요청과 응답','kicker'),h('찾은 한 줄을 웹앱으로 받아 보세요'),
     para('요청할 자료는 '+r.station+' 관측소의 '+stamp(r.observedAt)+' 기록이에요. 아래 버튼을 누르면 수업 서버가 보관한 기상청 기록을 받아요.'));
   if(!me.receipt) root.append(btn('기상청 관측 기록 받기',()=>ui.send('receive',{},'관측 기록이 도착했어요.'),{id:'receive',class:'primary'}));
   else {
     const at=ui.arrived||me.receipt.receivedAt;
     root.append(el('div',{class:'receipt'},el('h3',{},'웹앱이 받은 기록'),summary(b,me.receipt.record),
       table(['어떤 시각일까요?','한국 시각'],[['관측소 장비가 측정',stamp(r.observedAt)],
       [ui.arrived?'이 기기의 웹앱에 도착':'수업 서버가 응답',stamp(at,true)]],'관측과 수신 시각')),extra(r,at));
   }
 } else {
   root.append(para('학생 활동 04 · 내 키링 꾸미기','kicker'),h('이 관측 기록을 내 키링에 담아요'));
   if(!me.receipt){root.append(para('키링에 넣을 자료를 먼저 받아 주세요.'),btn('관측 기록 받으러 가기',()=>ui.go(me.matched?2:me.identified?1:0)));return root;}
   root.append(el('div',{class:'sample-pair'},face(me.receipt.record),summary(b,me.receipt.record)),
     para('꾸미기 화면에서도 방금 받은 기온과 습도가 그대로 뜨는지 확인하세요. 배지에 저장한 영상은 이 시점의 기록을 담아요.'),
     el('a',{class:'primary',id:'decorate',href:'/badge/studio/?'+new URLSearchParams({tab:'weather',kma:r.id,at:r.observedAt,...(s.role==='solo'?{solo:s.code}:{class:s.code})})},'이 기록으로 키링 꾸미기'));
 }
 return root;
}
export function progress(s) {
 const n=s.groups.length;
 const rows=s.groups.map(g=>[g.num+'모둠',g.identified?'확인':'대기',g.matched?'확인':'대기',g.received?'받음':'대기']);
 return el('div',{class:'group-status'},para(n+'모둠 참여 · 관측소 확인 '+s.groups.filter(g=>g.identified).length+' · 관측표 읽기 '+s.groups.filter(g=>g.matched).length+' · 기록 받기 '+s.groups.filter(g=>g.received).length,'muted'),
   n?el('details',{},el('summary',{},'모둠별 참여 보기'),table(['모둠','측정한 곳','관측표 읽기','기록 받기'],rows,'모둠별 수업 참여')):null);
}
