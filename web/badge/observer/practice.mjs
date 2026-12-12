import {saved,save} from '../kma/api.mjs';
import {el} from '../kma/ui.mjs';
import {careerBrand} from '../relay/visuals.mjs';
import {observerStep} from '../lab/observation.mjs';
import {scan,review,debrief} from '../lab/observer.mjs';

document.querySelector('.word').replaceWith(careerBrand());
const key='observer.suncheon.1',root=document.getElementById('room');
let draft=saved(key,{});
function memo(values){Object.assign(draft,values);save(key,draft);}
function reset(){
  if(!confirm('이 탭의 관측 일지를 비우고 다시 시작할까요?'))return;
  draft={};save(key,draft);redraw();window.scrollTo(0,0);
}
function redraw(){
  const step=observerStep(draft);
  const status=el('p',{id:'action-status',role:'status','aria-live':'polite'});
  const note=(s='',error=false)=>{status.classList.toggle('error',error);status.textContent=s;};
  const panels={scan,review,complete:debrief}[step]({draft,memo,note,redraw,reset,status});
  root.replaceChildren(el('section',{class:'activity-card observation '+step},...panels,status));
}
redraw();
