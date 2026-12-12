import {el} from '../kma/ui.mjs';
import {sites,sourceUrl} from '../kma/record.mjs';
import {icon,tag} from '../relay/visuals.mjs';
import {stations,hh,when} from './model.mjs';
import {visibility,cities,series,dateOf,compare,decimal} from './live-model.mjs';

const line=(...kids)=>el('div',{class:'air-line'},...kids);
const strong=x=>el('strong',{},x);
const mark=(label,content,cls='')=>el('div',{class:'air-mark '+cls},tag('',label),el('b',{class:'display'},content));
const detail=(label,child)=>el('details',{id:'more-air'},el('summary',{},label,icon('down',15)),child);
const rows=(columns,list)=>el('div',{class:'air-scroll',id:'obs-scroll'},el('table',{},
  el('thead',{},el('tr',{},...columns.map(c=>el('th',{scope:'col'},c)))),
  el('tbody',{},...list.map(r=>el('tr',{},...r.map(c=>el('td',{},c)))))));
const meter=(v,percent)=>line(el('i',{class:'air-bar',style:'--fill:'+percent+'%'}),strong(v));
const asTemp=v=>v.toFixed(1)+'°C';
const hPair=(values,col)=>values.map(r=>col?r[col]+'%':asTemp(r[col])).join(' → ');

function trend(samples){
  const data=samples.slice(-7).map(p=>p[0]);
  const low=Math.min(...data)-.5,span=Math.max(...data)+.5-low;
  const chart=el('div',{class:'air-plot','aria-label':'최근 일주일 아침 기온'});
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 600 100');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'polyline'),points=[];
  data.forEach((t,i)=>{
    const y=100-100*(t-low)/span;
    points.push((100*i)+','+y);
    chart.append(el('span',{class:'air-dot',style:'left:'+100*i/6+'%;top:'+y+'%'},strong(t.toFixed(1)),tag('',dateOf(samples.length-7+i))));
  });
  path.setAttribute('points',points.join(' '));path.setAttribute('vector-effect','non-scaling-stroke');
  svg.append(path);chart.prepend(svg);return chart;
}
export function archiveRows(id){
  return series(id).map(([t,rh],i)=>[dateOf(i),asTemp(t),rh+'%']).reverse();
}
export function evidence(room,entry){
  const {live:l,station:id,role}=room,{round:n,hint,revealed}=l;
  const more=hint||revealed,teacher=role==='teacher';
  const box=el('section',{class:'air-data','aria-label':'관측 자료'});
  const title=text=>box.append(line(icon('station',19),strong(text)));
  const record=()=>rows(['날짜','기온','습도'],archiveRows(id));
  let hour=9;
  if(n===1){
    title('순천 관측소  ·  보이는 거리');
    hour=2;
    box.append(rows(['시각','습도','시정 (km)'],visibility.filter(x=>more||[2,4,6].includes(x.h))
      .map(v=>[hh(v.h),v.rh+'%',meter(v.km.toFixed(1),v.km*10)])));
  }else if(n===2){
    title('세 관측소  ·  08시 → 09시');
    box.append(rows(['지점','기온','습도'],cities.map(k=>{
      const values=stations[k].slice(8,10);
      return [strong(sites[k]),hPair(values,0),hPair(values,1)];
    })));
    if(more)box.append(line(tag('air-tip','07시 습도'),...cities.map(k=>tag('',sites[k]+' '+stations[k][7][1]+'%'))),
      el('p',{},'07시에도 습도가 90% 미만이었어요. 70%에서 64%로 바뀌면 6%p 하락이에요.'));
  }else if(n===3){
    const history=series(id),[t,rh]=history.at(-1);
    title(sites[id]+'  ·  매일 오전 9시');
    box.append(line(mark('9월 8일 기온',asTemp(t)),mark('습도',rh+'%'),mark('9월 9일','? °C','accent')),
      trend(history),detail('8월 17일~9월 8일 관측표',record()));
    if(more){
      const temperatures=history.slice(-7).map(s=>s[0]);
      box.append(el('p',{class:'air-tip'},'최근 7일 평균 '+asTemp(decimal(temperatures.reduce((a,b)=>a+b)/7))+' · 최저 '+asTemp(Math.min(...temperatures))+' · 최고 '+asTemp(Math.max(...temperatures))));
    }
  }else if(n===4){
    const history=series(id),forecast=teacher?entry?.forecast:l.forecast?.temp;
    const c=compare(id,l.actual,forecast);
    title(sites[id]+'  ·  9월 9일 오전 9시');
    const human=teacher&&!entry?null:mark(forecast==null?'전날 기준':teacher?entry.num+'모둠':'우리 예측',asTemp(c.temp));
    box.append(line(human,mark('AI 예측',asTemp(c.ai.temp)),mark('실제 기온',asTemp(l.actual),'accent')));
    if(forecast==null&&human)box.append(el('p',{},'예측이 없어 전날 기온을 기준으로 비교해요.'));
    if(more){
      box.append(strong('AI가 고른 비슷한 아침 3일'),rows(['날짜','기온','습도','다음 날'],c.ai.near.map(({i,next})=>
        [dateOf(i),asTemp(history[i][0]),history[i][1]+'%',strong(asTemp(next))])),
        el('p',{},'실습용 AI는 세 날의 다음 날 기온을 평균했어요.'));
    }else box.append(el('p',{},'실습용 AI도 같은 23일의 자료만 봤어요.'));
  }else{
    title(sites[id]+'  ·  9월 8일 정시 기록');
    if(teacher && !revealed && entry?.guess==null){
      box.append(el('p',{class:'air-prompt'},entry?'“잠깐! 두 시각 중 한 번의 기록만 알려 주세요.”':'모둠을 지목하면 원고가 이곳에 뜹니다.'),
        entry?strong(entry.body.from+'시 또는 '+entry.body.to+'시 중 하나를 골라 물어보세요.'):null);
    }else{
      const chosen=entry?.body;
      const records=stations[id].map(([t,rh],h)=>[hh(h),asTemp(t),rh+'%']);
      const focus=chosen?[chosen.from,chosen.to].map(h=>records[h]):records;
      box.append(rows(['시각','기온','습도'],focus));
      if(!chosen)box.append(tag('air-tip','아래로 스크롤해 24개 기록을 확인하세요.'));

    }
    if(hint&&entry&&entry.guess==null&&!revealed)box.append(el('p',{class:'air-tip'},'첫 기록 · '+hh(entry.body.from)+'  '+stations[id][entry.body.from][0]+'°C  /  '+stations[id][entry.body.from][1]+'%'));
  }
  const stamp=n===4?'2026-09-09T09:00:00+09:00':when(hour);
  const label='기상청 관측자료  ·  '+stamp.slice(0,10).replaceAll('-','.');
  box.append(revealed?el('a',{class:'air-credit',href:sourceUrl(stamp),target:'_blank',rel:'noopener'},label,' ↗'):tag('air-credit',label));
  return box;
}
