import {el,by} from '../kma/ui.mjs';
import {icon} from '../relay/visuals.mjs';

export function teacherEntry(connect,message=''){
  by('connection-title').textContent='교사 설정';
  by('retry').hidden=true;
  const pin=el('input',{id:'teacher-pin',required:true,type:'password',minlength:4,maxlength:4,inputmode:'numeric',autocomplete:'off',
    placeholder:'숫자 4자리',pattern:'[0-9]{4}','aria-label':'교사 비밀번호',oninput:e=>{e.target.value=e.target.value.replace(/[^0-9]/g,'');}});
  const notice=el('span',{id:'pin-message',role:'status'},message);
  const submit=el('button',{id:'open-teacher',type:'submit'},'수업 열기',icon('arrow'));
  const form=el('form',{id:'teacher-entry',autocomplete:'off',onsubmit:e=>{
    e.preventDefault();
    if(submit.disabled)return;
    const value=pin.value;
    pin.value='';submit.disabled=true;
    connect(value);
  }},el('label',{for:'teacher-pin'},icon('board'),'교사 비밀번호'),pin,submit,notice);
  by('connection-note').replaceChildren(form);
  pin.focus({preventScroll:true});
}
