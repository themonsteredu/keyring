import {el} from '../kma/ui.mjs';
import {stamp} from '../kma/record.mjs';
import {badge,icon,pill,source,studioURL,tag} from './visuals.mjs';
import {placeValues} from './units.mjs';

function trail(index){
  const nav=el('nav',{class:'trail','aria-label':'날씨 기록의 이동 경로'});
  ['관측소','서버','웹앱'].forEach((name,i)=>{
    if(i)nav.append(icon('chev',15));
    nav.append(el('span',{'aria-current':i===index?'step':null,class:i<index?'past':''},
      icon(i<index?'check':['station','server','app'][i],17),name));
  });
  return nav;
}
function ticket(row,book){
  const cell=(type,title,value,unit)=>el('div',{class:'reading '+type},
    el('span',{},icon(type,19),title),el('strong',{class:'big'},String(value),el('small',{},unit)));
  return el('div',{class:'ticket-card'},
    el('div',{class:'ticket-line'},el('strong',{},icon('pin',18),row.station+' 관측소'),tag('observed',stamp(row.observedAt))),
    el('div',{class:'numbers'},cell('temp','기온',row.temp,'°C'),cell('drop','습도',row.rh,'%')),
    source(book,book.mode==='archive'?'기상청 보관 기록':'기상청 관측표'));
}
const waiting=text=>el('p',{class:'waiting'},icon('time',17),text);

function search({room,row,memo,draft,send,note}){
  const place=el('select',{id:'station-pick',required:true,onchange:e=>memo({place:e.target.value})},
    new Option('관측소 선택',''),...room.report.rows.map(r=>new Option(r.station,r.id)));
  place.value=draft.place||'';
  const hour=el('input',{id:'hour-pick',type:'text',inputmode:'numeric',maxlength:2,autocomplete:'off',required:true,
    value:draft.hour||'',placeholder:'0~23','aria-label':'관측 시각, 0시부터 23시',
    oninput:e=>{e.target.value=e.target.value.replace(/[^0-9]/g,'');memo({hour:e.target.value});}});
  const peek=el('details',{class:'peek'},el('summary',{},'카드 다시 보기'),ticket(row,room.report));
  async function submit(event){
    event.preventDefault();
    const value=Number(hour.value);
    if(!place.value){place.focus();return note('관측소를 골라 주세요.',true);}
    if(!hour.value||value>23){hour.focus();return note('0부터 23까지 입력해 주세요.',true);}
    peek.open=false;
    const date=row.observedAt;
    const at=date.slice(0,11)+String(value).padStart(2,'0')+date.slice(13);
    await send('lookup',{station:place.value,at});
  }
  return el('form',{class:'lookup',novalidate:true,onsubmit:submit},
    el('div',{class:'query'},
      el('div',{class:'date'},icon('time',18),stamp(row.observedAt).slice(0,10)),
      el('div',{class:'fields'},
        el('label',{for:'station-pick'},'관측소',place),
        el('label',{for:'hour-pick'},'관측 시각',el('span',{class:'hour'},hour,'시')))),
    el('button',{class:'action',type:'submit',id:'lookup'},'기록 찾기',icon('arrow')),peek);
}

export function student(ctx){
  const {room,row,view,send,status,reset}=ctx,solo=room.role==='solo';
  const card=el('section',{class:'task '+view});
  const title=text=>el('h1',{},text);
  const ring=()=>el('div',{class:'ring-stage'},badge(row));
  if(view==='wait'){
    card.append(tag('eyebrow','오늘의 질문'),title('키링이 직접 기온을 잴까요?'),ring(),waiting('수업을 기다리고 있어요'));
  }else if(view==='ticket'){
    card.append(trail(0),title(solo?'장소와 시각을 기억해요':'짝에게 기온만 말해 주세요'),
      ticket(row,room.report),pill(solo?'기록 찾으러 가기':'짝에게 넘기기',
        ()=>send('identify',{source:'station'}),{id:'pass'}));
  }else if(view==='search'){
    card.append(trail(1),title(solo?'어디서 몇 시에 쟀나요?':'짝에게 장소와 시각을 물어봐요'),search(ctx));
  }else if(view==='found'){
    card.append(trail(1),title('기록을 찾았어요'),ticket(row,room.report),waiting('선생님이 다음 활동을 열면 시작해요'));
  }else if(view==='place'){
    card.append(trail(2),title('숫자를 알맞은 단위에 놓아요'),placeValues(ctx));
  }else{
    const obs=stamp(row.observedAt),received=stamp(room.me.receipt.receivedAt);
    const time=obs.slice(0,10)===received.slice(0,10)?received.slice(-5):received;
    card.append(el('div',{class:'success'},icon('check',18),'전달 완료'),title(row.station+'의 날씨가 도착했어요'),
      ring(),el('div',{class:'stamps'},tag('','관측 '+obs),tag('','수신 '+time)),
      view==='studio'?el('a',{id:'decorate',class:'action',href:studioURL(room)},'내 키링 꾸미기',icon('arrow')):
        waiting('곧 키링 꾸미기를 시작해요'),
      el('div',{class:'under'},source(room.report,room.report.mode==='archive'?'기상청 보관 기록':'기상청 원본'),
        solo?el('button',{type:'button',class:'text-link',id:'restart',onclick:reset},icon('refresh',15),'다시 하기'):null));
  }
  card.append(status);
  return card;
}
