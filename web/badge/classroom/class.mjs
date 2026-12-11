import {button,classMap,node,stageNames} from './views.mjs';
import {teacherScene} from './teacher.mjs';
import {studentScene,peerEvidence,sourceOptions} from './student.mjs';

const endpoint='https://vypnobpmyadtcvxhtagn.supabase.co/functions/v1/keyring-weather-class';
const el=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const teaching=params.get('role')==='teacher';
const inputCode=(params.get('code')??'').trim().toUpperCase();
const sessionKey='keyring-class-v1.'+(teaching?'teacher':'student.'+inputCode);
let session=read(sessionKey,{token:crypto.randomUUID(),code:teaching?'':inputCode});
let draft=read(sessionKey+'.work',{});
let room, stage=0, mapOnly=false, selected='', busy=false, timer, failures=0, connecting=false;
let pinned=false;

function read(key,fallback) {
  try {return JSON.parse(sessionStorage.getItem(key))??fallback;} catch {return fallback;}
}
function write(key,value) {
  try {sessionStorage.setItem(key,JSON.stringify(value));} catch { /* The current tab still works in memory. */ }
}
function note(message,error=false) {
  el('action-status').textContent=message;el('action-status').classList.toggle('error',error);
}
function edit(key,value) {draft[key]=value;write(sessionKey+'.work',draft);}
function go(next) {
  if (!room || next<0 || next>room.opened) return;
  stage=next;pinned=stage!==room.stage;note('');draw();
}
function map() {
  return classMap(room.teams,selected,id=>{selected=id;if(teaching) draw();else liveWidgets();});
}
function setSourceOptions() {
  const select=el('source-team');
  if (!select) return;
  const options=sourceOptions(room), signature=JSON.stringify(options);
  if (select.dataset.options===signature) return;
  const preferred=String(draft.source??select.value);
  select.replaceChildren(...options.map(([v,label])=>new Option(label,String(v))));
  if (options.some(([v])=>String(v)===preferred)) select.value=preferred;
  select.dataset.options=signature;
}
function liveWidgets() {
  const sent=room.teams.filter(t=>t.sentAt).length;
  el('room-count').textContent=room.teams.length+'모둠 참여 · '+sent+'건 수집';
  el('live-map')?.replaceChildren(map());
  if (el('peer-evidence')) el('peer-evidence').replaceChildren(peerEvidence(room));
  setSourceOptions();
}
function draw() {
  if (!room || room.closed) return;
  const teachersStage=room.stage;
  el('room-code').textContent=room.code;
  el('identity').textContent=teaching?'교사용 설명 화면':room.me.num+'모둠 · '+room.me.sensor.name+' 관측소';
  el('teacher-views').hidden=!teaching;
  el('map-tab').setAttribute('aria-pressed',String(mapOnly));
  el('explain-tab').setAttribute('aria-pressed',String(!mapOnly));
  el('copy-link').hidden=!teaching;el('close-class').hidden=!teaching;
  const steps=stageNames.map((label,i)=>{
    const action=()=>teaching?setStage(i):go(i);
    return button(label,action,{'aria-current':(teaching?teachersStage:stage)===i?'step':undefined,
      disabled:i>(teaching?Math.min(4,room.opened+1):room.opened), 'data-step':i});
  });
  el('stage-nav').replaceChildren(...steps);
  const view=teaching?teacherScene(room,mapOnly,map):
    studentScene(room,stage,draft,{submit,edit,go,note,redraw:draw});
  el('scene').replaceChildren(view);
  const controls=el('pacing');controls.replaceChildren();
  if(teaching) {
    if(teachersStage>0) controls.append(button('이전 장면',()=>setStage(teachersStage-1)));
    if(teachersStage<4) controls.append(button('다음 장면 열기 · '+stageNames[teachersStage+1],()=>setStage(teachersStage+1),{class:'primary',id:'next-stage'}));
  } else {
    if(stage>0) controls.append(button('이전 장면',()=>go(stage-1)));
    if(stage<room.opened) controls.append(button('다음 장면 · '+stageNames[stage+1],()=>go(stage+1),{class:'secondary'}));
    else if(stage<4) controls.append(node('span',{class:'muted'},'선생님이 다음 장면을 열면 이어집니다.'));
  }
  liveWidgets();
}
function showConnection(heading,message,retry=false) {
  el('room').hidden=true;el('connection').hidden=false;
  el('connection-title').textContent=heading;el('connection-note').textContent=message;el('retry').hidden=!retry;
}
function ended() {
  clearTimeout(timer);
  showConnection('수업이 종료됐어요',teaching?'다음 수업에는 새 수업코드를 사용할 수 있어요.':'첫 화면에서 새 수업코드로 참여할 수 있어요.',teaching);
  if(teaching) el('retry').textContent='새 수업 열기';
}
function accept(next,ownAction=false) {
  if(room && next.code===room.code && next.revision<room.revision) return;
  const initial=!room,stageChanged=initial||room.stage!==next.stage;
  const changed=initial||next.revision!==room.revision;
  room=next;
  if(next.closed){ended();return;}
  if(next.me?.receipt) write('keyring-class-v1.receipt.'+next.code,next.me.receipt);
  el('connection').hidden=true;el('room').hidden=false;
  if(initial) {
    const review=next.me?.review;
    if(review && !draft.labels) {draft={...draft,...review,trained:true};write(sessionKey+'.work',draft);}
  }
  if (!teaching && stageChanged) {
    if (initial || !pinned) {
      stage=next.stage;
      // Late arrivals can finish the prerequisites on an already opened scene.
      if (stage>=2 && !next.me.sentAt) stage=1;
      else if (stage>=3 && !next.me.review) stage=2;
    }
    pinned=false;
  }
  if (teaching) stage=next.stage;
  if(stageChanged) note('');
  if(stageChanged||ownAction||(changed&&teaching)) draw();
  else if(changed) liveWidgets();
}
async function api(action,data={}) {
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),15000);
  try {
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',
      body:JSON.stringify({action,code:session.code,token:session.token,data}),signal:controller.signal});
    const out=await response.json();
    if (!response.ok) throw Object.assign(new Error(out.message||'다시 시도해 주세요.'),{kind:out.error});
    return out;
  } catch(err) {
    if(err.name==='AbortError'||err instanceof TypeError) throw new Error('서버 연결이 지연되고 있어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
    throw err;
  } finally {clearTimeout(timeout);}
}
function schedule() {
  clearTimeout(timer);
  if(room && !room.closed && !document.hidden) timer=setTimeout(poll,Math.min(18000,(teaching?2500:4000)*(1+failures)));
}
async function poll() {
  if(busy||connecting||!room||room.closed) {schedule();return;}
  try {
    const next=await api('state');
    failures=0;el('sync-state').textContent='';accept(next);
  } catch(err) {
    if(err.kind==='NO_ROOM'||err.kind==='AUTH') {
      room=null;showConnection('수업에 다시 연결해 주세요',err.message,true);return;
    }
    failures++;el('sync-state').textContent='연결을 다시 시도하고 있어요. 작성 중인 기록은 이 탭에 남아 있어요.';
  } finally {schedule();}
}
async function submit(action,data,message) {
  if(busy||!room||room.closed) return;
  busy=true;clearTimeout(timer);el('room').setAttribute('aria-busy','true');note('학급 서버에 보내고 있어요…');
  try {
    const next=await api(action,data);
    accept(next,true);if(!next.closed) note(message);
  } catch(err) {
    if(err.kind==='CLOSED') {room.closed=true;ended();}
    else {note(err.message,true);if(err.kind==='STALE'||err.kind==='CHOOSE_TEAM'||err.kind==='UNAVAILABLE') {
      try {accept(await api('state'));}catch{}
    }}
  } finally {busy=false;el('room').removeAttribute('aria-busy');schedule();}
}
function setStage(next) {
  if (busy) return;
  mapOnly=false;
  if(next===room.stage){draw();return;}
  submit('stage',{from:room.stage,stage:next},stageNames[next]+' 장면을 열었어요.');
}
async function connect() {
  if(connecting) return;
  if(!teaching && !/^[A-F0-9]{7}$/.test(inputCode)) {
    showConnection('수업코드를 확인해 주세요','첫 화면에서 전자칠판에 표시된 7자리를 입력하세요.');return;
  }
  connecting=true;el('retry').hidden=true;write(sessionKey,session);
  try {
    const next=await api(teaching?(session.code?'state':'create'):'join');
    session.code=next.code;write(sessionKey,session);
    accept(next,true);schedule();
  } catch(err) {
    if(teaching && ['NO_ROOM','AUTH','CLOSED'].includes(err.kind)){session={token:crypto.randomUUID(),code:''};write(sessionKey,session);}
    showConnection('수업에 연결할 수 없어요',err.message,true);
  } finally {connecting=false;}
}
el('retry').addEventListener('click',()=>{
  if(room?.closed){room=null;session={token:crypto.randomUUID(),code:''};write(sessionKey,session);}
  connect();
});
el('map-tab').addEventListener('click',()=>{mapOnly=true;draw();});
el('explain-tab').addEventListener('click',()=>{mapOnly=false;draw();});
el('copy-link').addEventListener('click',async()=>{
  const url=new URL('/badge/classroom/',location.origin);url.searchParams.set('code',room.code);
  try {await navigator.clipboard.writeText(url.href);note('학생 입장 링크를 복사했어요.');}
  catch {note('학생 입장 링크 '+url.href);}
});
el('close-class').addEventListener('click',()=>{
  if(confirm('이 수업을 종료할까요? 참여 중인 모둠의 학급 활동도 마감돼요.')) submit('close',{},'수업을 종료했어요.');
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) clearTimeout(timer);else if(room&&!room.closed) poll();});
window.addEventListener('pagehide',()=>clearTimeout(timer));
window.addEventListener('pageshow',e=>{if(e.persisted&&room&&!room.closed) poll();});
el('role-title').textContent=teaching?'교사용 수업':'학생 활동';
connect();
