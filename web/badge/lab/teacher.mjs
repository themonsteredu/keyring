import {el} from '../kma/ui.mjs';
import {icon,tag,pill,badge,studioURL} from '../relay/visuals.mjs';
import {sourceUrl} from '../kma/record.mjs';
import {historyChart} from './graph.mjs';
import {when} from './model.mjs';
import {drawGlow} from '../glow.mjs';

export const stages=[0,0,0,0,0,0,0,1,1,2,3,3];
const parts=[[0,'도입',15],[7,'자료 탐구',15],[8,'기준 설계',15],[9,'조건 실험',20],[10,'꾸미기',20],[11,'공유',5]];
// Question, short projection line, teacher prompts, evidence to listen for.
const pages=[
  ['0–2분','키링이 직접 기온을 잴까요?','키링을 운동장으로 옮기면 숫자도 바뀔까요?',
    '30초 동안 각자 예상한 뒤 짝에게 이유를 설명하게 하세요. 바뀐다는 쪽과 그대로라는 쪽에서 한 명씩 들어봅니다.',
    '키링에 표시된 숫자를 누가, 어디에서, 언제 쟀는지는 화면만으로 알 수 없어요. 숫자의 출처를 따라가 봅시다.'],
  ['2–4분','무엇을 어디에서 잴까요?','기온은 공기의 온도, 습도는 공기가 얼마나 습한지 나타내요.',
    '사진에서 주변이 트인 곳과 관측 장비를 찾게 하세요. 지상관측소의 온도 센서는 공기의 온도를, 습도 센서는 상대습도를 측정합니다. 이 사진은 미국의 장비 예시입니다.',
    '“햇빛을 받은 운동장 바닥의 온도와 공기의 온도는 같을까요?” 오늘 쓸 숫자는 국내 관측소의 공기 관측값입니다. 운동장의 값은 그곳에서 직접 재야 합니다.'],
  ['4–6분','관측소에서 키링까지','영상 1  ·  약 1분',
    '“기온과 습도 외에 같이 이동하는 정보 두 가지를 찾아보세요.” 영상을 재생합니다. 끝나면 학생 두 명이 차례대로 경로를 설명하게 하세요.',
    '장소와 관측 시각입니다. 센서가 잰 값은 통신망을 통해 수집됩니다. 웹앱은 서버에 기록을 요청한 뒤 필요한 항목을 골라 키링 영상을 만듭니다.'],
  ['6–8분','두 숫자만 있으면 충분할까요?','친구가 보낸 기록에서 빠진 정보를 찾아보세요.',
    '먼저 화면의 두 숫자로 날씨를 설명하게 하세요. “어느 지역이야? 오늘이야? 내일 예보일까?”라는 말이 나오면 원본을 공개합니다.',
    '광주 관측소에서 2026년 9월 8일 오전 9시에 측정한 값입니다. 미래를 예상하는 예보와 이미 측정한 관측값의 차이를 짚어 주세요.'],
  ['8–11분','어디까지 바뀔까요?','관측소에는 정오 기록이 도착했어요.',
    '한 명은 웹앱, 한 명은 키링을 맡아 다음 숫자를 예상합니다. 웹앱에서 먼저 새 기록을 받으세요. 어느 화면이 그대로인지 확인한 뒤 영상을 전송합니다.',
    '기록의 관측 시각과 앱이 받은 시각, 영상을 보낸 시각은 다를 수 있어요. 이 실험에서는 같은 날 광주 관측소의 9시와 12시 자료를 재현합니다.'],
  ['11–13분','숫자를 표정으로 바꿀 수 있을까요?','영상 2  ·  약 1분',
    '영상에서 28°C라는 기준을 만났을 때 잠시 멈추고 27.9°C와 28.0°C의 눈 색을 물어보세요. 예측을 들은 후 영상을 이어서 재생합니다.',
    '이상에는 기준값도 들어갑니다. 28°C라면 분홍색이에요. 기준을 30°C로 바꾸면 28.2°C는 하늘색으로 달라집니다.'],
  ['13–15분','같은 날씨인데 표정은 왜 다를까요?','기온은 28.2°C예요. 두 키링의 눈 색을 예측해 보세요.',
    '왼쪽은 28°C 이상, 오른쪽은 30°C 이상에서 분홍색이 됩니다. 짝에게 두 결과와 이유를 말하고 정답을 공개하세요.',
    '입력은 같아도 조건이 다르면 결과가 달라집니다. 지금은 사람이 규칙을 정했어요. 예시 데이터에서 모델이 규칙을 학습하는 방식과 구분해 주세요. 이제 학생 화면을 엽니다.'],
  ['1차시 · 15–30분','가장 더운 때와 선선한 때를 찾으세요.','두 시각의 습도는 얼마나 다를까요?',
    '기기 한 대를 두 명이 함께 봅니다. 한 명은 그래프의 양 끝값을 찾고 한 명은 원본을 확인합니다. 가장 더운 시각이 꼭 정오인지 물어보세요.',
    '기온과 습도의 축과 단위가 다릅니다. 같은 날 한 관측소의 자료로 모든 날의 관계를 단정할 수 없어요.'],
  ['1차시 · 30–45분','하루 중 4~7시간만 분홍 눈을 켜려면?','기온 기준을 정하고 다른 모둠과 비교해 보세요.',
    '먼저 기준을 예상하고 그래프 위의 표시가 어떻게 바뀌는지 보세요. 같은 목표를 충족하는 다른 기준도 찾게 합니다.',
    '24개 정시 기록 중 조건을 만족한 횟수를 셉니다. 실제로 몇 분간 더웠는지까지 알 수는 없어요. 2차시까지 같은 수업코드와 탭을 유지하세요.'],
  ['2차시 · 0–20분','두 조건이 함께 맞으면 어떤 표정일까요?','우선순위를 바꿔 하루를 20초에 실험해요.',
    '기온과 습도 조건이 겹치는 시각을 찾으세요. 먼저 적용할 조건을 바꾸기 전과 후의 결과를 비교합니다. 조건 하나만 바꾸고 무엇이 달라졌는지 짝에게 설명하게 하세요.',
    '조건을 위에서부터 검사해 처음 맞는 표정을 선택합니다. 바뀐 시각이 없다면 두 조건이 겹치도록 습도 기준을 조정해 보세요.'],
  ['2차시 · 20–40분','나만의 키링을 만들어요.','하루의 표정에 대사와 움직임을 더해요.',
    '실험 결과가 표정과 기다리기 블록으로 이어집니다. 표정 또는 대사를 수정한 뒤 실행해 보세요. 도시 날씨 탭에서는 수업을 연 시점의 관측 기록을 따로 확인할 수 있어요.',
    '웹앱에서 만든 영상을 키링에 보냅니다. 실제 기기가 없는 모둠은 미리보기로 발표할 수 있습니다.'],
  ['2차시 · 40–45분','우리 모둠의 규칙을 소개해요.','조건 하나를 바꿨을 때 무엇이 달라졌나요?',
    '짝에게 입력값, 기준, 실제 표정을 포함해 30초간 시연합니다. 다른 모둠은 반례가 될 수 있는 기온과 습도를 하나씩 제안합니다.',
    '아침 관측값을 담은 키링이 오후에 자동으로 바뀌는지 도입 질문으로 돌아가세요. 마지막으로 작품 저장이나 전송이 끝난 다음 수업을 종료하세요.']
];
function reveal(label,children){
  const group=el('div',{class:'reveal'});
  const button=pill(label,()=>{group.replaceChildren(children());},{class:'action outline',id:'reveal'});
  group.append(button);return group;
}
function movie(index){
  const name=index===2?'journey':'conditions',title=pages[index][1];
  const film=el('video',{id:'film',playsinline:true,controls:true,preload:'auto',src:'/badge/lab/'+name+'.mp4#t=0.05',
    'aria-label':title+' · 한국어 해설 및 자막 포함'});
  const alternative=el('a',{class:'attribution',href:'/badge/lab/'+name+'.mp4',target:'_blank',rel:'noopener'},'영상 따로 열기',icon('external',15));
  return el('div',{class:'cinema'},film,alternative);
}
function recordGame(){
  const board=el('div',{class:'records'});
  let n=0;
  const record=(title,updated)=>el('div',{class:'machine'+(updated?' current':'')},el('span',{},title),
     el('b',{class:'display'},updated?'28.2°C':'25°C'),tag('',updated?'12:00':'09:00'));
  function show(){
    board.replaceChildren(el('div',{class:'screens'},record('관측소',true),icon('arrow'),record('웹앱',n>0),icon('arrow'),record('키링',n>1)),
      pill(['웹앱에 새 기록 받기','키링에 영상 보내기','다시 실험하기'][n],()=>{n=(n+1)%3;show();},{id:'simulate-link',class:'action'+(n===2?' outline':'')}));
  }
  show();return board;
}
function eyeResult(mode,label){
  const canvas=el('canvas',{width:170,height:100,'aria-label':label});
  drawGlow(canvas,mode,0);
  return el('div',{class:mode==='angry'?'pink-eye':'cyan-eye'},canvas,tag('',label));
}
function illustrate(i,ctx){
  const {row,room}=ctx;
  switch(i){
    case 0:case 10:
      return el('div',{class:'sky'},el('div',{class:'float-set'},tag('felt cloud',''),tag('felt star',''),tag('spark a',''),badge(row)));
    case 1:return el('figure',{class:'station-photo'},el('img',{src:'/badge/art/observation-station.webp',alt:'자동기상관측소에 설치된 관측 장비',width:960,height:627}),
      el('figcaption',{},'장비 예시 · 미국 스털링 ',el('a',{href:'https://www.weather.gov/asos',target:'_blank',rel:'noopener'},'NOAA/NWS ↗')));
    case 2:case 5:return movie(i);
    case 3:return el('div',{class:'record-pair'},
      el('div',{class:'pair'},tag('display','25°C'),tag('display','72%')),
      reveal('기록의 출처 열기',()=>el('a',{href:sourceUrl(when(9)),class:'source-answer',rel:'noopener',target:'_blank'},'광주 관측소 · 2026.09.08 09:00',icon('external'))));
    case 4:return recordGame();
    case 6:return el('div',{class:'record-pair'},el('div',{class:'pair'},tag('display','28°C 이상'),tag('display','30°C 이상')),
      reveal('표정 확인',()=>el('div',{class:'eyes-result'},eyeResult('angry','분홍 눈'),eyeResult('happy','하늘색 눈'))));
    case 7:case 8:{
      const graph=historyChart(room.station,{allowHumidity:i===7});
      if(i===8)graph.cut(28);return graph.panel;
    }
    case 9:return el('div',{class:'sample-list'},tag('display','기온 ≥ 28°C　 →　 화남'),tag('display','습도 ≥ 70%　 →　 슬픔'),tag('display','그 외　　　　→　 행복'));
    case 11:return el('div',{class:'sample-list'},tag('display','어떤 값을 읽었나요?'),tag('display','어떤 규칙을 정했나요?'),tag('display','화면이 어떻게 바뀌었나요?'));
  }
}
export function counts(root,groups){
  const summary=el('summary',{},el('span',{class:'meter'},'참여 '+groups.length+'모둠',tag('','기준 설정 '+groups.filter(g=>g.matched).length),
    tag('','실험 완료 '+groups.filter(g=>g.received).length)),icon('down',16));
  root.replaceChildren(summary,el('div',{class:'roster'},...groups.map(g=>el('span',{class:'group'+(g.received?' complete':'')},
    g.num+'모둠',el('b',{},g.received?'실험 완료':g.matched?'기준 설정':g.identified?'기온 비교':'참여')))));
}
export function teacher(ctx){
  const {room,draft,move,status,send}=ctx;
  const i=stages[draft.slide]===room.stage?draft.slide:stages.indexOf(room.stage);
  const [time,title,line,note,answer]=pages[i],part=parts.findLastIndex(([first])=>first<=i);
  const nav=el('nav',{class:'phase-tabs','aria-label':'차시별 수업 단계'},...parts.map(([first,label,mins],index)=>
    el('button',{type:'button','aria-current':index===part?'step':null,disabled:stages[first]>room.opened+1,
      onclick:()=>move(first)},tag('period',index<3?'1차시':'2차시'),label,tag('mins',mins+'분'))));
  const stage=el('section',{class:'lesson-slide topic-'+i+(i===2||i===5?' watch':'')},
    el('div',{class:'question'},tag('eyebrow',(i<7?'1차시 · ':'')+time),el('h1',{},title),el('p',{},line)),illustrate(i,ctx));
  const prev=el('button',{class:'text-link',id:'previous-stage',type:'button',disabled:i===0,onclick:()=>move(i-1)},icon('back'),'이전');
  const advance=()=>move(i+1);
  const forward=i<11?pill(({6:'학생 활동 열기',8:'2차시 시작',9:'꾸미기 열기',10:'작품 공유'})[i]||'다음',advance,{id:'next-stage'}):null;
  const teacherNotes=el('details',{class:'coach'},el('summary',{},icon('board',18),'교사 메모',icon('down',14)),
    el('div',{class:'cue'},el('p',{},note),el('p',{},answer)));
  const meter=i<7?el('div',{class:'deck-steps'},...pages.slice(0,7).map(([t,label],j)=>
    el('button',{type:'button',title:t+' · '+label,'aria-label':(j+1)+'번 슬라이드','aria-pressed':String(j===i),onclick:()=>move(j)},String(j+1)))):null;
  const groups=el('details',{id:'groups'});counts(groups,room.groups);
  const presentation=el('button',{class:'text-link',type:'button',id:'present',onclick:()=>{
    const mode=document.body.classList.toggle('presenting');
    presentation.textContent=mode?'발표 끝내기':'발표 보기';
    if(mode)document.documentElement.requestFullscreen?.().catch(()=>{});
    else if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
  }},document.body.classList.contains('presenting')?'발표 끝내기':'발표 보기');
  return el('div',{class:'dashboard','data-slide':i},nav,stage,
    el('div',{class:'controls'},el('div',{class:'tools'},teacherNotes,presentation),meter,
      el('div',{class:'paging'},prev,i===10?el('a',{id:'demo',href:studioURL(room),class:'text-link'},'꾸미기 시연'):null,forward)),
    status,groups,
    el('button',{id:'close-class',class:'text-link',type:'button',onclick:()=>{if(confirm('모든 모둠의 수업을 종료할까요?'))send('close');}},'수업 종료'));
}
export function keys(main){
  const leave=()=>{document.body.classList.remove('presenting');const b=main.querySelector('#present');if(b)b.textContent='발표 보기';};
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)leave();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')leave();
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('video,input,select,textarea'))return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();main.querySelector(e.key==='ArrowLeft'?'#previous-stage':'#next-stage')?.click();
    }
  });
}
