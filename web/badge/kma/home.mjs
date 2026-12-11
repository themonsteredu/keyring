import {archive} from './archive.mjs';
import {request} from './api.mjs';
import {reportValid,sites} from './record.mjs';
import {by,el,summary,face} from './ui.mjs';
import '../classroom/entry.mjs';
let data;
function show(b) {
 if(!reportValid(b)) return;
 const desired=by('station').value||'156';data=b;
 by('station').replaceChildren(...b.rows.map(r=>new Option(r.station+' 관측소',r.id)));
 by('station').value=b.rows.some(r=>r.id===desired)?desired:b.rows[0].id;
 draw();
}
function draw() {
 const id=by('station').value,r=data.rows.find(r=>r.id===id);
 by('main-question').textContent='키링에 뜬 '+r.temp+'°C, 누가 어디서 쟀을까?';
 by('record-preview').replaceChildren(el('div',{class:'sample-pair'},face(r),summary(data,r)));
 by('teacher-go').href='/badge/classroom/?'+new URLSearchParams({role:'teacher',station:id,at:r.observedAt});
 by('solo-go').href='/badge/solo/?'+new URLSearchParams({station:id,at:r.observedAt});
}
by('station').addEventListener('change',()=>{if(data)draw();});
by('station').append(new Option(sites['156']+' 관측소','156'));
request().then(b=>{if(!reportValid(b))throw Error();show(b);}).catch(()=>show(archive));
