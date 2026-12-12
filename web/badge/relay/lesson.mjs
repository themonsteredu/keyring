import {saved,save} from '../kma/api.mjs';
import {el} from '../kma/ui.mjs';
import {brand,careerBrand,tag,icon} from './visuals.mjs';
import {student as originalStudent} from './student.mjs';
import * as originalTeacher from './teacher.mjs';

export function mount(initial,{call,key,lab=null}){
  const {teacher,stages,counts}=lab||originalTeacher;
  const student=lab?.student||originalStudent;
  const {role,code}=initial,teaching=role==='teacher',solo=role==='solo';
  const cache=key+'.'+code, draft=saved(cache,{});
  let room=initial,timer,polling=false,busy=false;
  const memo=fields=>{Object.assign(draft,fields);save(cache,draft);};
  const logo=lab?careerBrand:brand;
  const header=el('header',{class:'topline'},logo());
  const main=el('main',{id:'room',class:teaching?'board':'activity'});
  const status=el('p',{id:'action-status',role:'status','aria-live':'polite'});
  const sync=el('p',{id:'sync-state',role:'status'});
  const note=(message='',error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
  const link=el('button',{id:'copy-link',class:'text-link',type:'button'},icon('copy',16),'학생 링크');
  link.onclick=async()=>{
    const url=location.origin+'/badge/classroom/?code='+code;
    try{await navigator.clipboard.writeText(url);note('학생 링크를 복사했어요.');}catch{note(url);}
  };
  if(teaching)header.append(el('div',{class:'share'},tag('code-label','수업코드'),tag('display',code),link));
  else header.append(tag('team',solo?'혼자 탐구':room.me.num+'모둠'));
  if(teaching)header.querySelector('.display').id='room-code';
  for(const sheet of document.querySelectorAll('link[rel=stylesheet]')){
    if(!sheet.href.includes('/relay/')&&!(lab&&sheet.href.includes('/lab/')))sheet.disabled=true;
  }
  document.title=lab?(teaching?'교사용 수업':'진로·직업 체험')+' · 기상 뉴스룸':(teaching?'교사용 수업':'날씨 한 줄의 여행')+' · 키링 스튜디오';
  document.body.className=(lab?'relay lab ':'relay ')+(teaching?'teaching':'learning');
  document.body.replaceChildren(header,main,sync);

  function finish(){
    room.closed=true;clearTimeout(timer);save(key,null);save(cache,null);
    header.replaceChildren(logo());sync.textContent='';
    main.replaceChildren(el('section',{class:'finished'},el('h1',{id:'connection-title'},'수업이 종료됐어요'),
      el('a',{href:'/badge/',class:'action'},'첫 화면으로')));
  }
  function view(s){
    if(teaching)return s.stage;
    if(lab)return lab.view(s,draft);
    if(s.opened===0)return 'wait';
    if(!s.me.identified)return 'ticket';
    if(!s.me.matched)return 'search';
    if(s.opened<2)return 'found';
    if(!s.me.receipt)return 'place';
    return s.opened<3?'done':'studio';
  }
  function paint(){
    if(room.closed)return finish();
    sync.textContent='';note();
    const row=room.report.rows.find(r=>r.id===room.station);
    const ctx={room,row,draft,memo,send,note,status,view:view(room),move,reset,redraw:paint};
    const field=main.querySelector('.air-compose :focus')?.id;
    const opened=[...main.querySelectorAll('.air details[open]')].map(d=>d.id);
    const scroll=[...main.querySelectorAll('.air-scroll')].map(e=>[e.id,e.scrollTop]);
    const current=main.querySelector('.air')?.dataset.round;
    main.querySelector('video')?.pause();
    main.replaceChildren(teaching?teacher(ctx):student(ctx));
    if(current && current===main.querySelector('.air')?.dataset.round){
      for(const id of opened){const item=document.getElementById(id);if(item)item.open=true;}
      for(const [id,y] of scroll)document.getElementById(id)?.scrollTo(0,y);
      if(field)document.getElementById(field)?.focus({preventScroll:true});
    }
    if(lab)lab.afterRender?.(ctx);
    if(teaching&&room.stage===3){
      save('kma.receipt.'+code,{provider:room.report.provider,record:row,mode:room.report.mode,teacherPreview:true});
    }else if(room.me?.receipt){
      const receipt=room.me.receipt;
      save('kma.receipt.'+code,{...receipt,mode:room.report.mode,arrived:receipt.receivedAt});
    }
  }
  function reset(){
    if(busy)return;
    save(key,null);save(cache,null);location.reload();
  }
  function move(slide){
    if(busy||stages[slide]===undefined)return;
    if(stages[slide]===room.stage){memo({slide});paint();}
    else send('stage',{from:room.stage,stage:stages[slide]},()=>memo({slide}));
  }
  async function send(action,data={},onSuccess){
    if(busy||room.closed)return false;
    busy=true;clearTimeout(timer);main.setAttribute('aria-busy','true');note('연결 중…');
    try{
      const next=await call(action,data);
      room=next;onSuccess?.();paint();return true;
    }catch(e){
      if(['CLOSED','NO_ROOM'].includes(e.kind))finish();
      else note(e.message,true);
      return false;
    }finally{busy=false;main.removeAttribute('aria-busy');schedule();}
  }
  function schedule(){
    clearTimeout(timer);
    if(!document.hidden&&!solo&&!room.closed&&!busy)timer=setTimeout(poll,room.live&&room.stage===1?(teaching?1250:1750):(teaching?3000:4000));
  }
  async function poll(){
    if(polling||busy||solo||room.closed||document.hidden)return;
    polling=true;
    try{
      const next=await call('state');
      if(room.closed||busy||next.revision<room.revision)return;
      sync.textContent='';
      if(next.closed)return finish();
      if(next.revision===room.revision)return;
      const old=view(room),prev=room.live;room=next;
      // Another team joining must not replace a partially filled form or a drag.
      if(view(next)!==old)paint();
      else if(next.live&&next.stage===1){
        const l=next.live;
        if(teaching||!prev||['round','hint','revealed','spot'].some(k=>l[k]!==prev[k])||
          l.queue.some(x=>x.num===l.spot&&x.guess!==prev.queue.find(y=>y.num===x.num)?.guess)||
          l.queue.some(x=>x.num===next.me?.num)!==prev.queue.some(x=>x.num===next.me?.num))paint();
        else lab.updateBoard(main,next);
      }else if(teaching)counts(main.querySelector('#groups'),next.groups,next.live);
    }catch(e){
      if(['CLOSED','NO_ROOM'].includes(e.kind))finish();
      else if(!room.closed)sync.textContent='다시 연결 중…';
    }finally{polling=false;schedule();}
  }
  if(teaching&&lab)lab.keys(main);
  window.addEventListener('pagehide',()=>clearTimeout(timer));
  window.addEventListener('pageshow',e=>{if(e.persisted){if(teaching)location.reload();else poll();}});
  document.addEventListener('visibilitychange',()=>document.hidden?clearTimeout(timer):poll());
  paint();schedule();
}
