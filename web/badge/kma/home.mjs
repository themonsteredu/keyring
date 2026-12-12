import {archive} from './archive.mjs';
import {request} from './api.mjs';
import {reportValid,availability} from './record.mjs';
import {by,el} from './ui.mjs';
import {careerBrand,icon,shortStamp,source,tag} from '../relay/visuals.mjs';
import '../classroom/entry.mjs';

document.querySelector('.word').replaceWith(careerBrand());
document.querySelector('.pin-select').prepend(icon('pin',18));
document.querySelector('.pin-select').append(icon('down',16));

by('teacher-go').prepend(icon('board',18));
by('studio-go').prepend(icon('mark',20));
by('studio-go').append(icon('arrow',17));
by('join-go').append(icon('arrow'));
let data;
function show(b) {
  const desired=by('station').value||'156';
  data=b;
  by('station').replaceChildren(...b.rows.map(r=>new Option(r.station+' 관측소',r.id)));
  by('station').value=b.rows.some(r=>r.id===desired)?desired:b.rows[0].id;
  draw();
}
function draw() {
  const id=by('station').value,r=data.rows.find(r=>r.id===id);
  by('record-preview').replaceChildren(bulletin(r));
  by('record-source').replaceChildren(tag('tag',availability(data)),tag('time-text',shortStamp(r)),source(data,'기상청'));
  by('teacher-go').href='/badge/classroom/?'+new URLSearchParams({role:'teacher',station:id,at:r.observedAt});
  by('solo-go').href='/badge/solo/?'+new URLSearchParams({station:id,at:r.observedAt});
}
by('station').addEventListener('change',()=>{if(data)draw();});
function bulletin(r){
  const metric=(label,amount,unit)=>el('div',{},tag('metric',label),el('b',{class:'display'},String(amount),el('small',{},unit)));
  return el('div',{class:'bulletin'},
    el('div',{class:'broadcast-line'},icon('station',21),r.station+' 관측소',tag('','관측 자료')),
    el('div',{class:'readings'},metric('기온',r.temp,'°C'),metric('습도',r.rh,'%')),
    el('div',{class:'broadcast-jobs'},...['관측','분석','예측','전달'].map((job,i)=>el('span',{},icon(['station','board','forecast','mic'][i],20),job))));
}
by('record-preview').replaceChildren(bulletin(archive.rows[0]));
by('record-source').textContent='기상청 관측표 불러오는 중…';
request().then(b=>{if(!reportValid(b))throw Error();show(b);}).catch(()=>show(archive));
