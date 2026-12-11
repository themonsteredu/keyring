import {el,btn,para,table} from './ui.mjs';
import {stamp} from './record.mjs';
import {metrics,records,directionText,packet} from './inquiry-data.mjs';
import {plot} from './inquiry-chart.mjs';
import {memoField} from './inquiry-views.mjs';
const fieldLine=(label,value)=>el('div',{class:'evidence-line'},el('dt',{},label),el('dd',{},value));
function history(notes=[]){
 return el('div',{class:'dialogue-history'},...notes.map(n=>el('div',{class:'exchange'},el('strong',{},'선생님 질문'),para(n.question),el('strong',{},'모둠의 답'),para(n.answer??'답변을 기다리고 있어요.'))));
}
function evidence(s,g){
 if(!g.plan)return para('아직 첫 예상을 작성하고 있어요.','muted');
 const {a,b}=records(s,g.plan),m=metrics[g.plan.metric];
 const parts=[fieldLine('조사 질문',a.station+'와 '+b.station+'의 '+m.name+' 비교'),fieldLine('첫 예상',directionText(g.plan.prediction,a,b)+' · '+g.plan.reason)];
 if(g.finding){
  parts.push(fieldLine('원본에서 읽은 근거',stamp(a.observedAt)+' · '+a.station+' '+a[g.plan.metric]+m.unit+' / '+b.station+' '+b[g.plan.metric]+m.unit+' / 차이 '+g.finding.gap+m.gap),
   fieldLine('모둠의 결론',g.finding.conclusion));
 }
 if(g.proof){
  const p=g.proof,u=metrics[p.field],bad=packet(a,b,g.num)[p.field];
  parts.push(fieldLine('검증한 수정',u.name+' · '+bad.from+'번 '+bad.value+u.unit+' → '+a.id+'번 '+p.value+u.unit),fieldLine('오류를 찾은 근거',p.reason));
 }
 return el('div',{},el('dl',{class:'evidence-lines'},...parts),g.finding?plot(a,b,g.plan.metric):null);
}
export function teacherPanel(host,s,ui){
 if(host.dataset.room!==s.code){host.replaceChildren();host.dataset.room=s.code;}
 if(!host.querySelector('#inq-meter')) {
   const title=el('h2',{},'우리 반 탐구 기록');
   const choice=el('select',{id:'project-team',onchange:e=>{ui.edit('project',e.target.value);ui.refreshGroups();}});
   host.replaceChildren(el('section',{class:'card projection'},title,para('모둠 하나를 골라 예상과 결론을 비교해 보세요. 추가 질문을 보내면 해당 모둠의 화면에 나타나요.','muted'),
     el('p',{id:'inq-meter',role:'status'}),el('div',{id:'project-controls'},el('label',{class:'invest-field',for:'project-team'},el('span',{},'함께 살펴볼 모둠'),choice)),
     el('div',{id:'project-work'}),el('div',{id:'project-history'}),el('div',{id:'project-form'})));
 }
 const meter=host.querySelector('#inq-meter'),teams=s.groups??[];meter.textContent=teams.length+'모둠 참여 · 예상 '+teams.filter(g=>g.plan).length+' · 비교 '+teams.filter(g=>g.finding).length+' · 검증 '+teams.filter(g=>g.proof).length+' · 원본 받기 '+teams.filter(g=>g.received).length;
 const opts=host.querySelector('#project-team'), controls=host.querySelector('#project-controls');controls.hidden=!teams.length;
 const id=Number(ui.choice.project??opts.value)||teams[0]?.num,g=teams.find(t=>t.num===id)??teams[0];
 if(!g)return;
 const sig=teams.map(t=>t.num).join(',');
 if(opts.dataset.sig!==sig){opts.replaceChildren(...teams.map(t=>new Option(t.num+'모둠',String(t.num))));opts.dataset.sig=sig;}
 opts.value=String(g.num);
 const area=host.querySelector('#project-work'),finger=JSON.stringify([g.num,g.plan,g.finding,g.proof]);
 if(area.dataset.sig!==finger){area.replaceChildren(evidence(s,g));area.dataset.sig=finger;}
 const old=host.querySelector('#project-history'),nSig=JSON.stringify([g.num,g.notes]);
 if(old.dataset.sig!==nSig){old.replaceChildren(history(g.notes));old.dataset.sig=nSig;}
 const form=host.querySelector('#project-form'),key='q.'+s.code+'.'+g.num;
 if(form.dataset.key!==key){
   const id=g.num;const text=memoField('teacher-question','이 모둠에 물어보고 싶은 점',ui.choice[key]??'',v=>ui.edit(key,v),200,'예) 다른 날에도 같은 결론이 나오는지 알려면 무엇을 비교해야 할까요?');
   form.replaceChildren(el('form',{class:'invest-form',onsubmit:event=>{event.preventDefault();const q=ui.choice[key]?.trim();
      if(!q)return;ui.send('ask',{num:id,question:q},id+'모둠에 질문을 보냈어요.').then(ok=>{if(ok){ui.edit(key,'');text.querySelector('textarea').value='';}});}},
     text,el('button',{type:'submit',id:'send-question',class:'secondary'},'이 모둠에 질문 보내기')));
   form.dataset.key=key;
 }
}
export function studentQuestions(host,s,ui){
 const notes=s.me?.notes??[];host.hidden=!notes.length;
 if(!notes.length)return;
 if(!host.querySelector('h2'))host.replaceChildren(el('h2',{},'선생님이 우리 모둠에 보낸 질문'));
 for(const n of notes) {
   let card=host.querySelector('[data-note="'+n.id+'"]');
   const key='a.'+n.id;
   if(!card){
     const text=memoField('response-'+n.id,'관측 기록을 근거로 답해 보세요.',ui.choice[key]??n.answer??'',v=>ui.edit(key,v),240);
     const status=para('','muted');status.classList.add('answer-state');
     card=el('div',{class:'exchange','data-note':n.id},el('h3',{},n.question),
       el('form',{class:'invest-form',onsubmit:event=>{event.preventDefault();const answer=(ui.choice[key]??text.querySelector('textarea').value).trim();if(answer)ui.send('answer',{id:n.id,answer},'보완한 근거를 선생님께 보냈어요.');}},
         text,el('button',{type:'submit',class:'secondary'},'근거 답변 보내기')),status);
     host.append(card);
   }
   const status=card.querySelector('.answer-state');status.textContent=n.answer?'제출한 답 · '+n.answer:'답변은 나중에 보완해도 돼요.';
 }
}
