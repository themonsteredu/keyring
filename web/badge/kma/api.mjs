export const endpoint='https://vypnobpmyadtcvxhtagn.supabase.co/functions/v1/keyring-kma-lesson';
export async function request(payload) {
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),24000);
  try {
    const res=await fetch(endpoint,{method:payload?'POST':'GET',...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{}),cache:'no-store',credentials:'omit',signal:controller.signal});
    const result=await res.json();
    if(!res.ok) throw Object.assign(new Error(result.message??'다시 시도해 주세요.'),{kind:result.error??'network'});
    return result;
  } catch(err) {
    if(err.name==='AbortError'||err instanceof TypeError) throw Error('인터넷 연결을 확인하고 다시 시도해 주세요.');
    throw err;
  } finally {clearTimeout(timer);}
}
export const saved=(key,fallback=null)=>{try{return JSON.parse(sessionStorage.getItem(key))??fallback;}catch{return fallback;}};
export function save(key,value){try{sessionStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
