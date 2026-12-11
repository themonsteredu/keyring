import {classStations, referenceStation, fitClassModel} from '../web/badge/lesson-data.mjs';

const errors: Record<string,[number,string]> = {
  INPUT:[400,'입력한 내용을 확인해 주세요.'], AUTH:[403,'이 기기의 수업 참여 정보를 확인해 주세요.'],
  NO_ROOM:[404,'수업코드를 확인해 주세요. 코드는 수업을 연 뒤 24시간 동안 사용할 수 있어요.'],
  CLOSED:[410,'종료된 수업이에요.'], FULL_ROOM:[409,'수업의 참여 모둠 수가 가득 찼어요.'],
  STALE:[409,'다른 화면에서 장면이 바뀌었어요. 현재 장면을 다시 확인해 주세요.'],
  LOCKED:[409,'선생님이 수집 장면을 열면 기록을 보낼 수 있어요.'],
  READINGS:[422,'센서 기록의 관측 시각, 기온, 습도를 다시 확인해 주세요.'],
  NEED_SEND:[409,'자료를 전송하고 AI 점검 장면이 열리면 제출할 수 있어요.'],
  NEED_REVIEW:[409,'우리 모둠의 검토를 제출하고 자료 요청 장면에서 받아 주세요.'],
  CHOOSE_TEAM:[409,'공개된 모둠 기록을 선택해 주세요.'], UNAVAILABLE:[409,'이 기록의 공개 상태가 바뀌었어요. 다른 기록을 선택해 주세요.']
};
const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
  'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type'};
function reply(status:number, body:unknown) {
  return new Response(JSON.stringify(body),{status,headers});
}
Deno.serve(async req => {
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (req.method!=='POST') return reply(405,{message:'POST 요청이 필요해요.'});
  let payload;
  try {
    if (Number(req.headers.get('content-length'))>4096) return reply(413,{message:'요청이 너무 커요.'});
    const text=await req.text();
    if (text.length>4096) return reply(413,{message:'요청이 너무 커요.'});
    payload=JSON.parse(text);
  } catch { return reply(400,{message:'요청 형식을 확인해 주세요.'}); }
  const {action,code='',token,data={}}=payload??{};
  if (!['create','join','state','stage','send','review','request','close'].includes(action) ||
      typeof token!=='string' || !/^[a-f0-9-]{36}$/.test(token) ||
      (action!=='create' && (typeof code!=='string' || !/^[0-9A-F]{7}$/.test(code))) || !data || typeof data!=='object') {
    return reply(400,{error:'INPUT',message:errors.INPUT[1]});
  }
  let input={};
  if (action==='join') input={catalog:classStations};
  if (action==='send') input={time:data.time,temperature:data.temperature,humidity:data.humidity};
  if (action==='stage') {
    if (![data.stage,data.from].every(x=>Number.isInteger(x)&&x>=0&&x<=4)) return reply(400,{message:errors.INPUT[1]});
    input={stage:data.stage,from:data.from};
  }
  if (action==='review') {
    if (!fitClassModel(data.labels) || !['publish','hold'].includes(data.decision) ||
        typeof data.reason!=='string' || !data.reason.trim() || data.reason.trim().length>160) return reply(400,{message:errors.INPUT[1]});
    input={labels:data.labels,decision:data.decision,reason:data.reason.trim()};
  }
  if (action==='request') {
    if (!Number.isInteger(data.team)||data.team<0||data.team>120) return reply(400,{message:errors.INPUT[1]});
    input={team:data.team,reference:referenceStation};
  }
  try {
    const actor=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),
      byte=>byte.toString(16).padStart(2,'0')).join('');
    const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const result=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/keyring_weather_action',{
      method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({p_action:action,p_code:code,p_actor:actor,p_data:input}),signal:AbortSignal.timeout(12000)
    });
    const body=await result.json();
    if (result.ok) return reply(200,body);
    const error=Object.hasOwn(errors,body.message) ? errors[body.message] : null;
    if (error) return reply(error[0],{error:body.message,message:error[1]});
    console.error('weather class RPC',result.status,body.code);
  } catch { console.error('weather class database unavailable'); }
  return reply(503,{message:'학급 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.'});
});
