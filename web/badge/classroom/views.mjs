import {classStations} from '../lesson-data.mjs';

export const stageNames=['관측','전송·수집','AI 품질 검사','자료 요청','키링 꾸미기'];
export const node=(tag,attrs={},...children)=>{
  const item=document.createElement(tag);
  for (const [name,value] of Object.entries(attrs)) {
    if (value===undefined || value===null || value===false) continue;
    if (name==='class') item.className=value;
    else if (name.startsWith('on')) item.addEventListener(name.slice(2),value);
    else item.setAttribute(name,value===true?'':String(value));
  }
  item.append(...children.filter(child=>child!==null && child!==undefined));
  return item;
};
export const button=(text,onClick,attrs={})=>node('button',{type:'button',onclick:onClick,...attrs},text);
export const para=text=>node('p',{},text);
export const title=text=>node('h2',{},text);
export const desc=text=>node('p',{class:'muted'},text);
export function kst(stamp) {
  return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(stamp));
}
export function dataTable(headers, rows, label) {
  return node('div',{class:'table-wrap'},node('table',{'aria-label':label},
    node('thead',{},node('tr',{},...headers.map(h=>node('th',{scope:'col'},h)))),
    node('tbody',{},...rows.map(row=>node('tr',{},...row.map(cell=>node('td',{},cell)))))));
}
const positions=[[18,28],[51,23],[82,26],[17,76],[48,74],[83,73]];
export function classMap(teams, selected, onSelect) {
  const count=teams.filter(t=>t.sentAt).length;
  const board=node('div',{class:'campus','aria-label':'광주 모의 관측망 지도'});
  classStations.forEach((s,index)=>{
    const reporters=teams.filter(t=>t.station===s.id && t.sentAt);
    const observation=reporters[0]?.observation;
    const [x,y]=positions[index];
    const pin=button('',()=>onSelect(s.id),{class:'pin'+(reporters.length?' on-map':''),'aria-pressed':String(selected===s.id),
      'data-station':s.id,'aria-label':s.name+' '+(observation?observation.temperature+'도, '+reporters.length+'건':'도착한 자료 없음')});
    pin.style.left=x+'%';pin.style.top=y+'%';
    pin.append(node('span',{},s.name),node('strong',{},observation?observation.temperature+'°C':'대기'));
    board.append(pin);
  });
  const selectedSite=classStations.find(s=>s.id===selected);
  const subset=teams.filter(t=>t.station===selected && t.sentAt);
  let detail=desc('지도에서 관측소를 누르면 도착한 기록을 볼 수 있어요.');
  if (selectedSite) {
    detail=subset.length ? dataTable(['모둠','관측','기온·습도','검토'],subset.map(t=>[
      t.num+'모둠','10:00',t.observation.temperature+'°C · '+t.observation.humidity+'%',reviewLabel(t)]),selectedSite.name+' 수집 기록')
      : desc(selectedSite.name+'에서 도착한 기록을 기다리고 있어요.');
  }
  return node('div',{class:'map-panel'},node('div',{class:'map-heading'},node('h3',{},'학급 날씨 지도'),
    node('span',{},'수신 '+count+'건 · 수업용 모의 관측망')),board,detail);
}
export function reviewLabel(team) {
  return team.review ? (team.review.decision==='publish'?'공개':'재확인') : team.sentAt?'검토 전':'미전송';
}
export function photo() {
  return node('figure',{class:'station-photo'},node('img',{src:'/badge/art/observation-station.webp',width:960,height:627,
    alt:'잔디밭에 설치된 여러 기상 센서와 관측탑'}),
    node('figcaption',{},'미국 스털링 자동기상관측소 · ',node('a',{href:'https://www.weather.gov/asos',target:'_blank',rel:'noopener'},'NOAA/NWS')));
}
export function sensorTable(sensor) {
  return dataTable(['관측 시각','기온','습도'],[
    ['09:50',sensor.before+'°C',sensor.beforeHumidity===undefined?'—':sensor.beforeHumidity+'%'],
    ['10:00',sensor.temperature+'°C',sensor.humidity+'%']
  ],sensor.name+' 수업용 센서 기록');
}
