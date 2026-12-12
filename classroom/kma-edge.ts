import {actuals} from './news-target.mjs';
import {stations,rangeMatches,meetsGoal} from '../web/badge/lab/model.mjs';
import {archive} from '../web/badge/kma/archive.mjs';
import {reportValid,sites,isHour} from '../web/badge/kma/record.mjs';
import {loadKma,loadHour} from './kma-source.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'content-type'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
const errors:Record<string,[number,string]>={
  LOCKED:[409,'이미 접수됐거나 마감된 라운드예요. 현재 방송을 확인하세요.'],
  AUTH:[403,'이 기기에 수업 참여 정보가 없어요. 첫 화면에서 다시 입장하세요.'],CLOSED:[410,'종료된 수업이에요.'],
  NO_ROOM:[404,'수업코드를 확인해 주세요. 새 수업의 코드는 24시간 유효해요.'],FULL_ROOM:[409,'참여 가능한 모둠 수를 넘었어요.'],
  REPORT:[409,'첫 화면에서 고른 시각의 원본을 다시 확인할 수 없어요. 첫 화면에서 관측표를 다시 열어 주세요.'],
  STATION:[422,'선택한 관측소의 기온·습도가 함께 실린 자료가 없어요. 다른 지점을 선택하세요.'],
  SOURCE:[422,'이 기록을 측정한 곳은 선택한 기상청 관측소예요.'],READING:[422,'관측 지점과 시각의 의미를 다시 확인하세요.'],
  PAIR:[422,'원본 표에서 기준 지점과 다른 비교 관측소를 골라 주세요.'],PLAN_FIXED:[409,'이미 비교 결과를 냈어요. 처음 예상은 남기고 결론에서 생각을 보완하세요.'],
  PLAN_CHANGED:[409,'현재 저장된 비교 지점과 항목을 다시 확인해 주세요.'],COMPARE:[422,'두 지점의 원본 측정값을 비교해 어느 쪽이 더 큰지 다시 확인하세요.'],
  GAP:[422,'큰 측정값에서 작은 측정값을 빼 보세요. 습도 두 수의 차이는 %p로 적어요.'],
  TRACE:[422,'어느 항목이 다른 관측소에서 왔는지 전달본의 지점 번호와 원본 표를 대조해 보세요.'],
  REPAIR:[422,'키링에 넣을 기준 지점의 원본 행에서 해당 항목의 수치를 다시 확인하세요.'],
  PROOF:[409,'교육용 전달본에서 출처가 섞인 항목을 바로잡고 근거를 제출한 뒤 원본을 받아 주세요.'],
  PIN:[403,'교사 비밀번호를 확인해 주세요.'], SLOW:[429,'잠시 후에 다시 시도해 주세요.'],
  RANGE:[422,'기온 그래프에서 가장 낮은 점과 가장 높은 점을 찾아보세요.'],
  LIMIT:[422,'기준을 넘거나 같은 시간이 4~7개가 되게 조절해 보세요.'],
  PLACE:[422,'관측소 이름을 다시 확인해 보세요.'],HOUR:[422,'관측한 시각을 다시 확인해 보세요.'],
  ORDER:[409,'이전 활동을 마치고 선생님이 이 단계를 열면 참여할 수 있어요.'],STAGE:[409,'현재 수업 단계를 다시 확인하세요.'],INPUT:[400,'입력한 내용을 확인해 주세요.']
};
async function rpc(action:string,code='',actor='',data:unknown={},channel=false) {
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const res=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/'+(channel?'keyring_kma_onair':'keyring_kma_lesson'),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({p_action:action,p_code:code,p_actor:actor,p_data:data}),signal:AbortSignal.timeout(7000)});
  const result=await res.json(); if(!res.ok) throw Error(Object.hasOwn(errors,result.message)?result.message:'DATABASE');
  if(result.live?.round>=4)result.live.actual=actuals[result.station as keyof typeof actuals];
  return result;
}
async function checkTeacher(pin:unknown,req:Request){
  if(typeof pin!=='string'||!/^\d{4}$/.test(pin))throw Error('PIN');
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const remote=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'shared';
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(remote+'|'+key));
  const bucket=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  const res=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/keyring_check_instructor',{
    method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({p_pin:pin,p_bucket:bucket}),signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error('DATABASE');
  const verdict=await res.json();
  if(verdict!=='OK')throw Error(verdict==='SLOW'?'SLOW':'PIN');
}
const paired=(b:any)=>reportValid(b)&&b.rows.length>=2;
let hot:{until:number,book:any}|null=null, pending:Promise<any>|null=null;
async function resolveBook() {
  let saved:any;const now=Date.now();
  try {saved=await rpc('getFeed');} catch { /* Public observations work during a classroom database outage. */ }
  if(paired(saved?.report)&&now-Date.parse(saved.checkedAt)<600000 && now-Date.parse(saved.report.observedAt)<5400000) return {...saved.report,mode:'online'};
  try {
    const book=await loadKma(fetch,Date.now(),paired);
    try {await rpc('saveFeed','','',book);} catch {}
    return {...book,mode:'online'};
  } catch {
    const candidates=[archive,saved?.report].filter(paired).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
    return {...candidates[0],mode:'archive'};
  }
}
async function book() {
  if(hot && hot.until>Date.now()) return hot.book;
  if(!pending) pending=resolveBook().then(b=>{hot={book:b,until:Date.now()+(b.mode==='archive'?60000:240000)};return b;}).finally(()=>{pending=null;});
  return pending;
}
const pinned=new Map();
async function lessonBook(at:unknown) {
  if(at!=null&&!isHour(at))throw Error('INPUT');
  const current=await book(); if(!at||current.observedAt===at)return current;
  if(at===archive.observedAt)return archive;
  if(typeof at!=='string'||Date.now()-Date.parse(at)>48*3600e3||Date.parse(at)>Date.now())throw Error('REPORT');
  if(pinned.has(at))return pinned.get(at);
  try{const exact={...await loadHour(at),mode:'pinned'};if(pinned.size>=4)pinned.delete(pinned.keys().next().value);pinned.set(at,exact);return exact;}
  catch{throw Error('REPORT');}
}
// The database decides who may speak, lock the round and score. Only structured
// claims can be projected, never arbitrary text or a client-provided answer key.
function broadcast(data:any){
  const number=(x:unknown,min:number,max:number,scale=1)=>{
    if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max||Math.abs(x*scale-Math.round(x*scale))>1e-7)throw Error('INPUT');
    return x;
  };
  const round=number(data.round,1,5),cmd=data.cmd;
  if(['hint','reveal','next'].includes(cmd))return {round,cmd};
  if(['award','spot','guess'].includes(cmd)){
    const num=number(data.num,1,120);
    if(cmd==='award')return {round,cmd,num,score:number(data.score,0,2)};
    if(cmd==='guess'){
      if(typeof data.guess!=='boolean')throw Error('INPUT');
      return {round,cmd,num,guess:data.guess};
    }
    return {round,cmd,num};
  }
  const b=data.body;
  if(cmd!=='submit'||!b||typeof b!=='object')throw Error('INPUT');
  let body;
  if(round===1)body={hour:number(b.hour,2,8),gap:number(b.gap,0,30,10)};
  else if(round===2 && ['156','174','168'].includes(b.city))
    body={city:b.city,rise:number(b.rise,-30,30,10),drop:number(b.drop,-100,100)};
  else if(round===3)body={temp:number(b.temp,-50,60,10),sample:number(b.sample,0,21)};
  else if(round===4 && ['team','ai','tie'].includes(b.winner))
    body={human:number(b.human,0,120,10),model:number(b.model,0,120,10),winner:b.winner};
  else if(round===5 && ['temp','rh'].includes(b.metric) && typeof b.up==='boolean'){
    const from=number(b.from,0,22),to=number(b.to,from+1,23);
    body={from,to,metric:b.metric,up:b.up,amount:number(b.amount,0,100,b.metric==='rh'?1:10)};
  }else throw Error('INPUT');
  return {round,cmd,body};
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
  try {
    if(req.method==='GET') return reply(200,await book());
    if(req.method!=='POST') return reply(405,{message:'GET 또는 POST 요청을 사용하세요.'});
    let body;
    try {if(Number(req.headers.get('content-length'))>3000) throw Error();const raw=await req.text();if(raw.length>3000) throw Error();body=JSON.parse(raw);}
    catch {return reply(400,{message:'요청 형식을 확인해 주세요.'});}
    const {action,token,code='',data={}}=body??{};
    if(!['live','create','solo','join','state','stage','identify','read','receive','close','plan','compare','audit','ask','answer','lookup','resume','range','limit'].includes(action) || typeof token!=='string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(token) ||
      (!['create','solo'].includes(action)&&(typeof code!=='string'||!/^[0-9A-F]{7}$/.test(code))) || !data || typeof data!=='object') throw Error('INPUT');
    if(action==='create'||action==='resume')await checkTeacher(data.pin,req);
    const channel=data.channel==='news'||action==='live';
    let input={};
    if(action==='live')input=broadcast(data);
    if(['create','solo'].includes(action)) {
      const station=data.station??'156';if(!Object.hasOwn(sites,station))throw Error('STATION');
      const report=await lessonBook(data.at);
      // Copy before marking this class. Other lessons share the cached KMA table.
      const activity=data.activity==='lab24'?'lab24':data.activity==='relay'?'relay':null;
      input={report:activity?{...report,activity,...(channel&&activity==='lab24'&&data.broadcast===true?{onAir:true}:{})}:report,station,inquiry:data.activity==='inquiry'};
    }
    if(action==='stage') {if(![data.stage,data.from].every(x=>Number.isInteger(x)&&x>=0&&x<=3))throw Error('INPUT');input={stage:data.stage,from:data.from};}
    if(action==='identify') input={source:data.source}; if(action==='read') input={station:data.station,meaning:data.meaning};
    const phrase=(v:unknown,max:number)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('INPUT');return v.trim();};
    const known=(id:unknown)=>{if(typeof id!=='string'||!Object.hasOwn(sites,id))throw Error('PAIR');return id;};
    const pick=(v:unknown,opts:string[])=>{if(typeof v!=='string'||!opts.includes(v))throw Error('INPUT');return v;};
    const num=(v:unknown)=>{if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>300)throw Error('INPUT');return v;};
    if(action==='plan')input={peer:known(data.peer),metric:pick(data.metric,['temp','rh']),prediction:pick(data.prediction,['target','peer','equal','unsure']),reason:phrase(data.reason,200)};
    if(action==='compare')input={peer:known(data.peer),metric:pick(data.metric,['temp','rh']),direction:pick(data.direction,['target','peer','equal']),gap:num(data.gap),conclusion:phrase(data.conclusion,240)};
    if(action==='audit')input={field:pick(data.field,['temp','rh']),from:known(data.from),value:num(data.value),reason:phrase(data.reason,240)};
    if(action==='ask'){if(!Number.isInteger(data.num)||data.num<1||data.num>120)throw Error('INPUT');input={num:data.num,question:phrase(data.question,200)};}
    if(action==='answer'){if(typeof data.id!=='string'||!/^[a-f0-9-]{36}$/.test(data.id))throw Error('INPUT');input={id:data.id,answer:phrase(data.answer,240)};}
    const actor=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
    if(action==='resume'){
      const session=await rpc('state',code,actor,{},channel);
      if(session.role!=='teacher')throw Error('AUTH');
      return reply(200,session);
    }
    if(action==='range'||action==='limit'){
      const session=await rpc('state',code,actor);
      if(session.closed)throw Error('CLOSED');
      if(session.report.activity!=='lab24'||!session.me||session.opened<1)throw Error('ORDER');
      const series=stations[session.station as keyof typeof stations];
      if(action==='range'){
        if(!rangeMatches(series,data.low,data.high))throw Error('RANGE');
        return reply(200,await rpc('identify',code,actor,{source:'station'}));
      }
      if(!meetsGoal(series,data.hot))throw Error('LIMIT');
      return reply(200,await rpc('read',code,actor,{station:session.station,meaning:'observed'}));
    }
    if(action==='lookup'){
      const session=await rpc('state',code,actor);
      if(session.closed)throw Error('CLOSED');
      if(session.report.activity!=='relay'||!session.me?.identified||session.opened<1)throw Error('ORDER');
      if(data.station!==session.station)throw Error('PLACE');
      if(data.at!==session.report.observedAt)throw Error('HOUR');
      return reply(200,await rpc('read',code,actor,{station:session.station,meaning:'observed'}));
    }
    return reply(200,await rpc(action,code,actor,input,channel));
  } catch(e) {
    const name=e instanceof Error?e.message:'';const detail=Object.hasOwn(errors,name)?errors[name]:undefined;
    if(detail) return reply(detail[0],{error:name,message:detail[1]});
    console.error('KMA lesson could not complete the request');return reply(503,{message:'수업 서버에 연결하지 못했어요. 다시 시도해 주세요.'});
  }
});
