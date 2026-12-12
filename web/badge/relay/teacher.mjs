import {el} from '../kma/ui.mjs';
import {stamp} from '../kma/record.mjs';
import {badge,tag,pill,icon,source,studioURL} from './visuals.mjs';

// The class can finish the same task while the teacher goes over the answer.
export const stages=[0,1,2,2,3];
const slides=[
  ['도입',5,'키링이 직접 기온을 잴까요?','키링에 보이는 숫자는 어디에서 왔을까요?',
    '“이 키링을 우리 운동장에 가져가면 숫자가 바로 바뀔까요?” 짝과 생각을 나누게 해 주세요. 이따 관측한 곳과 시각을 확인합니다.'],
  ['관측',5,'어디서, 언제 잰 값일까요?','관측소의 센서가 기온과 습도를 재고, 장소와 시각을 함께 기록해요.',
    '사진은 관측 장비의 예시입니다. 오늘 쓸 자료는 선택한 국내 관측소의 기상청 기록입니다. 운동장 기온을 알려면 그곳에서 실제로 측정해야 해요. 모둠마다 한 기기로 시작하고 첫 학생만 카드를 봅니다.'],
  ['전달',15,'날씨 한 줄을 전달해요','두세 명이 기기 한 대를 번갈아 사용해요.',
    '관측소 역할은 기온만 말하고 카드를 넘깁니다. 서버 역할은 짝에게 더 필요한 정보를 물어 기록을 찾습니다. 웹앱 역할은 받은 값과 단위를 짝지어요. 두 명이면 첫 학생이 웹앱 역할도 맡습니다.'],
  ['정리',5,'관측 시각과 수신 시각은 같을까요?','모둠 화면에서 두 시각을 비교해 보세요.',
    '관측 시각은 센서가 값을 잰 때, 수신 시각은 모둠이 웹앱에서 기록을 받은 때입니다. 두 시각이 같은 분일 수도 있어요. 키링에 보낼 때는 선택한 관측 시점의 숫자가 담깁니다.'],
  ['꾸미기',15,'내 키링에 날씨를 담아요','날씨를 확인하고, 나만의 표정과 움직임도 만들어 보세요.',
    '관측 기록을 확인한 모둠부터 꾸미기를 시작합니다. 날씨와 표정은 각각 미리 보고 원하는 화면을 골라 보내세요. 전송이 끝나면 실제 키링에서 확인합니다.']
];
export function counts(container,groups){
  const progress=groups.map(g=>el('span',{class:'group '+(g.received?'complete':'')},g.num+'모둠',
    el('b',{},g.received?'전달 완료':g.matched?'기록 찾음':g.identified?'장소·시각 찾는 중':'참여')));
  const summary=el('span',{class:'meter'},'참여 '+groups.length+'모둠',
    tag('','기록 찾음 '+groups.filter(g=>g.matched).length),
    tag('','전달 완료 '+groups.filter(g=>g.received).length));
  container.replaceChildren(el('summary',{},summary,icon('down',16)),
    el('div',{class:'roster'},...(progress.length?progress:['학생이 입장하면 여기에 표시돼요.'])));
}
function flow(items){
  const list=el('div',{class:'flow'});
  items.forEach(([symbol,name,action],i)=>{
    if(i)list.append(icon('arrow',24));
    list.append(el('div',{class:'role'},el('span',{class:'role-icon'},icon(symbol,30)),
      el('h2',{},name),tag('',action)));
  });
  return list;
}
function visual(i,row,book){
  switch(i){
    case 0:case 4:
      return el('div',{class:'sky'},el('div',{class:'float-set'},
        tag('felt cloud',''),tag('felt star',''),tag('spark a',''),tag('spark b',''),badge(row)));
    case 1:
      return el('figure',{class:'station-photo'},
        el('img',{src:'/badge/art/observation-station.webp',alt:'울타리 안에 설치된 자동기상관측 장비',width:960,height:627}),
        el('figcaption',{},'미국 스털링 자동기상관측소 · ',
          el('a',{href:'https://www.weather.gov/asos',target:'_blank',rel:'noopener noreferrer'},'NOAA/NWS ↗')));
    case 2:
      return flow([['station','관측소','기온만 말하고 넘겨요'],['server','서버','장소와 시각을 물어봐요'],['app','웹앱','숫자와 단위를 연결해요']]);
    case 3:
      return el('div',{class:'journey'},
        flow([['station','관측소','센서로 측정'],['server','기상청 서버','기록 보관'],['app','웹앱','기록 불러오기'],['mark','키링','화면에 표시']]),
        el('div',{class:'evidence'},tag('',row.station+' 관측소'),tag('',stamp(row.observedAt)),
          tag('',row.temp+'°C · '+row.rh+'%'),source(book,book.mode==='archive'?'기상청 보관 기록':'기상청 원본')));
  }
}
export function teacher({room,row,draft,move,send,status}){
  const i=stages[draft.slide]===room.stage?draft.slide:stages.indexOf(room.stage);
  const [name,mins,title,line,detail]=slides[i];
  const groups=el('details',{id:'groups'});counts(groups,room.groups);
  const nav=el('nav',{class:'slides','aria-label':'수업 순서'},...slides.map(([label],n)=>
    el('button',{type:'button',disabled:stages[n]>room.opened+1,'aria-current':n===i?'step':null,
      onclick:()=>move(n)},tag('index',String(n+1)),label)));
  const screen=el('section',{class:'lesson-slide slide-'+i},
    el('div',{class:'question'},tag('eyebrow',name+' · '+mins+'분'),el('h1',{},title),el('p',{},line)),visual(i,row,room.report));
  const back=el('button',{type:'button',class:'text-link',disabled:i===0,id:'previous-stage',onclick:()=>move(i-1)},icon('back',17),'이전');
  const next=i<4?pill(['관측 시작','전달 시작','함께 정리','꾸미기 열기'][i],()=>move(i+1),{id:'next-stage'}):
    el('a',{class:'action',href:studioURL(room),id:'demo'},'꾸미기 시연',icon('arrow',18));
  const notes=el('details',{class:'teacher-note'},el('summary',{},icon('board',18),'교사 메모',icon('down',14)),el('p',{},detail));
  return el('div',{class:'dashboard'},nav,screen,
    el('div',{class:'controls'},notes,el('div',{class:'paging'},back,next)),status,groups,
    el('button',{id:'close-class',class:'text-link',type:'button',onclick:()=>{
      if(confirm('수업을 종료할까요?'))send('close');
    }},'수업 종료'));
}
