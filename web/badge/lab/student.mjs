import {el} from '../kma/ui.mjs';
import {save} from '../kma/api.mjs';
import {badge,icon,tag,pill,studioURL} from '../relay/visuals.mjs';
import {historyChart} from './graph.mjs';
import {stations,day,hh,extremes,hours,defaults,active,outcomes,transitions,compile} from './model.mjs';
import {feelings} from '../phrases.mjs';
import {drawGlow} from '../glow.mjs';

const wait=text=>el('p',{class:'waiting'},icon('time',18),text);
export function view(room){
  if(!room.opened)return 'intro';
  if(!room.me.identified)return 'range';
  if(!room.me.matched)return 'limit';
  if(room.opened<2)return 'pause';
  return room.opened<3||!room.me.receipt?'experiment':'decorate';
}
function range(ctx){
  const {room,draft,memo,note,send}=ctx;
  const graph=historyChart(room.station,{initial:draft.hour??9,onPick:hour=>memo({hour})});
  const data=stations[room.station];
  const actions=el('div',{class:'extreme-actions'});
  function marker(key,label){
    const value=el('span',{class:'display'});
    const refresh=()=>{
      const n=draft[key];
      value.textContent=Number.isInteger(n)?hh(n)+'  ·  '+data[n][0]+'°C':'시각 선택';
    };
    const b=el('button',{type:'button',id:'pick-'+key,onclick:()=>{memo({[key]:graph.hour});refresh();note();}},
      tag('',label),value);
    refresh();return b;
  }
  actions.append(marker('low','최저 기온'),marker('high','최고 기온'));
  const submit=()=>{
    if(![draft.low,draft.high].every(Number.isInteger))return note('그래프에서 시각을 고른 뒤 해당 칸을 눌러요.',true);
    send('range',{low:draft.low,high:draft.high});
  };
  return [graph.panel,el('div',{class:'challenge'},tag('eyebrow','1차시  ·  자료 탐구'),
    el('h1',{},'가장 선선한 때와 더운 때를 찾아요'),el('p',{},'그래프에서 시각을 고르고 아래 칸에 담아요.'),actions,
    pill('두 시각 비교하기',submit,{id:'compare'}))];
}
function threshold(ctx){
  const {room,draft,memo,note,send,view}=ctx;
  const data=stations[room.station];
  const {low,high}=extremes(data),lo=draft.low??data.findIndex(r=>r[0]===low),hi=draft.high??data.findIndex(r=>r[0]===high);
  const graph=historyChart(room.station,{initial:hi,allowHumidity:false});
  const count=el('output',{class:'display',id:'hour-count'}),value=el('output',{class:'display'});
  const cut=el('input',{type:'range',min:Math.floor(low),max:Math.ceil(high),step:.5,value:draft.hot??Math.round((low+high)/2),
    id:'hot',disabled:view==='pause','aria-label':'분홍 눈이 켜질 최저 기온',oninput:()=>{memo({hot:Number(cut.value)});update();note();}});
  function update(){
    graph.cut(Number(cut.value));value.textContent=cut.value+'°C 이상';
    count.textContent=hours(data,Number(cut.value))+'회';
  }
  const submit=()=>{
    const hot=Number(cut.value);memo({hot});
    send('limit',{hot});
  };
  update();
  const compare=el('div',{class:'comparison'},...[[lo,'최저'],[hi,'최고']].map(([h,label])=>
    el('div',{},tag('',label+'  '+hh(h)),el('b',{class:'display'},data[h][0]+'°C · '+data[h][1]+'%'))));
  return [graph.panel,el('div',{class:'challenge'},tag('eyebrow','1차시  ·  기준 설계'),
    el('h1',{},view==='pause'?'나의 기준을 정했어요':'분홍 눈을 4~7번만 켜려면?'),compare,
    el('div',{class:'cut'},el('div',{},value,count),cut),
    view==='pause'?wait('2차시가 열리면 실험을 시작해요'):pill('이 기준으로 실험하기',submit,{id:'set-limit'}))];
}
function experiment(ctx){
  const {room,draft,memo,note,send,view}=ctx;
  const data=stations[room.station],rules=structuredClone(draft.rules||defaults(data,draft.hot));
  const face=el('canvas',{width:368,height:368,'aria-label':'표정 미리보기'});
  const preview=el('div',{class:'preview-face'},face);
  const time=tag('display',''),reading=tag('display',''),reason=tag('reason','');
  const move=el('input',{type:'range',min:0,max:23,value:9,step:1,'aria-label':'실험 시각',oninput:()=>{stop();render(Number(move.value));}});
  const result=el('div',{class:'outcome',role:'status'});
  const bars=el('div',{class:'outputs','aria-label':'시각별 표정 결과'});
  const fields=el('div',{class:'code-lines'});
  const names={hot:'기온',cool:'기온',wet:'습도',normal:'그 외'};
  let hour=9,running=false,frame=0,origin=0;
  const run=el('button',{id:'play-day',class:'action',type:'button',onclick:()=>running?stop():begin()},'하루 재생 · 20초');
  const use=pill('내 규칙 저장',async()=>{
    if(!draft.played)return note('먼저 하루 동안 어떤 표정이 나오는지 확인해요.');
    const ok=await send('receive',{},()=>memo({done:true}));
    if(!ok)return;
  },{id:'use-rules'});
  const studio=el('a',{id:'decorate',class:'action',hidden:true},'내 키링 꾸미기',icon('arrow'));
  const waiting=wait('선생님이 꾸미기를 열면 이어서 만들어요.');
  const code='kma.program.'+room.code;
  function commit(){
    const accepted=room.me.receipt&&draft.done&&draft.played;
    use.hidden=Boolean(accepted);waiting.hidden=!(accepted&&view!=='decorate');studio.hidden=!(accepted&&view==='decorate');
    if(!studio.hidden){
      save(code,{program:compile(data,rules),station:room.station,day});
      const url=new URL(studioURL(room),location.origin);url.searchParams.set('tab','code');url.searchParams.set('day','1');
      studio.href=url.href;
    }
  }
  function render(h,phase=h){
    hour=h;move.value=h;time.textContent=hh(h);
    const [t,rh]=data[h],key=active(data[h],rules),mood=rules.faces[key];
    reading.textContent=t+'°C　'+rh+'%';
    reason.textContent=names[key]+(key==='normal'?'':' 조건')+' · '+feelings[mood].label;
    drawGlow(face,mood,phase);face.setAttribute('aria-label',feelings[mood].label+' 표정');
    for(const [i,b]of Array.from(bars.children).entries())b.classList.toggle('now',i===h);
  }
  function refresh(){
    const sequence=outcomes(data,rules);
    bars.replaceChildren(...sequence.map((v,i)=>el('span',{class:v,title:hh(i)+' · '+feelings[v].label})));
    const changed=transitions(sequence);
    result.textContent=draft.played?'표정 변화 '+changed+'회'+(draft.before!=null?' · 이전 '+draft.before+'회':''):'';
    commit();render(hour);
  }
  function edit(){
    stop();note();
    if(draft.played)memo({before:draft.count});
    memo({rules,played:false,done:false});refresh();
  }
  function stop(){
    running=false;cancelAnimationFrame(frame);run.textContent='하루 재생 · 20초';
  }
  function begin(){
    if(rules.cool>=rules.hot)return note('낮은 기온의 기준을 높은 기온보다 작게 정해요.',true);
    running=true;run.textContent='재생 멈추기';note();origin=performance.now();
    let prior=-1;
    function tick(now){
      if(!face.isConnected||!running)return;
      const elapsed=Math.max(0,now-origin),f=Math.floor(elapsed*.008);
      if(prior!==f){render(Math.min(23,Math.floor(elapsed*24/20000)),f);prior=f;}
      if(elapsed<20000){frame=requestAnimationFrame(tick);return;}
      stop();memo({rules,played:true,count:transitions(outcomes(data,rules))});refresh();
    }
    frame=requestAnimationFrame(tick);
  }
  const priority=el('select',{id:'priority','aria-label':'먼저 확인할 조건',onchange:()=>{rules.first=priority.value;lines();edit();}},
    new Option('기온 먼저','temp'),new Option('습도 먼저','wet'));
  priority.value=rules.first;
  function lines(){
    const order=rules.first==='wet'?['wet','hot','cool','normal']:['hot','cool','wet','normal'];
    fields.replaceChildren(...order.map((key,i)=>{
      const mood=el('select',{'aria-label':key+' 표정',onchange:()=>{rules.faces[key]=mood.value;edit();}},
        ...Object.entries(feelings).map(([v,f])=>new Option(f.label,v)));
      mood.value=rules.faces[key];
      const input=key==='normal'?null:el('input',{type:'number',id:'rule-'+key,step:key==='wet'?1:.5,min:0,max:key==='wet'?100:50,
        value:rules[key],'aria-label':key+' 기준',onchange:()=>{
          if(input.value===''||!input.validity.valid){input.value=rules[key];return note('기준값의 범위를 확인해요.',true);}
          rules[key]=Number(input.value);edit();
        }});
      return el('div',{class:'code-line '+key},tag('display',key==='normal'?'그 외':(i+1)+'  '+names[key]),input,
        key==='normal'?null:tag('',key==='wet'?'% 이상':key==='hot'?'°C 이상':'°C 이하'),mood);
    }));
  }
  lines();refresh();
  return [el('div',{class:'player'},tag('eyebrow',ctx.row.station+'  ·  '+day.replaceAll('-','.')),preview,
    el('div',{class:'simulation'},time,reading),reason,bars,move,run),
    el('div',{class:'challenge'},tag('eyebrow','2차시  ·  조건 실험'),el('h1',{},'어떤 표정이 먼저 나올까요?'),
      priority,fields,result,use,studio,waiting)];
}
export function student(ctx){
  const {row,view,status,room}=ctx;
  if(view==='intro')return el('section',{class:'task wait'},tag('eyebrow','오늘의 질문'),el('h1',{},'키링이 직접 기온을 잴까요?'),
    el('div',{class:'ring-stage'},badge(row)),wait('선생님과 함께 생각해 보세요.'),status);
  const panels=view==='range'?range(ctx):['limit','pause'].includes(view)?threshold(ctx):experiment(ctx);
  return el('section',{class:'activity-card '+view},...panels,status,room.role==='solo'?el('button',{type:'button',id:'restart',class:'text-link',
    onclick:()=>{if(confirm('내 활동을 처음부터 다시 할까요?'))ctx.reset();}},icon('refresh',15),'다시 하기'):null);
}
