import {el} from '../kma/ui.mjs';
import {icon,tag,pill,badge,studioURL} from '../relay/visuals.mjs';
import {sourceUrl} from '../kma/record.mjs';
import {historyChart} from './graph.mjs';
import {when,day} from './model.mjs';
import {careerCards,film,roughDraft} from './careers.mjs';

export const stages=[0,0,0,0,0,0,0,1,1,2,3,3];
const parts=[[0,'직업 탐색',15],[7,'자료 분석',15],[8,'학교 방송',15],[9,'표정 코딩',20],[10,'꾸미기',20],[11,'공유',5]];
// Each projected question has a separate prompt and wrap-up for the instructor.
const pages=[
  ['0–2분','날씨 뉴스 한 줄을 누가 만들까요?','네 직업 중에서 내가 맡고 싶은 일은 무엇인가요?',
    '학생들에게 아침에 날씨를 확인한 곳을 물어보세요. 방송 화면 밖에서 누가 무슨 일을 했을지 짝과 추측하게 한 뒤, 직업을 하나씩 눌러 도구와 역량을 소개합니다.',
    '관측원은 장비를 점검하고, 분석가는 기록을 비교합니다. 예보관은 앞으로의 날씨를 판단하고, 캐스터는 청중의 말로 풀어냅니다. 네 역할 중 오늘은 분석과 방송을 직접 해 봅니다.'],
  ['2–4분','기상관측원은 무엇을 점검할까요?','오전 9시부터 센서가 같은 숫자만 보냅니다. 어디부터 살펴볼까요?',
    '사진에서 관측 장비가 놓인 환경을 살펴보세요. “오전 내내 25도라면 고장일까요?” 장비 상태, 통신, 주변 관측소 기록을 어떤 순서로 살필지 물어봅니다.',
    '같은 값이 이어졌다는 사실만으로 고장이라 단정할 수 없습니다. 센서는 공기의 온도와 상대습도를 재고, 담당자는 장비와 관측 환경을 점검합니다. 사진은 미국의 장비 예시입니다.'],
  ['4–6분','날씨를 전하는 사람들','영상 1  ·  누가 어떤 자료를 다음 사람에게 넘기나요?',
    '영상을 재생하기 전에 왼쪽 학생은 자료를 모으고 분석하는 일, 오른쪽 학생은 예측하고 전하는 일을 살핍니다. 영상이 끝나면 서로 설명하게 합니다.',
    '관측 기록에는 장소와 시각이 따라갑니다. 자료가 통신망을 거쳐 서버로 모이고, 검토와 분석을 거쳐 방송과 앱에 닿습니다. 관측값이 전달되는 과정과 예보가 만들어지는 과정은 구분합니다.'],
  ['6–8분','기상 데이터 분석가는 숫자를 어떻게 확인할까요?','25°C와 72%만 보고 우리 학교 날씨라고 말해도 될까요?',
    '관측소, 시각, 단위 중 무엇이 필요한지 먼저 말하게 합니다. 출처를 연 뒤 “우리 학교 운동장도 같은 값이었을까?”라고 물어봅니다.',
    '광주 관측소에서 2026년 9월 8일 오전 9시에 측정한 기온과 상대습도입니다. 운동장 값은 이 자료로 알 수 없어요. 분석가에게는 출처를 확인하는 습관과 수치 비교 능력이 필요합니다.'],
  ['8–11분','기상예보관은 어떤 근거로 판단할까요?','두 모델의 예측이 다릅니다. 무엇을 더 보고 싶나요?',
    '가상 상황입니다. 두 예측을 보여 준 뒤 각자 한 가지 근거를 요청하게 하세요. “최신 관측 보기”를 누르고 어떤 판단이 달라졌는지 물어봅니다. 마지막에는 예보관의 판단을 공개합니다.',
    '기온 변화와 구름의 이동, 모델의 경향을 종합합니다. 더 많은 자료가 생겨도 불확실성은 남습니다. 한 지점의 지난 하루 기록만으로 다음 날을 확정할 수는 없습니다.'],
  ['11–13분','방송 전, 원고를 확인하세요','영상 2  ·  AI 원고 예시에서 확인할 부분 두 가지를 찾아요.',
    '“그대로 방송해도 될까요?”가 나오면 영상을 멈춥니다. 학생 한 명은 기온 차를, 다른 한 명은 다음 날 예측의 근거를 확인합니다. 두 사람의 의견을 들은 뒤 이어서 재생합니다.',
    '기온은 25°C에서 28.2°C로 3.2°C 올랐습니다. 반올림하려면 “약”을 붙일 수 있습니다. 내일을 설명하려면 예측 자료가 더 필요합니다. 수업을 위해 만든 예시 원고입니다.'],
  ['13–15분','기상캐스터라면 어떻게 전할까요?','학교 방송부에서 온 초안입니다. 어느 부분부터 확인할까요?',
    '한 명은 방송부 데스크, 한 명은 캐스터가 되어 초안을 읽습니다. “정오가 가장 더웠다는 말은 어떤 자료로 확인할까?” “다음 날의 근거도 있을까?”를 묻고 취재 순서를 공개합니다.',
    '활동을 열면 모둠이 관측 그래프에서 두 시각을 찾아 차이를 계산합니다. 학생들이 직접 고친 원고를 짝과 교대해 읽게 하세요. 먼저 분석가, 다음은 기상캐스터입니다.'],
  ['15–30분','정오가 정말 가장 더웠을까요?','하루 24개 기록에서 최저·최고 기온과 두 값의 차이를 찾으세요.',
    '3분간 정오 가설을 세우고, 7분간 기온 그래프와 습도 그래프를 교차 확인합니다. 마지막 5분은 두 값의 차를 계산하고 원본 표와 대조하세요. 학생들이 먼저 찾도록 답을 가려 둡니다.',
    '정시 기록 사이에 더 극단적인 값이 있었을 수 있습니다. “24개 기록 중”이라고 표현하세요. 최고 기온을 기록한 시각이 여럿이면 어느 시각을 골라도 됩니다.'],
  ['30–45분','우리 학교 날씨 뉴스','초안을 고쳐 20초 동안 전해 보세요. 짝은 숫자와 근거를 확인해요.',
    '6분은 친구들이 알아듣기 쉬운 문장으로 고치고 4분은 짝과 교대해 방송합니다. 아래 현황에서 원고를 완성한 두 모둠을 골라 각자 기기로 발표시키고 3분간 비교합니다. 마지막 2분은 나에게 맞는 일을 고르고 이유를 말합니다.',
    '날짜와 관측소, 가장 더웠던 시각과 기온이 들어갔나요? 근거 없는 예측을 지웠나요? 웹앱은 숫자와 자료 종류를 확인합니다. 표현의 정확성은 짝과 검토하세요. 같은 탭에서 2차시를 시작합니다.'],
  ['0–20분','날씨를 표정으로 전하는 키링','정보를 표시할 규칙을 코딩하고 하루를 20초로 재생해요.',
    '기상 서비스 개발자가 되어 봅니다. 원고에서 가장 더웠던 순간을 어떤 표정으로 알릴지 정하세요. 영상 시범을 본 뒤 온도·습도 조건이 겹치면 어느 표정을 먼저 보여 줄지 예측하고 실행해 봅니다.',
    '관측 자료는 1차시와 같습니다. 조건을 하나씩 바꾸며 달라진 시각과 이유를 설명합니다. 여기서는 사람이 정한 규칙을 사용합니다. 예시를 보고 규칙을 학습하는 AI와 구분해 주세요.'],
  ['20–40분','나만의 키링을 만들어요','방송에서 전한 정보를 표정과 움직임으로 표현해요.',
    '실험 결과가 표정과 기다리기 블록으로 이어집니다. 먼저 한 블록만 바꾸어 재생하고 필요한 대사를 더합니다. 도시 날씨 탭은 수업을 열 때 받은 별도의 관측 기록입니다.',
    '기기에는 웹앱에서 만든 영상을 보냅니다. 새 관측값이 자동 반영되지는 않아요. 실제 기기가 없는 모둠은 미리보기로 발표할 수 있습니다.'],
  ['40–45분','어떤 일이 나에게 맞았나요?','근거 찾기, 방송하기, 코딩하기 중 하나를 골라 경험을 들려주세요.',
    '30초씩 시연합니다. 같은 날씨를 말로 전할 때와 화면으로 전할 때 각각 얻은 것과 놓친 것을 짝과 이야기합니다.',
    '“나는 ○○할 때 재미있었고, 그때 ○○ 능력을 썼다”로 마무리합니다. 작품 저장이나 전송이 끝났는지 확인한 뒤 수업을 종료하세요.']
];
function reveal(label,children){
  const group=el('div',{class:'reveal'});
  group.append(pill(label,()=>group.replaceChildren(children()),{class:'action outline',id:'reveal'}));
  return group;
}
function forecast(){
  let n=0;
  const panel=el('div',{class:'forecast-desk'});
  function render(){
    panel.replaceChildren(tag('eyebrow','수업용 가상 자료  ·  내일 오후 3시 기온'),
      el('div',{class:'predictions'},...['모델 A','모델 B'].map((name,i)=>el('div',{},
        tag('',name),el('b',{class:'display'},i?'28°C':'25°C')))),
      el('div',{class:'forecast-evidence','aria-live':'polite'},
        n?el('b',{},'최신 위성 영상에서 구름이 빠르게 걷히고 있어요.'):tag('','두 값의 중간을 택하면 될까요?'),
        n===2?tag('','햇빛이 더 오래 비칠 가능성을 고려하고 바람과 구름의 이동도 확인해요.'):null),
      pill(['최신 관측 보기','예보관의 판단 보기','다시 보기'][n],()=>{n=(n+1)%3;render();},{id:'simulate-link',class:'action outline'}));
  }
  render();return panel;
}
function illustrate(i,ctx){
  const {row,room}=ctx;
  switch(i){
    case 0:return careerCards();
    case 1:return el('figure',{class:'station-photo'},el('img',{src:'/badge/art/observation-station.webp',alt:'자동기상관측소에 설치된 관측 장비',width:960,height:627}),
      el('figcaption',{},'장비 예시 · 미국 스털링 ',el('a',{href:'https://www.weather.gov/asos',target:'_blank',rel:'noopener'},'NOAA/NWS ↗')));
    case 2:return film('careers',pages[i][1]);
    case 3:return el('div',{class:'record-pair'},
      el('div',{class:'pair'},tag('display','25°C'),tag('display','72%')),
      reveal('기록의 출처 열기',()=>el('a',{href:sourceUrl(when(9)),class:'source-answer',rel:'noopener',target:'_blank'},'광주 관측소 · 2026.09.08 09:00',icon('external'))));
    case 4:return forecast();
    case 5:return film('newsroom',pages[i][1]);
    case 6:return el('div',{class:'news-sample'},tag('eyebrow','학교 방송부  ·  AI 초안 예시'),
      el('p',{class:'display'},roughDraft),reveal('취재 순서 보기',()=>el('b',{},'출처 확인 → 기록 비교 → 원고 수정 → 방송')));
    case 7:return historyChart(room.station,{initial:12}).panel;
    case 8:return el('div',{class:'news-sample'},tag('eyebrow',row.station+' 관측소 · '+day.replaceAll('-','.')),
      el('p',{class:'display'},'어느 시각에 몇 도였나요?'),el('b',{},'다음 날을 예측할 근거도 있나요?'),tag('','20초 방송 후 가장 잘 맞았던 역할을 말해 보세요.'));
    case 9:return film('conditions','기온이 표정으로 바뀌는 과정');
    case 10:return el('div',{class:'sky'},el('div',{class:'float-set'},tag('felt cloud',''),tag('felt star',''),tag('spark a',''),badge(row)));
    case 11:return el('div',{class:'sample-list'},tag('display','분석가 · 수치로 검증하기'),tag('display','캐스터 · 쉽게 설명하기'),tag('display','개발자 · 규칙 설계하기'));
  }
}
export function counts(root,groups){
  const summary=el('summary',{},el('span',{class:'meter'},'참여 '+groups.length+'모둠',tag('','원고 완성 '+groups.filter(g=>g.matched).length),
    tag('','실험 완료 '+groups.filter(g=>g.received).length)),icon('down',16));
  root.replaceChildren(summary,el('div',{class:'roster'},...groups.map(g=>el('span',{class:'group'+(g.matched?' complete':'')},
    g.num+'모둠',el('b',{},g.received?'실험 완료':g.matched?'원고 완성':g.identified?'자료 분석':'참여')))));
}
export function teacher(ctx){
  const {room,draft,move,status,send}=ctx;
  const i=stages[draft.slide]===room.stage?draft.slide:stages.indexOf(room.stage);
  const [time,title,line,note,answer]=pages[i],part=parts.findLastIndex(([first])=>first<=i);
  const nav=el('nav',{class:'phase-tabs','aria-label':'차시별 수업 단계'},...parts.map(([first,label,mins],index)=>
    el('button',{type:'button','aria-current':index===part?'step':null,disabled:stages[first]>room.opened+1,
      onclick:()=>move(first)},tag('period',index<3?'1차시':'2차시'),label,tag('mins',mins+'분'))));
  const stage=el('section',{class:'lesson-slide topic-'+i+([2,5,9].includes(i)?' watch':'')},
    el('div',{class:'question'},tag('eyebrow',(i<9?'PART 1  ·  1차시  ':'PART 2  ·  2차시  ')+time),el('h1',{},title),el('p',{},line)),illustrate(i,ctx));
  const prev=el('button',{class:'text-link',id:'previous-stage',type:'button',disabled:i===0,onclick:()=>move(i-1)},icon('back'),'이전');
  const advance=()=>move(i+1);
  const forward=i<11?pill(({6:'학생 활동 열기',8:'Part 2 시작',9:'꾸미기 열기',10:'작품 공유'})[i]||'다음',advance,{id:'next-stage'}):null;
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
