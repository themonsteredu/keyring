import {liveStudent} from './live.mjs';
export {updateBoard} from './live.mjs';
import {el} from '../kma/ui.mjs';
import {save} from '../kma/api.mjs';
import {icon,tag,pill,studioURL} from '../relay/visuals.mjs';
import {historyChart} from './graph.mjs';
import {stations,day,hh,extremes,defaults,active,outcomes,transitions,compile,rangeMatches,spread,peakHours,storyProblem,feedback} from './model.mjs';
import {feelings} from '../phrases.mjs';
import {drawGlow} from '../glow.mjs';
import {careerCards,film,roughDraft} from './careers.mjs';
import {observerStep} from './observation.mjs';
import {scan,review,debrief,recall} from './observer.mjs';

const wait=text=>el('p',{class:'waiting'},icon('time',18),text);
const dateLabel=day.replaceAll('-','.');
export function view(room,draft={}){
  if(room.live){
    if(room.role==='solo'){
      if(!draft.started)return 'intro';
      if(!draft.partTwo)return 'live';
    }else{
      if(room.stage===0)return 'intro';
      if(room.stage===1)return 'live';
    }
    return room.opened<3||!room.me.receipt?'experiment':'decorate';
  }
  if(!room.opened||(room.role==='solo'&&!draft.started&&!room.me.identified))return 'intro';
  if(!room.me.identified){
    const step=observerStep(draft);
    if(step!=='complete'||!draft.reportRead)return step;
    return 'range';
  }
  if(!room.me.matched||draft.editing)return 'news';
  if(room.opened<2||(room.role==='solo'&&!draft.partTwo&&!room.me.receipt))return 'pause';
  return room.opened<3||!room.me.receipt?'experiment':'decorate';
}
function introduction({room,draft,memo,redraw,status}){
  const solo=room.role==='solo';
  const media=el('div',{class:'solo-films'});
  if(solo){
    const player=el('div',{});
    const buttons=['네 직업 알아보기','원고 검토 시범'].map((label,n)=>el('button',{type:'button',class:'text-link',onclick:()=>{
      const active=player.dataset.index===String(n);
      player.querySelector('video')?.pause();player.replaceChildren();player.dataset.index=active?'':String(n);
      if(!active)player.append(film(n?'newsroom':'careers',label));
    }},icon('play',18),label));
    media.append(el('div',{},...buttons),player);
  }
  return el('section',{class:'task wait briefing'},tag('eyebrow','PART 1  ·  직업 탐색'),el('h1',{},'날씨 뉴스를 만드는 사람들'),
    careerCards({selected:draft.job??-1,pick:job=>memo({job})}),media,
    solo?pill('직무 체험 시작',()=>{memo({started:true});redraw();},{id:'start-career'}):wait('선생님이 활동을 열면 시작해요.'),status);
}
function range(ctx){
  const {room,draft,memo,note,send}=ctx;
  const graph=historyChart(room.station,{initial:draft.hour??12,onPick:hour=>memo({hour})});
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
  const gap=el('input',{type:'number',id:'gap',min:0,max:60,step:.1,inputmode:'decimal',value:draft.gap??'',placeholder:'?',oninput:()=>{memo({gap:gap.value});note();}});
  const submit=()=>{
    if(![draft.low,draft.high].every(Number.isInteger))return note('그래프에서 시각을 고른 뒤 해당 칸에 담아요.',true);
    if(!rangeMatches(data,draft.low,draft.high))return note(feedback.RANGE,true);
    if(!gap.value||Number(gap.value)!==spread(data))return note(feedback.DIFFERENCE,true);
    send('range',{low:draft.low,high:draft.high});
  };
  return [graph.panel,el('div',{class:'challenge'},tag('eyebrow','PART 1  ·  기상 데이터 분석가'),
    el('h1',{tabindex:'-1'},ctx.row.station+'에서 가장 더웠던 때는?'),el('p',{},'24개 정시 기록에서 최저·최고 기온을 찾아요.'),actions,
    el('label',{class:'gap-row',for:'gap'},tag('','두 기온의 차'),gap,'°C'),
    pill('분석 결과 확인',submit,{id:'compare'}),recall(draft))];
}
function byline(ctx){
  return dateLabel+'  ·  '+ctx.row.station+' 관측소';
}
function newsroom(ctx){
  const {room,draft,memo,note,send}=ctx;
  const data=stations[room.station];
  const {low,high}=extremes(data);
  const lo=draft.low??data.findIndex(r=>r[0]===low),hi=draft.high??data.findIndex(r=>r[0]===high);
  const peak=peakHours(data);
  const evidence=[[lo,'최저'],[12,'정오'],...peak.map(h=>[h,'최고'])];
  const facts=el('section',{class:'history proof'},
    tag('eyebrow','학교 방송부  ·  AI 초안 예시'),el('p',{class:'quote display'},roughDraft),
    el('strong',{},byline(ctx)),el('div',{class:'fact-list'},...evidence.map(([h,label])=>
      el('div',{},tag('',label),tag('',hh(h)),el('b',{},data[h][0]+'°C'),tag('',data[h][1]+'%')))),
    el('div',{class:'gap-result'},'두 기온의 차',el('b',{},spread(data)+'°C')),recall(draft));
  const scope=el('select',{id:'scope',onchange:()=>{memo({scope:scope.value});note();}},
    new Option('자료로 확인할 수 있는 내용',''),new Option('다음 날 날씨까지','forecast'),new Option('이날 관측한 날씨만','observed'));
  scope.value=draft.scope??'';
  const script=el('textarea',{id:'script',maxlength:160,rows:4,placeholder:'친구들이 들을 방송 문장을 써 보세요.',oninput:()=>{memo({script:script.value});note();}},draft.script??'');
  const add=text=>{
    if(script.value.length+text.length>160)return note('160자 이내로 줄여 주세요.',true);
    script.setRangeText(text,script.selectionStart,script.selectionEnd,'end');script.focus();
    memo({script:script.value});note();
  };
  const clips=el('div',{class:'fact-chips'},...[...peak.map(h=>h+'시'),high+'도',spread(data)+'도 차이'].map(text=>
    el('button',{type:'button',onclick:()=>add(text),'aria-label':text+' 넣기'},'+ '+text)));
  const submit=()=>{
    if(!scope.value)return note('이 표로 확인할 수 있는 내용을 골라 주세요.',true);
    const value=script.value.trim();
    const problem=storyProblem(data,{low:lo,high:hi,gap:spread(data),scope:scope.value,script:value});
    if(problem)return note(feedback[problem],true);
    // Only the completed milestone goes to the classroom. The edited script
    // stays in this team's tab for rehearsal and projection.
    send('read',{station:room.station,meaning:scope.value},()=>memo({editing:false,script:value,scope:scope.value,partTwo:false}));
  };
  return [facts,el('div',{class:'challenge script-editor'},tag('eyebrow','PART 1  ·  기상캐스터'),
    el('h1',{},'20초 뉴스로 고쳐 써요'),el('label',{for:'scope'},'이 표로 어디까지 알 수 있나요?'),scope,
    el('label',{for:'script'},'가장 더웠던 시각과 기온을 넣어 주세요.'),script,clips,
    pill('방송 원고 완성',submit,{id:'publish-script'}))];
}
function rehearsal(ctx){
  const {draft,room,memo,redraw}=ctx;
  const clock=el('output',{id:'countdown',class:'display'},'20초');
  let timer;
  function stop(label){
    clearInterval(timer);timer=null;
    run.textContent=label;stage.classList.remove('on-air');
  }
  const run=el('button',{type:'button',class:'action',id:'practice',onclick:()=>{
    if(timer){stop('다시 연습');clock.textContent='20초';return;}
    const end=performance.now()+20000;
    run.textContent='멈추기';clock.textContent='20초';stage.classList.add('on-air');
    timer=setInterval(()=>{
      if(!clock.isConnected)return clearInterval(timer);
      const left=Math.max(0,Math.ceil((end-performance.now())/1000));
      clock.textContent=left+'초';
      if(left===0)stop('다시 연습');
    },200);
  }},'방송 연습');
  const edit=el('button',{type:'button',class:'text-link',id:'edit-story',onclick:()=>{memo({editing:true});redraw();}},icon('pencil',17),'원고 수정');
  const stage=el('section',{class:'prompter'},el('div',{class:'studio-line'},icon('mic'),byline(ctx),clock),
    el('p',{id:'final-script',class:'display'},draft.script||'관측 자료를 바탕으로 원고를 작성해 주세요.'),el('div',{class:'rehearse'},run,edit));
  return [stage,el('div',{class:'challenge reflection-panel'},tag('eyebrow','PART 1  ·  직업 돌아보기'),el('h1',{},'어떤 일이 나와 맞았나요?'),
    careerCards({selected:draft.reflect??-1,pick:reflect=>memo({reflect}),reflect:true}),
    room.role==='solo'||room.opened>=2?pill('Part 2 시작',()=>{memo({partTwo:true});redraw();},{id:'part-two'}):wait('선생님이 2차시를 열면 이어서 활동해요.'))];
}
function experiment(ctx){
  const {room,draft,memo,note,send,view}=ctx;
  const data=stations[room.station],rules=structuredClone(draft.rules||defaults(data,draft.hot??extremes(data).high));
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
      const input=key==='normal'?null:el('input',{type:'number',id:'rule-'+key,step:key==='wet'?1:.1,min:0,max:key==='wet'?100:50,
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
    el('div',{class:'challenge'},tag('eyebrow','PART 2  ·  날씨 키링 코딩'),el('h1',{},'어떤 표정이 먼저 나올까요?'),
      draft.script?el('details',{class:'recall'},el('summary',{},'우리 모둠의 방송 원고'),el('p',{},draft.script)):null,
      priority,fields,result,use,studio,waiting)];
}
export function student(ctx){
  const {view,status,room}=ctx;
  if(view==='live')return liveStudent(ctx);
  if(view==='intro')return introduction(ctx);
  const isObservation=['scan','review','complete'].includes(view);
  const panels=({scan,review,complete:debrief,range,news:newsroom,pause:rehearsal,experiment,decorate:experiment})[view](ctx);
  return el('section',{class:'activity-card '+(isObservation?'observation ':'')+view},...panels,status,room.role==='solo'?el('button',{type:'button',id:'restart',class:'text-link',
    onclick:()=>{if(confirm('내 활동을 처음부터 다시 할까요?'))ctx.reset();}},icon('refresh',15),'다시 하기'):null);
}
