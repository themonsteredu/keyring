import {el} from '../kma/ui.mjs';
import {badge,tag,icon} from './visuals.mjs';

// Tap then tap, keyboard activation, or a single drag. Only the chips capture
// touch gestures so scrolling remains available everywhere else.
export function placeValues({row,send,memo,draft,note}){
  const ring=badge(row,true);
  const tray=el('div',{class:'tray'}),slots=el('div',{class:'slots'});
  const retry=el('button',{type:'button',class:'action',hidden:true,onclick:finish},'다시 받기',icon('refresh',17));
  const entries=[
    {key:'temp',label:'기온',value:String(row.temp),unit:'°C'},
    {key:'rh',label:'습도',value:String(row.rh),unit:'%'}
  ];
  const placed=new Set(draft.placed||[]);
  let selected=null,sending=false;
  const fullyPlaced=()=>entries.every(item=>placed.has(item.key));
  function paint(){
    for(const item of entries){
      const {key,chip,slot,value,unit}=item,done=placed.has(key);
      chip.disabled=slot.disabled=done;
      chip.setAttribute('aria-pressed',String(selected===key));
      slot.classList.toggle('chosen',selected!==null&&!done);
      slot.textContent=(done?value:'')+unit;
      slot.setAttribute('aria-label',done?value+unit:unit+' 칸');
    }
  }
  function select(key){
    if(sending||placed.has(key))return;
    selected=key;paint();note();
  }
  function put(key){
    if(sending||placed.has(key))return;
    if(!selected)return note('아래에서 숫자를 먼저 골라요.');
    if(selected!==key)return note('단위를 다시 확인해 보세요.',true);
    placed.add(key);memo({placed:[...placed]});selected=null;paint();note();
    if(fullyPlaced())finish();
  }
  async function finish(){
    if(sending)return;
    sending=true;retry.hidden=true;
    const ok=await send('receive');
    sending=false;
    if(!ok)retry.hidden=false;
  }
  for(const item of entries){
    const {key,label,unit,value}=item;
    const slot=item.slot=el('button',{type:'button',class:'slot','data-slot':key,onclick:()=>put(key)},unit);
    const chip=item.chip=el('button',{type:'button',class:'number-chip','data-value':key,onclick:()=>select(key)},
      tag('',label),el('strong',{class:'big'},value));
    slots.append(slot);tray.prepend(chip);
    let ghost,start;
    function cleanup(){
      ghost?.remove();ghost=null;start=null;
      slots.querySelectorAll('.over').forEach(node=>node.classList.remove('over'));
    }
    chip.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||chip.disabled)return;
      chip.setPointerCapture(e.pointerId);start={x:e.clientX,y:e.clientY};select(key);
    };
    chip.onpointermove=e=>{
      if(!start||!chip.hasPointerCapture(e.pointerId))return;
      if(!ghost&&Math.hypot(start.x-e.clientX,start.y-e.clientY)<6)return;
      if(!ghost){
        ghost=tag('ghost display',value);ghost.setAttribute('aria-hidden','true');document.body.append(ghost);
      }
      ghost.style.transform='translate('+e.clientX+'px,'+e.clientY+'px) translate(-50%,-65%)';
      const hit=document.elementFromPoint(e.clientX,e.clientY);
      for(const i of entries)i.slot.classList.toggle('over',i.slot===hit);
    };
    chip.onpointerup=e=>{
      if(!start||!chip.hasPointerCapture(e.pointerId))return;
      const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot]');
      cleanup();if(target&&slots.contains(target))put(target.dataset.slot);
    };
    chip.onlostpointercapture=chip.onpointercancel=cleanup;
  }
  ring.querySelector('.glass').append(slots);
  retry.hidden=!fullyPlaced();paint();
  return el('div',{class:'workbench'},el('div',{class:'ring-stage'},ring),tray,retry);
}
