import {el} from '../kma/ui.mjs';
import {icon,tag} from '../relay/visuals.mjs';

export const jobs=[
  {id:'station',name:'기상관측원',verb:'관측',work:'관측값과 장비를 점검해요.',skill:'관찰력',tool:'습도계와 시정계',question:'습도 99%가 일곱 번 찍히면 고장일까?'},
  {id:'board',name:'기상 데이터 분석가',verb:'분석',work:'기록에서 변화와 근거를 찾아요.',skill:'수리력',tool:'표와 그래프',question:'기온이 가장 높은 때는 늘 정오일까?'},
  {id:'forecast',name:'기상예보관',verb:'예측',work:'관측과 예측 자료로 앞날을 판단해요.',skill:'판단력',tool:'위성 영상과 수치예보 자료',question:'예측 결과가 다르면 어떤 자료를 더 볼까?'},
  {id:'mic',name:'기상캐스터',verb:'전달',work:'날씨를 쉬운 말로 전해요.',skill:'표현력',tool:'일기도와 방송 원고',question:'학교 방송에서 어떤 숫자를 먼저 말할까?'}
];

export function careerCards({selected=0,pick,reflect=false}={}){
  const detail=el('div',{class:'job-detail','aria-live':'polite'});
  const items=jobs.map((job,n)=>el('button',{type:'button','data-role':job.id,onclick:()=>choose(n)},
    el('span',{class:'job-icon'},icon(job.id,23)),el('div',{},el('b',{class:'display'},job.name),tag('',job.work))));
  function choose(index){
    const job=jobs[index];
    items.forEach((item,i)=>item.setAttribute('aria-pressed',String(i===index)));
    detail.replaceChildren(...(job?[el('b',{},job.skill+'  ·  '+job.tool),tag('',reflect?'이 능력을 쓴 순간을 짝에게 말해 보세요.':job.question)]:[tag('','마음이 가는 직업 하나를 골라 보세요.')]));
    pick?.(index);
  }
  choose(selected);
  return el('div',{class:'jobs'+(reflect?' reflection':'')},el('div',{class:'job-list'},...items),detail);
}

export function film(name,title){
  const url='/badge/lab/'+name+'.mp4';
  const video=el('video',{id:'film',playsinline:true,controls:true,preload:'auto',src:url+'#t=0.05',
    'aria-label':title+' · 한국어 해설 및 자막 포함'});
  return el('div',{class:'cinema'},video,el('a',{class:'attribution',href:url,target:'_blank',rel:'noopener'},'영상 따로 열기',icon('external',15)));
}
export const roughDraft='“이날은 정오가 가장 더웠습니다. 다음 날도 똑같겠습니다.”';
