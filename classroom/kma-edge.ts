import {archive} from '../web/badge/kma/archive.mjs';
import {reportValid,sites,isHour} from '../web/badge/kma/record.mjs';
import {loadKma,loadHour} from './kma-source.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'content-type'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
const errors:Record<string,[number,string]>={
  AUTH:[403,'이 기기에 수업 참여 정보가 없어요. 첫 화면에서 다시 입장하세요.'],CLOSED:[410,'종료된 수업이에요.'],
  NO_ROOM:[404,'수업코드를 확인해 주세요. 새 수업의 코드는 24시간 유효해요.'],FULL_ROOM:[409,'참여 가능한 모둠 수를 넘었어요.'],
  REPORT:[409,'첫 화면에서 고른 시각의 원본을 다시 확인할 수 없어요. 첫 화면에서 관측표를 다시 열어 주세요.'],
  STATION:[422,'선택한 관측소의 기온·습도가 함께 실린 자료가 없어요. 다른 지점을 선택하세요.'],
  SOURCE:[422,'이 기록을 측정한 곳은 선택한 기상청 관측소예요.'],READING:[422,'관측 지점과 시각의 의미를 다시 확인하세요.'],
  ORDER:[409,'이전 활동을 마치고 선생님이 이 단계를 열면 참여할 수 있어요.'],STAGE:[409,'현재 수업 단계를 다시 확인하세요.'],INPUT:[400,'입력한 내용을 확인해 주세요.']
};
async function rpc(action:string,code='',actor='',data:unknown={}) {
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const res=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/keyring_kma_lesson',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({p_action:action,p_code:code,p_actor:actor,p_data:data}),signal:AbortSignal.timeout(7000)});
  const result=await res.json(); if(!res.ok) throw Error(Object.hasOwn(errors,result.message)?result.message:'DATABASE'); return result;
}
let hot:{until:number,book:any}|null=null, pending:Promise<any>|null=null;
async function resolveBook() {
  let saved:any;const now=Date.now();
  try {saved=await rpc('getFeed');} catch { /* Public observations work during a classroom database outage. */ }
  if(reportValid(saved?.report)&&now-Date.parse(saved.checkedAt)<600000 && now-Date.parse(saved.report.observedAt)<5400000) return {...saved.report,mode:'online'};
  try {
    const book=await loadKma();
    try {await rpc('saveFeed','','',book);} catch {}
    return {...book,mode:'online'};
  } catch {
    const candidates=[archive,saved?.report].filter(reportValid).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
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
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
  try {
    if(req.method==='GET') return reply(200,await book());
    if(req.method!=='POST') return reply(405,{message:'GET 또는 POST 요청을 사용하세요.'});
    let body;
    try {if(Number(req.headers.get('content-length'))>3000) throw Error();const raw=await req.text();if(raw.length>3000) throw Error();body=JSON.parse(raw);}
    catch {return reply(400,{message:'요청 형식을 확인해 주세요.'});}
    const {action,token,code='',data={}}=body??{};
    if(!['create','solo','join','state','stage','identify','read','receive','close'].includes(action) || typeof token!=='string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(token) ||
      (!['create','solo'].includes(action)&&(typeof code!=='string'||!/^[0-9A-F]{7}$/.test(code))) || !data || typeof data!=='object') throw Error('INPUT');
    let input={};
    if(['create','solo'].includes(action)) {const station=data.station??'156';if(!Object.hasOwn(sites,station))throw Error('STATION');input={report:await lessonBook(data.at),station};}
    if(action==='stage') {if(![data.stage,data.from].every(x=>Number.isInteger(x)&&x>=0&&x<=3))throw Error('INPUT');input={stage:data.stage,from:data.from};}
    if(action==='identify') input={source:data.source}; if(action==='read') input={station:data.station,meaning:data.meaning};
    const actor=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
    return reply(200,await rpc(action,code,actor,input));
  } catch(e) {
    const name=e instanceof Error?e.message:'';const detail=Object.hasOwn(errors,name)?errors[name]:undefined;
    if(detail) return reply(detail[0],{error:name,message:detail[1]});
    console.error('KMA lesson could not complete the request');return reply(503,{message:'수업 서버에 연결하지 못했어요. 다시 시도해 주세요.'});
  }
});
