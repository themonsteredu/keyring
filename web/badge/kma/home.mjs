import {archive} from './archive.mjs';
import {request} from './api.mjs';
import {reportValid,availability} from './record.mjs';
import {by,el} from './ui.mjs';
import {brand,icon,badge,shortStamp,source,tag} from '../relay/visuals.mjs';
import '../classroom/entry.mjs';

document.querySelector('.word').replaceWith(brand());
document.querySelector('.pin-select').prepend(icon('pin',18));
document.querySelector('.pin-select').append(icon('down',16));
by('direct-studio').prepend(icon('pencil',16));
by('teacher-go').prepend(icon('board',18));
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
  const decor=el('div',{class:'orbit','aria-hidden':'true'},
    tag('felt cloud',''),tag('felt star',''),tag('felt drop',''),tag('spark a',''),tag('spark b',''),tag('spark c',''));
  by('record-preview').replaceChildren(decor,badge(r),
    tag('sr-only',r.station+' 관측소 · '+r.temp+'°C · '+r.rh+'%'));
  by('record-source').replaceChildren(tag('tag',availability(data)),tag('time-text',shortStamp(r)),source(data,'기상청'));
  by('teacher-go').href='/badge/classroom/?'+new URLSearchParams({role:'teacher',station:id,at:r.observedAt});
  by('solo-go').href='/badge/solo/?'+new URLSearchParams({station:id,at:r.observedAt});
}
by('station').addEventListener('change',()=>{if(data)draw();});
// Show the product immediately while the hourly reading is in flight.
by('record-preview').replaceChildren(badge(archive.rows[0]),tag('sr-only','실제 보관 자료로 미리보기'));
by('record-source').textContent='기상청 관측표 불러오는 중…';
request().then(b=>{if(!reportValid(b))throw Error();show(b);}).catch(()=>show(archive));
