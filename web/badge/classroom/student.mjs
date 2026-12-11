import {checkedChanges,fitClassModel,labelCases,referenceStation} from '../lesson-data.mjs';
import {node,button,para,desc,title,dataTable,kst,sensorTable} from './views.mjs';

function field(label,id,attributes,value,save) {
  const input=node('input',{id,...attributes,value:value??'',oninput:e=>save(e.target.value)});
  return node('label',{class:'field',for:id},label,input);
}
function radio(name,value,label,checked,change) {
  return node('label',{class:'radio'},node('input',{type:'radio',name,value,checked:checked===value,
    onchange:()=>change(value)}),label);
}
function observe(room,stage,draft,ui) {
  const me=room.me, s=me.sensor, sent=Boolean(me.sentAt);
  const column=node('div',{},title(stage===0?'오전 10시 관측 기록을 작성하세요':'우리 모둠의 기록을 보내세요'),
    para(stage===0?'센서 표에서 관측 시각, 기온, 습도를 찾아 한 건의 자료로 묶어요.':'전송하면 전자칠판 지도의 우리 지점에 기온과 습도가 표시돼요.'),
    node('h3',{},s.name+' 센서'),sensorTable(s));
  if (sent) {
    column.append(node('div',{class:'success'},'전송 완료 · '+s.name+' · 10:00 · '+s.temperature+'°C · '+s.humidity+'%'),
      desc('학급 서버 수집 시각 '+kst(me.sentAt)+' (한국 시각)'));
  } else {
    const form=node('form',{class:'observation-form'});
    form.append(field('관측 시각','reading-time',{type:'time',required:true},draft.time,v=>ui.edit('time',v)),
      field('기온 (°C)','reading-temp',{type:'number',step:'0.1',required:true,inputmode:'decimal'},draft.temp,v=>ui.edit('temp',v)),
      field('습도 (%)','reading-rh',{type:'number',min:0,max:100,required:true,inputmode:'numeric'},draft.rh,v=>ui.edit('rh',v)),
      node('button',{type:'submit',class:'primary'},stage===0?'관측 기록 작성':'학급 지도에 전송'));
    form.addEventListener('submit',e=>{
      e.preventDefault();
      const temperature=Number(draft.temp),humidity=Number(draft.rh);
      if (draft.time!=='10:00'||temperature!==s.temperature||humidity!==s.humidity) {
        ui.note('센서의 오전 10시 행과 시각·기온·습도를 다시 비교하세요.',true);return;
      }
      if (stage===0) {
        ui.edit('prepared',true);ui.note('기록을 작성했어요. 전송·수집 장면에서 학급 지도에 보내세요.');
      } else ui.submit('send',{time:draft.time,temperature,humidity},'학급 지도에 전송했어요.');
    });
    column.append(form);
  }
  if (!stage) return node('section',{class:'card'},column);
  const map=node('div',{id:'live-map'});
  const reflection=node('label',{class:'field'},'두 지점의 차이를 설명하려면 어떤 정보가 더 필요할까요?',
    node('input',{id:'comparison',maxlength:120,value:draft.comparison??'',placeholder:'예) 햇빛이 드는 시간',
      oninput:e=>ui.edit('comparison',e.target.value)}));
  return node('section',{class:'card'},column,map,reflection);
}
function quality(room,draft,ui) {
  const me=room.me,s=me.sensor;
  const root=node('section',{class:'card'},title('AI와 관측 기록을 점검하세요'),
    para('학습 자료에 쓸 특징은 10분간의 기온 변화폭이에요. 과거 점검 일지 두 건에 꼬리표를 붙이세요.'));
  const prior=node('details',{},node('summary',{},'이미 점검한 학습 자료 4건'),
    dataTable(['10분간 변화폭','기존 꼬리표'],checkedChanges.map(v=>[v.change+'°C',v.review?'재확인':'평소 변화']),'기존 학습 자료'));
  const cards=node('div',{class:'case-grid'});
  labelCases.forEach((c,index)=>{
    const pick=value=>{
      const labels=[...(draft.labels??[])]; labels[index]=value;ui.edit('labels',labels);ui.edit('trained',false);ui.redraw();
    };
    cards.append(node('fieldset',{class:'case'},node('legend',{},'과거 기록 '+(index+1)+' · '+c.change+'°C 변화'),
      para(c.note),radio('case'+index,'normal','평소 변화',draft.labels?.[index],pick),
      radio('case'+index,'review','재확인',draft.labels?.[index],pick)));
  });
  const model=fitClassModel(draft.labels);
  root.append(prior,cards,button('내 자료로 AI 학습하기',()=>{ui.edit('trained',true);ui.redraw();},
    {id:'fit-model',class:'secondary',disabled:!model}));
  if (draft.trained && model) {
    const delta=Math.abs(s.temperature-s.before).toFixed(1), predict=model.needsReview(s)?'재확인':'평소 범위';
    root.append(node('p',{class:'model-output'},'학습 '+model.size+'건 · '+s.name+'의 10분간 변화 '+delta+'°C · AI 판정 '+predict),
      desc('AI는 변화폭이 가장 비슷한 세 사례의 다수 의견을 따릅니다. 우리 모둠은 이웃 지점의 실제 기록도 함께 비교하세요.'),
      node('div',{id:'peer-evidence'}));
    const form=node('form',{class:'review-form'});
    const decision=v=>ui.edit('decision',v);
    form.append(node('fieldset',{},node('legend',{},'우리 모둠의 판단'),
      radio('decision','publish','자료 공개',draft.decision,decision),radio('decision','hold','재확인 보류',draft.decision,decision)),
      node('label',{class:'field',for:'review-reason'},'관측값을 근거로 판단 이유를 쓰세요.',
        node('textarea',{id:'review-reason',maxlength:160,rows:2,required:true,oninput:e=>ui.edit('reason',e.target.value)},draft.reason??'')),
      node('button',{type:'submit',class:'primary',disabled:!me.sentAt},me.review?'검토 결과 다시 제출':'검토 결과 제출'));
    form.addEventListener('submit',e=>{
      e.preventDefault();
      if (!draft.decision || !draft.reason?.trim()) {ui.note('모둠의 판단을 고르고 근거를 적어 주세요.',true);return;}
      ui.submit('review',{labels:draft.labels,decision:draft.decision,reason:draft.reason},'모둠의 판단과 근거를 선생님께 보냈어요.');
    });
    root.append(form);
  }
  if (!me.sentAt) root.append(button('관측 기록 보내러 가기',()=>ui.go(1),{class:'secondary'}));
  if (me.review) root.append(node('p',{class:'success'},'제출한 판단 · '+(me.review.decision==='publish'?'자료 공개':'재확인 보류')+' · '+me.review.reason));
  return root;
}
export function peerEvidence(room) {
  const peers=room.teams.filter(t=>t.num!==room.me.num && t.sentAt && t.station!==room.me.sensor.id);
  const rows=peers.map(t=>[t.num+'모둠 · '+t.observation.name,t.observation.before+'°C',t.observation.temperature+'°C']);
  if (!rows.length) rows.push(['수업용 기준 관측소',referenceStation.before+'°C',referenceStation.temperature+'°C']);
  return dataTable(['비교 지점','09:50','10:00'],rows,'이웃 관측 기록');
}
export function sourceOptions(room) {
  const eligible=room.teams.filter(t=>t.review?.decision==='publish');
  eligible.sort((a,b)=>Number(a.num===room.me.num)-Number(b.num===room.me.num));
  return eligible.length ? eligible.map(t=>[t.num,t.num+'모둠 · '+t.observation.name+(t.num===room.me.num?' (우리 모둠)':'')]) :
    [[0,'교사 제공 예시 · 기준 관측소']];
}
function useRecord(room,stage,draft,ui) {
  const me=room.me, receipt=me.receipt;
  const root=node('section',{class:'card'},title(stage===3?'날씨 서비스에서 자료 한 건을 요청하세요':'관측 기록으로 내 키링을 꾸미세요'));
  if (!me.review) {
    root.append(para('우리 모둠의 검토 결과를 제출한 뒤 공개된 자료를 요청할 수 있어요.'),
      button('AI 점검으로',()=>ui.go(2),{class:'secondary'}));return root;
  }
  root.append(para('공개된 모둠의 기록을 골라 요청하세요. 공개된 자료가 아직 없으면 교사 제공 예시로 요청을 연습할 수 있어요.'),
    node('div',{class:'request-row'},
      node('label',{class:'field',for:'source-team'},'요청할 자료',node('select',{id:'source-team',
        onchange:e=>ui.edit('source',Number(e.target.value))})),
      button('자료 요청하기',()=>ui.submit('request',{team:Number(document.getElementById('source-team').value)},'응답을 받았어요.'),{class:'secondary'})));
  if (receipt) {
    const r=receipt.sensor;
    root.append(node('div',{class:'receipt'},node('h3',{},'날씨 서비스 응답'),
      desc((receipt.team?receipt.team+'모둠':'교사 제공 예시')+' · '+r.name),
      node('div',{class:'readings'},node('strong',{},r.temperature+'°C'),node('strong',{},r.humidity+'%')),
      dataTable(['시각의 의미','기록'],[['관측 시각 (모의 자료)','오전 '+receipt.observed],['웹앱 수신 (실제 한국 시각)',kst(receipt.received)]],'측정과 수신 시각')));
    if (stage===4) {
      root.append(node('a',{class:'primary',id:'decorate',href:'/badge/studio/?'+new URLSearchParams({tab:'weather',sample:r.id,class:room.code})},'이 기록으로 키링 꾸미기'));
    } else root.append(desc('키링의 숫자는 관측 시각을 기준으로 해요. 선생님이 다음 장면을 열면 꾸미기로 이어져요.'));
  }
  return root;
}
export function studentScene(room,stage,draft,ui) {
  if (stage<2) return observe(room,stage,draft,ui);
  if (stage===2) return quality(room,draft,ui);
  return useRecord(room,stage,draft,ui);
}
