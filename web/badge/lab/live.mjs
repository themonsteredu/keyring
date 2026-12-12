import {el,btn} from '../kma/ui.mjs';
import {sites} from '../kma/record.mjs';
import {tag,icon} from '../relay/visuals.mjs';
import {hh} from './model.mjs';
import {evidence} from './evidence.mjs';
import {rounds,claim,mystery,cities,visibility,dateOf,outcome,series,response,check,news} from './live-model.mjs';

const host=[
  '진지하게 읽고, “잠깐!”이 들리면 “99%가 일곱 번이나 나왔는데요?”라고 되물어 보세요.',
  '“한 조건씩만 보면 어느 지점도 후보가 될까요?”라고 물어보세요.',
  '예측을 마감한 뒤, 가장 멀리 떨어진 두 예측을 골라 왜 그날을 골랐는지 들어 보세요.',
  '“AI는 기온과 습도가 비슷한 세 날을 찾아 그다음 날 기온을 평균했어요. 어떤 자료를 더 주면 좋을까요?”',
  '모둠이 읽은 뉴스를 듣고 사실인지 맞혀 보세요. 판정 뒤에는 모둠이 두 수치로 증명합니다.'
];
const ask=[
  '방송을 반박할 시각을 찾고 04시와 시정을 비교하세요.',
  '두 조건을 모두 만족하는 곳은 어디인가요?',
  '비교할 아침을 고르고 9월 9일 오전 9시 기온을 예상하세요.',
  '실제 기온에서 얼마나 빗나갔나요? 차이는 양수나 0으로 써요.',
  '두 시각을 골라 사실 또는 그럴듯한 오보를 만드세요.'
];
const discuss=[
  '같은 습도로 보이는 거리를 단정할 수 있나요?',
  '다른 두 관측소를 제외한 이유는 무엇인가요?',
  '그날과 오늘이 어떻게 비슷한가요?',
  '내일도 같은 쪽이 더 정확할까요?',
  '지목되면 뉴스처럼 읽고, 판정 뒤 실제 기록을 밝혀 주세요.'
];
const unlock=['나머지 4개 기록','07시 기록','7일 기온 요약','AI가 고른 3일','첫 시각 기록'];
const send=(ctx,cmd,extra={},done)=>ctx.send('live',{round:ctx.room.live.round,cmd,...extra},done);
const row=(...kids)=>el('div',{class:'air-line'},...kids);
const words=(txt,cls='')=>el('p',{class:cls},txt);
const action=(text,id,fn,cls='action')=>btn(text,fn,{id,class:cls});
const brief=(n)=>n<=2?words(n===1?claim:mystery,'air-quote display'):null;
function head({room}){
  const {round:n,revealed}=room.live,[title,job,mins]=rounds[n-1];
  return el('header',{class:'air-head'},
    el('div',{},row(tag('air-light',room.role==='solo'?'연습 방송':n===5&&revealed?'방송 종료':'ON AIR'),tag('air-job',job+'  ·  '+mins+'분')),
      el('h1',{},n+'R　'+title)),
    el('ol',{'aria-label':'방송 진행 순서'},...rounds.map(([label],i)=>el('li',{'aria-current':i+1===n?'step':null,
      class:i+1<n?'past':'',title:label},i+1<n?icon('check',17):String(i+1)))));
}
function board(room){
  const {live:l,me}=room;
  const final=l.round===5&&l.revealed;
  const best=l.board[0]?.score;
  return el('div',{id:'air-scoreboard',class:'air-scores'},el('strong',{},icon('people',19),final?'최종 점수':'점수판'),
    el('div',{id:'score-scroll',class:'air-scroll'},...l.board.map(x=>el('span',{class:x.num===me?.num?'mine':''},
      final&&x.score===best&&best>0?(l.board[1]?.score===best?'공동 1위  ':'1위  '):'',x.num+'모둠',el('b',{},x.score+'점')))));
}
export function updateBoard(main,room){
  main.querySelector('#air-scoreboard')?.replaceWith(board(room));
  const total=main.querySelector('#air-count');
  if(total)total.textContent=room.live.queue.length+'모둠 도전';
}
function panels(ctx,primary,secondary,tail){
  const {room,status}=ctx;
  return el('div',{class:'air','data-round':room.live.round},head(ctx),
    el('div',{class:'air-grid'},primary,secondary),status,tail,room.role==='solo'?null:board(room));
}
function inputForm(ctx){
  const {room,memo,draft,note}=ctx,{round:n,hint}=room.live;
  const key='broadcast'+n,values={...draft[key]};
  const form=el('form',{class:'air-compose'});
  const preview=el('p',{class:'air-sample',id:'news-line','aria-live':'polite'});
  const update=()=>{
    if(n!==5)return;
    const b=body();
    preview.textContent=b.from>=b.to?'끝 시각을 더 늦게 골라 주세요.':
      values.amount==null||values.amount===''?'변화량을 입력하면 원고가 완성돼요.':news(room.station,b).line;
    document.getElementById('air-amount')?.setAttribute('step',b.metric==='rh'?1:.1);
    const unit=form.querySelector('[data-unit=amount]');if(unit)unit.textContent=b.metric==='rh'?'%p':'°C';
  };
  function field(name,label,options,{unit='',step=.1,max=100,min=0,initial=''}={}){
    const attrs={id:'air-'+name,name,required:true,'aria-label':label};
    const control=options?el('select',attrs,...options.map(([k,v])=>new Option(v,k))):
      el('input',{...attrs,type:'number',step,min,max,inputmode:'decimal',placeholder:'?'});
    control.value=values[name]??initial;
    if(control.value===''&&options)control.selectedIndex=0;
    values[name]=control.value;
    control.addEventListener(options?'change':'input',()=>{
      values[name]=control.value;memo({[key]:values});note();update();
    });
    return el('label',{},tag('',label),el('span',{class:'air-input'},control,unit?el('b',{'data-unit':name},unit):null));
  }
  function body(){
    return Object.fromEntries(Object.entries(values).map(([k,v])=>[k,k==='up'?v==='up':['city','winner','metric'].includes(k)?v:Number(v)]));
  }
  const blank=['','선택'];
  if(n===1)form.append(row(field('hour','반박할 시각',[blank,...visibility.filter(v=>hint||[2,4,6].includes(v.h)).map(v=>[v.h,hh(v.h)])]),
    field('gap','04시와 차이',null,{unit:'km',max:30})));
  if(n===2)form.append(field('city','관측소',[blank,...cities.map(k=>[k,sites[k]])]),row(field('rise','기온 상승',null,{unit:'°C',max:30}),field('drop','습도 하락',null,{unit:'%p',step:1})));
  if(n===3){
    const hist=series(room.station);
    const opts=hist.slice(0,-1).map(([t,rh],i)=>[i,dateOf(i)+' · '+t+'°C / '+rh+'%']).reverse();
    form.append(field('sample','참고한 아침',[blank,...opts]),field('temp','9월 9일 예측',null,{unit:'°C',min:-50,max:60}));
  }
  if(n===4)form.append(row(field('human',room.live.forecast?'우리 오차':'전날 기준 오차',null,{unit:'°C',max:120}),
      field('model','AI 오차',null,{unit:'°C',max:120})),
    field('winner','더 가까운 쪽',[blank,...Object.entries({...outcome,...(!room.live.forecast?{team:'전날 기준'}:{})})]));
  if(n===5){
    const hours=Array.from({length:24},(_,i)=>[i,hh(i)]);
    form.append(row(field('from','처음',hours.slice(0,-1),{initial:9}),field('to','끝',hours.slice(1),{initial:13}),
      field('metric','항목',[['temp','기온'],['rh','습도']])),
      row(field('amount','변화량',null,{step:values.metric==='rh'?1:.1,unit:'°C'}),field('up','방향',[['up','상승'],['down','하락']])),preview);
    update();
  }
  form.append(el('button',{class:'action',type:'submit',id:'air-submit'},icon('mic',19),['잠깐! 도전','추리 결과 보내기','예측 확정하기','판정 보내기','방송 원고 보내기'][n-1]));
  form.onsubmit=e=>{
    e.preventDefault();
    const b=body();
    if(n===5&&b.from>=b.to)return note('끝 시각을 더 늦게 골라 주세요.',true);
    const fact=n===5?news(room.station,b):null;
    const line=fact?[fact.line,(fact.truth?'사실':'오보')+' · '+fact.proof].join(' '):'';
    send(ctx,'submit',{body:b},()=>{if(line)memo({script:line});});
  };
  return form;
}
function result(room,entry){
  const r=check(room.station,room.live,entry);
  const label=room.live.round===5&&entry?.guess!=null?
    (room.role==='solo'?'내 판정':'선생님 판정')+' · '+(entry.guess?'사실':'오보')+(entry.guess===r.truth?' 적중!':' 빗나감!'):
    r.ok==null?'관측 기록':r.ok?'근거 확인 완료':'다시 확인할 부분';
  return el('div',{class:'air-result',id:'air-proof'},el('b',{},label),words(r.text));
}
function guess(ctx,entry){
  const choose=value=>send(ctx,'guess',{num:entry.num,guess:value});
  return row(action('사실이에요','guess-true',()=>choose(true)),action('오보예요','guess-false',()=>choose(false),'action outline'));
}
export function liveStudent(ctx){
  const {room,memo,redraw}=ctx,{live:l}=room,n=l.round,solo=room.role==='solo';
  const mine=l.queue.find(x=>x.num===room.me.num),on=l.queue.find(x=>x.num===l.spot);
  const showing=n===5&&on?on:mine,called=mine&&mine===on;
  const box=el('section',{class:'air-task'},brief(n));
  if(!mine&&!l.revealed)box.append(words(ask[n-1],'air-ask'),inputForm(ctx));
  else{
    if(mine)box.append(tag('air-job',solo?'내 답변':called?'지금 우리 모둠 차례예요!':(l.queue.indexOf(mine)+1)+'번째 도전 접수'),
      words(response(room.station,n,mine.body),'air-selected display'));
    if(n===5&&on&&!called)box.append(tag('air-job',on.num+'모둠 방송'),words(response(room.station,n,on.body),'air-sample'));
    if(l.revealed||showing?.guess!=null)box.append(result(room,showing));
    if(!l.revealed)box.append(words(discuss[n-1],'air-ask'));
    if(solo&&n===5&&mine&&!l.revealed)box.append(guess(ctx,mine));
    if(l.revealed&&n===5)box.append(words('내가 가장 잘한 역할과 그 이유를 짝에게 말해 보세요.'));
  }
  if(solo){
    if(l.revealed)box.append(n===5?action('Part 2 시작','part-two',()=>{memo({partTwo:true});redraw();}):
      action('다음 라운드','air-next',()=>send(ctx,'next')));
    else if(!l.hint&&(n<5||mine))box.append(action(unlock[n-1]+' 보기','air-hint',()=>send(ctx,'hint'),'text-link'));
  }else box.append(row(tag('air-credit',l.queue.length+'모둠 도전'),l.spot&&!called?tag('air-job',l.spot+'모둠 발표 중'):null));
  const counter=box.querySelector('.air-credit');if(counter)counter.id='air-count';
  const tail=solo?action('처음부터 다시','restart',()=>{if(confirm('처음부터 연습할까요?'))ctx.reset();},'text-link'):null;
  return panels(ctx,evidence(room,showing),box,tail);
}

function teacherDesk(ctx,entry){
  const {room}=ctx,l=room.live,n=l.round;
  const side=el('section',{class:'air-task air-desk'},row(el('h2',{},'도전 순서'),tag('air-job',l.queue.length+' / '+l.board.length+'모둠')));
  const queue=el('div',{class:'air-queue air-scroll',id:'queue-scroll'});
  for(const [i,x] of l.queue.entries()){
    const called=x.num===l.spot;
    queue.append(btn('',()=>send(ctx,'spot',{num:x.num}),{
      'aria-pressed':String(called),'data-team':x.num,'aria-label':x.num+'모둠 지목',
      disabled:called||n===3&&!l.revealed}));
    queue.lastChild.append(tag('',(i+1)+'번'),el('b',{},x.num+'모둠'),
      tag('',n===3&&l.revealed?x.body.temp+'°C':x.score?x.score+'점':x.guess!=null?'판정 완료':''));
  }
  if(!l.queue.length)queue.append(words(l.revealed?'이번 라운드는 제출 없이 마쳤어요.':'첫 도전을 기다리고 있어요.','air-empty'));
  side.append(queue);
  if(n===3&&!l.revealed)side.append(words('예측을 마감하면 각 모둠의 숫자가 열려요.','air-tip'));
  if(entry){
    const b=entry.body;
    side.append(tag('air-job',entry.num+'모둠  ·  발표 중'),
      words(response(room.station,n,b),'air-selected display'));
    if(n===5&&entry.guess==null&&!l.revealed)side.append(guess(ctx,entry));
    if(l.revealed||entry.guess!=null)side.append(result(room,entry));
    if(n!==5||entry.guess!=null||l.revealed){
      side.append(el('div',{class:'air-grade','aria-label':'모둠 발표 점수'},
        ...['취소','근거 1점','설명까지 2점'].map((label,score)=>btn(label,()=>send(ctx,'award',{num:entry.num,score}),
          {'aria-pressed':String(score===entry.score),'data-score':score,disabled:entry.score===score}))));
    }
  }else if(l.revealed&&n<=4)side.append(result(room));
  else if(!l.revealed&&n!==3)side.append(words('모둠을 눌러 발표 기회를 주세요.','air-tip'));
  if(n===5&&l.revealed){
    const top=l.board[0]?.score,winners=l.board.filter(x=>x.score===top);
    side.append(words(top?(winners.length>1?'공동 ':'')+'1위  ·  '+winners.map(x=>x.num+'모둠').join(', ')+'  '+top+'점':'오늘 가장 잘한 역할을 이야기해 보세요.','air-winner display'));
  }
  return side;
}
export function liveTeacher(ctx){
  const {room,move}=ctx,l=room.live,n=l.round,entry=l.queue.find(x=>x.num===l.spot);
  const hostPanel=el('section',{class:'air-host'},tag('air-job',n===1?'기상캐스터 원고':n===5?'모둠 생방송':sites[room.station]+' 관측소'));
  if(n===4)hostPanel.replaceChildren(tag('air-job','AI 예측 검증'));
  if(n===2)hostPanel.replaceChildren(tag('air-job','익명의 관측 기록'));
  hostPanel.append(brief(n)??words(n===4?'누가 실제 기온에 더 가까웠을까요?':n===5?'이 뉴스, 사실일까요?':ask[n-1],'air-quote display'));
  if(n===1&&!l.hint&&!l.revealed)hostPanel.append(el('div',{class:'air-mic'},icon('mic',46),tag('display','잠깐!'),tag('','숫자로 뉴스를 멈춰 보세요.')));
  else hostPanel.append(evidence(room,entry));
  const bar=el('div',{class:'air-controls'},action('직업 소개','previous-stage',()=>move(6),'text-link'),
    el('details',{id:'air-script'},el('summary',{},'강사 멘트'),words(host[n-1])),
    el('div',{class:'air-spacer'}));
  if(!l.revealed){
    if(!l.hint&&(n!==5||entry))bar.append(action(unlock[n-1]+' 공개','air-hint',()=>send(ctx,'hint'),'action outline'));
    bar.append(action(n===3?'예측 마감':n===5?'최종 점수 공개':'마감 · 해설 공개','air-reveal',()=>{
      if(l.queue.length<l.board.length&&!confirm('아직 답을 보내지 않은 모둠이 있어요. 도전을 마감할까요?'))return;
      send(ctx,'reveal');
    }));
  }else bar.append(n===5?action('Part 2 시작','part-two',()=>move(9)):
    action(n===3?'4R · AI와 실제 기온 공개':(n+1)+'R · '+rounds[n][0],'air-next',()=>send(ctx,'next')));
  const shell=panels(ctx,hostPanel,teacherDesk(ctx,entry),bar);
  shell.append(el('footer',{},n===5&&l.revealed?tag('',''):action('2차시로 이동','air-skip',()=>{
    if(confirm('현재 방송을 보관하고 표정 코딩을 열까요?'))move(9);
  },'text-link'),action('수업 종료','close-class',()=>{if(confirm('모든 모둠의 수업을 종료할까요?'))ctx.send('close');},'text-link')));
  return shell;
}
