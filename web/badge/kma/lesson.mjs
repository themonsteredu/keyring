import {request,saved,save} from './api.mjs';
import {reportValid,sites,isHour} from './record.mjs';
import {by,btn,el,labels} from './ui.mjs';
let teacher,student,progress,inquirySteps,inquiryStudent,inquiryTeacher,teacherPanel,studentQuestions;
async function loadPreviousActivities(){
  const [scenes,steps,views,feedback]=await Promise.all([import('./scenes.mjs'),import('./inquiry-data.mjs'),import('./inquiry-views.mjs'),import('./inquiry-feedback.mjs')]);
  ({teacher,student,progress}=scenes);
  ({inquirySteps}=steps);
  ({inquiryStudent,inquiryTeacher}=views);
  ({teacherPanel,studentQuestions}=feedback);
}
const q=new URLSearchParams(location.search),solo=location.pathname.includes('/solo'),teaching=!solo&&q.get('role')==='teacher';
const initialCode=(q.get('code')??'').trim().toUpperCase();let station=q.get('station')??'156';if(!Object.hasOwn(sites,station))station='156';
const desiredAt=isHour(q.get('at'))?q.get('at'):null;
const kind=solo?'solo':teaching?'teacher':'student';const key=(kind==='student'?'kma.lesson.1.':'kma.lesson.4.')+kind+'.'+(kind==='student'?initialCode:station);
let auth=saved(key,null)??{token:crypto.randomUUID(),code:initialCode},choice=saved(key+'.choice',{}),s,scene=0,busy=false,timer,stay=false,connecting=false;
if(kind!=='student'&&desiredAt&&auth.at&&auth.at!==desiredAt){auth={token:crypto.randomUUID(),code:''};choice={};save(key,auth);save(key+'.choice',choice);}
const stepNames=()=>s?.inquiry?inquirySteps:labels;
const note=(msg,err=false)=>{const feed=by('scene').querySelector('.inv-result');if(feed){feed.textContent=err?msg:'';feed.hidden=!err;}by('action-status').textContent=msg;by('action-status').classList.toggle('error',err);};
const edit=(k,v)=>{choice[k]=v;save(key+'.choice',choice);};
const call=(action,data={})=>request({action,code:auth.code,token:auth.token,
  data:['create','resume','solo','join','state','stage','receive','live'].includes(action)?{...data,channel:'news'}:data});
function unlocked(){if(teaching)return Math.min(3,s.opened+1);return Math.min(s.opened,!s.me.identified?0:!s.me.matched?1:!s.me.receipt?2:3);}
function go(i){
 if(busy||!s||i<0||i>unlocked())return;
 if(teaching&&i!==s.stage){send('stage',{stage:i,from:s.stage},stepNames()[i]+' 단계를 열었어요.');return;}
 scene=i;stay=scene!==s.stage;edit('page',i);note('');render();
}
function stateView(heading,text,retry=false) {
 by('room').hidden=true;by('connection').hidden=false;by('connection-title').textContent=heading;
 by('connection-note').textContent=text;by('retry').hidden=!retry;
}
function stop() {
 clearTimeout(timer);
 stateView('수업이 종료됐어요',teaching?'새 수업을 열면 새로운 관측 기록과 수업코드를 받아요.':'첫 화면에서 새 수업으로 입장할 수 있어요.',teaching);
 by('retry').textContent='새 수업 열기';
}
function accept(next,action='state') {
 if(!reportValid(next.report)||!next.report.rows.some(r=>r.id===next.station))throw Error('기상청 원본 관측 기록을 확인하지 못했어요.');
 if(s&&s.code===next.code&&next.revision<s.revision)return;
 const first=!s, moved=first||next.stage!==s.stage, updated=first||next.revision!==s.revision;
 s=next;if(s.closed){stop();return;}
 if(s.me?.receipt) {
   const received=s.me.receipt,arrivalKey=key+'.arrived.'+s.code;
   if(action==='receive'&&!saved(arrivalKey))save(arrivalKey,new Date().toISOString());
   save('kma.receipt.'+s.code,{...received,mode:s.report.mode,arrived:saved(arrivalKey)});
 }
 if(teaching)scene=s.stage;
 else if(solo){if(first)scene=Math.min(Number(choice.page)||0,unlocked());}
 else if(first||moved&&!stay)scene=Math.min(s.stage,unlocked());
 else if(action!=='state'&&scene<s.stage&&!stay)scene=Math.min(s.stage,unlocked());
 if(moved) {stay=false;note('');}
 if(first||moved||action!=='state')render();else if(updated){if(teaching)groups();else questions();}
}
function toolsForScene(){return {send,edit,go,note,redraw:render,refreshGroups:groups,choice,arrived:saved(key+'.arrived.'+s.code)};}
function questions(){
 let host=by('teacher-questions');
 if(!host){host=document.createElement('section');host.id='teacher-questions';host.className='card student-questions';by('pacing').parentElement.after(host);}
 if(s.inquiry&&!teaching&&!solo)studentQuestions(host,s,toolsForScene());else host.hidden=true;
}
function groups() {
 if(!teaching)return;
 if(s.inquiry){teacherPanel(by('groups'),s,toolsForScene());return;}
 const oldOpen=by('groups').querySelector('details')?.open;
 by('groups').replaceChildren(progress(s));
 if(oldOpen&&by('groups').querySelector('details'))by('groups').querySelector('details').open=true;
}
function render() {
 if(!s||s.closed)return;
 by('connection').hidden=true;by('room').hidden=false;
 const r=s.report.rows.find(v=>v.id===s.station);
 by('role-label').textContent=teaching?'교사용 설명':solo?'개인 탐구':'모둠 활동';
 by('identity').textContent=(teaching?'교사용 설명':solo?'혼자 탐구하기':s.me.num+'모둠 활동')+' · '+r.station+' 관측소';
 by('code-tag').hidden=solo;by('room-code').textContent=s.code;by('copy-link').hidden=!teaching;by('close-class').hidden=!teaching;
 by('stage-nav').replaceChildren(...stepNames().map((name,i)=>btn(name,()=>go(i),{'aria-current':i===scene?'step':undefined,disabled:i>unlocked(),'data-step':i})));
 const ui=toolsForScene();
 by('scene').replaceChildren(teaching?(s.inquiry?inquiryTeacher(s,r):teacher(s,r)):(s.inquiry?inquiryStudent(s,scene,r,ui):student(s,scene,r,ui)));groups();questions();
 const pace=by('pacing');pace.replaceChildren();
 if(scene>0)pace.append(btn('이전 단계',()=>go(scene-1)));
 if(scene<3){
   if(teaching||scene<unlocked())pace.append(btn((teaching?'다음 단계 열기 · ':'다음 · ')+stepNames()[scene+1],()=>go(scene+1),{id:'next-stage',class:'primary'}));
   else if(!solo&&((scene===0&&s.me.identified)||(scene===1&&s.me.matched)||(scene===2&&s.me.receipt)))pace.append(el('span',{class:'muted'},'선생님이 다음 단계를 열면 이어집니다.'));
 }else if(solo)pace.append(btn('다른 관측소로 다시 하기',()=>{save(key,null);save(key+'.choice',{});location.assign('/badge/');},{class:'secondary'}));
}
function schedule(){
 clearTimeout(timer);if(!solo&&!document.hidden&&s&&!s.closed)timer=setTimeout(poll,teaching?3000:4000);
}
async function poll(){
 if(!s||busy||connecting||s.closed){schedule();return;}
 try{accept(await call('state'));by('sync-state').textContent='';}
 catch(e){if(['CLOSED','NO_ROOM','AUTH'].includes(e.kind)){clearTimeout(timer);s=null;stateView('수업 연결을 확인하세요',e.message,true);}
 else by('sync-state').textContent='수업 연결을 다시 확인하고 있어요. 작성한 선택은 이 탭에 남아 있어요.';}
 finally{schedule();}
}
async function send(action,data,msg) {
 if(busy||!s||s.closed)return;busy=true;clearTimeout(timer);by('room').setAttribute('aria-busy','true');note('요청 중…');
 try{accept(await call(action,data),action);if(!s.closed)note(msg);return true;}
 catch(e){note(e.message,true);if(e.kind==='CLOSED'){s.closed=true;stop();}return false;}
 finally{busy=false;by('room').removeAttribute('aria-busy');schedule();}
}
async function connect(pin){
 if(teaching&&!pin){
   const {teacherEntry}=await import('../lab/access.mjs');
   teacherEntry(connect);
   return;
 }
 if(connecting)return;
 if(!solo&&!teaching&&!/^[0-9A-F]{7}$/.test(initialCode)){stateView('수업코드를 확인해 주세요','첫 화면에서 전자칠판의 7자리를 입력하세요.');return;}
 connecting=true;by('retry').hidden=true;save(key,auth);
 by('connection-title').textContent='날씨 기록을 불러오고 있어요';
 by('connection-note').textContent='';
 try{
   const action=auth.code&&kind!=='student'?(teaching?'resume':'state'):solo?'solo':teaching?'create':'join';
   const result=await call(action,{station,at:desiredAt,activity:'lab24',broadcast:q.get('mode')!=='lab',...(teaching?{pin}:{})});
   if(!reportValid(result.report)||!result.report.rows.some(r=>r.id===result.station))throw Error('기상청 원본 관측 기록을 확인하지 못했어요.');
   auth.code=result.code;auth.at=result.report.observedAt;save(key,auth);
   if(['lab24','relay'].includes(result.report?.activity)){
     const {mount}=await import('../relay/lesson.mjs');
     const lab=result.report.activity==='lab24'
       ?teaching?await import('../lab/teacher.mjs'):await import('../lab/student.mjs')
       :null;
     mount(result,{call,key,lab});
     return;
   }
   await loadPreviousActivities();
   document.body.classList.remove('connecting');
   accept(result,action);schedule();
 }catch(e){
   if((solo||teaching)&&['CLOSED','NO_ROOM','AUTH'].includes(e.kind)){auth={token:crypto.randomUUID(),code:''};save(key,auth);choice={};save(key+'.choice',{});}
   if(teaching){
     const {teacherEntry}=await import('../lab/access.mjs');
     teacherEntry(connect,e.message);return;
   }
   stateView('수업에 연결할 수 없어요',e.message,true);
 }finally{connecting=false;}
}
by('retry').onclick=()=>{if(s?.closed){s=null;auth={token:crypto.randomUUID(),code:''};choice={};save(key,auth);save(key+'.choice',choice);}connect();};
by('copy-link').onclick=async()=>{const url=new URL('/badge/classroom/?code='+s.code,location.origin);try{await navigator.clipboard.writeText(String(url));note('학생 입장 링크를 복사했어요.');}catch{note(String(url));}};
by('close-class').onclick=()=>{if(confirm('이 수업을 종료할까요?'))send('close',{},'수업을 종료했어요.');};
document.addEventListener('visibilitychange',()=>document.hidden?clearTimeout(timer):(!solo&&s&&!s.closed&&poll()));
window.addEventListener('pagehide',()=>clearTimeout(timer));window.addEventListener('pageshow',e=>{if(e.persisted&&!solo&&s&&!s.closed)poll();});
connect();
