import {referenceStation,stations} from '../lesson-data.mjs';
import {node,para,desc,title,dataTable,photo,kst,reviewLabel} from './views.mjs';

const slides=[
  ['광주 18°C, 무엇을 더 알아야 할까요?',
    '온도계는 공기의 온도를, 습도계는 공기의 상대습도를 측정해요. 같은 도시 안에서도 장소와 시각에 따라 센서 값이 달라져요.',
    '18°C가 우리 학교의 지금 기온인지 알려면 어떤 정보가 필요할까요?',
    '모둠별 관측소에서 오전 10시의 장소·기온·습도를 한 건의 기록으로 작성하세요.'],
  ['각 지점의 기록이 한곳에 모여요',
    '자동관측소는 장소와 관측 시각을 값에 붙여 통신망으로 보내요. 수집 서버는 여러 지점의 기록을 받아 같은 시각끼리 비교할 수 있게 해요.',
    '같은 10시인데 두 지점의 기온이 다르다면 무엇을 더 알아볼까요?',
    '모둠에서 기록을 전송해 보세요. 지도 위의 다른 관측소를 눌러 우리 지점과 비교하세요.'],
  ['튀는 값은 어떻게 점검할까요?',
    '오늘 검사할 특징은 10분 사이 기온 변화폭이에요. AI는 과거 사례 중 변화폭이 가장 가까운 세 건의 꼬리표를 보고 점검 후보를 찾아요. 실제 국지적인 변화도 있을 수 있어요.',
    'AI가 재확인을 제안했다면, 어떤 관측 기록이 우리 판단의 근거가 될까요?',
    '과거 사례에 꼬리표를 붙여 모델을 학습하고, 이웃 기록과 비교해 공개 또는 재확인 결정을 제출하세요.'],
  ['웹앱은 필요한 날씨를 어떻게 받을까요?',
    '날씨 서비스는 요청한 자료를 정해진 형식으로 돌려줘요. 프로그램끼리 요청과 응답을 주고받는 약속이 API예요. 화면을 연 시각과 값을 측정한 시각은 각각 기록해요.',
    '오전 10시에 잰 값을 나중에 내려받으면 어느 시각의 날씨를 보여줄까요?',
    '공개된 다른 모둠의 자료를 요청하세요. 응답에 담긴 관측 시각과 실제 수신 시각을 확인하세요.'],
  ['검토한 날씨를 내 키링에 담아요',
    '웹앱이 받은 기록의 기온·습도를 원형 화면에 나란히 배치해요. 배지에 저장한 영상에는 내보낸 당시의 값이 담겨요.',
    '친구에게 이 숫자가 어디에서 와서 내 키링까지 왔는지 설명할 수 있을까요?',
    '받은 기록으로 꾸미기를 열고, 날씨 화면이나 나만의 움직이는 표정·그림을 선택하세요.']
];
const suggestedMinutes=['0~7분','7~13분','13~25분','25~30분','30~45분'];
function submissions(teams,stage) {
  if (!teams.length) return desc('학생이 수업코드로 입장하면 모둠별 기록이 보여요.');
  if (stage===2) return dataTable(['모둠·지점','모둠 판단','근거'],teams.map(t=>[
    t.num+'모둠 · '+(t.observation?.name??'전송 전'),reviewLabel(t),t.review?.reason??'—'
  ]),'학급 품질 검토');
  if (stage>=3) return dataTable(['요청 모둠','공개 상태','받은 자료','실제 수신 시각'],teams.map(t=>[
    t.num+'모둠',reviewLabel(t),t.received?(t.requestedFrom?t.requestedFrom+'모둠 자료':'교사 제공 예시'):'대기',t.requestedAt?kst(t.requestedAt):'—'
  ]),'모둠별 요청과 응답');
  return dataTable(['모둠','관측 지점','관측 / 수집 시각'],teams.map(t=>[
    t.num+'모둠',t.observation?.name??'전송 전',t.sentAt?'10:00 / '+kst(t.sentAt):'—'
  ]),'학급 수집 현황');
}
export function teacherScene(room, mapOnly, map) {
  const step=room.stage;
  if (mapOnly) return node('div',{class:'card'},map(),submissions(room.teams,step));
  const [heading,concept,question,task]=slides[step];
  const content=node('div',{class:'teaching-notes'},
    node('p',{class:'kicker'},'45분 수업 · 권장 진행 '+suggestedMinutes[step]),title(heading),para(concept),
    node('div',{class:'prompt'},node('h3',{},'함께 생각하기'),para(question)),
    node('div',{class:'student-task'},node('h3',{},'지금 학생 활동'),para(task)));
  let visual;
  if (step===0) visual=photo();
  if (step===1) visual=map();
  if (step===2) {
    const rows=stations.map(s=>[s.name,s.before+'°C',s.temperature+'°C',
      Math.abs(s.temperature-s.before).toFixed(1)+'°C']);
    visual=node('div',{class:'visual-box'},node('h3',{},'같은 10분, 다른 변화'),desc('광주 수업용 모의 관측 기록'),
      dataTable(['지점','09:50','10:00','변화폭'],rows,'기온 변화폭'));
  }
  if (step>=3) {
    const team=room.teams.find(t=>t.review?.decision==='publish');
    const s=team?.observation??referenceStation;
    visual=node('div',{class:'visual-box'},node('h3',{},step===3?'요청과 응답 예시':'키링에 담을 기록'),
      desc(team?team.num+'모둠이 공개한 수업 자료':'교사용 기준 관측 예시'),
      node('div',{class:'ticket'},node('span',{},'요청'),node('strong',{},s.name+' · 10:00')),
      node('div',{class:'ticket'},node('span',{},'응답'),node('strong',{},s.temperature+'°C　'+s.humidity+'%')));
    if (step===4) visual.append(node('a',{class:'primary',href:'/badge/studio/?tab=weather&sample='+s.id,target:'_blank',rel:'noopener'},'키링 예시 열기'));
  }
  const main=node('div',{},node('section',{class:'card slide-grid'},content,visual));
  if (step>=1) main.append(node('section',{class:'card ledger'},node('h3',{},step===2?'모둠의 판단과 근거':'모둠 진행 현황'),submissions(room.teams,step)));
  return main;
}
