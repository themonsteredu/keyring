import {stations,hh} from './model.mjs';
import {mornings} from './mornings.mjs';
import {sites} from '../kma/record.mjs';
import {suncheon} from './observer-data.mjs';

export const rounds=[
  ['방송을 멈춰라','기상관측원',5],
  ['사라진 관측소 이름','기상 데이터 분석가',5],
  ['내일 아침을 예측하라','기상예보관',7],
  ['우리 모둠 vs AI','기상 데이터 분석가',6],
  ['선생님을 속여라','기상캐스터',7]
];
export const claim='“순천은 새벽 2시부터 아침 8시까지 매시 습도가 99%여서, 일곱 번 모두 1 km 앞도 보이지 않았습니다.”';
export const mystery='8시에서 9시 사이 기온이 2°C 넘게 올랐고, 습도 하락 폭은 10%p보다 작았습니다.';
export const cities=['156','174','168'];
export const visibility=suncheon.filter(x=>x.h>=2&&x.h<=8);
export const decimal=x=>Math.round(x*10)/10;
export const dateOf=i=>mornings[i].date.slice(5).replace('-','/');
export const series=id=>mornings.map(v=>v.readings[id]);
export const outcome={team:'우리 모둠',ai:'AI',tie:'무승부'};

// kNN regression. Standardize temperature and relative humidity using only
// the 22 input mornings. Each training label is the following 09:00 reading.
export function predict(history){
  const train=history.slice(0,-1),query=history.at(-1);
  const avg=xs=>xs.reduce((sum,x)=>sum+x,0)/xs.length;
  const scale=query.map((_,d)=>{
    const mean=avg(train.map(p=>p[d]));
    return Math.sqrt(avg(train.map(p=>(p[d]-mean)**2)))||1;
  });
  const near=train.map((p,i)=>({i,next:history[i+1][0],
    dist:Math.hypot(...p.map((x,d)=>(x-query[d])/scale[d]))}))
    .sort((a,b)=>a.dist-b.dist||a.i-b.i).slice(0,3);
  return {near,temp:decimal(avg(near.map(v=>v.next)))};
}
export function compare(id,actual,forecast){
  const history=series(id),ai=predict(history);
  const temp=forecast??history.at(-1)[0];
  const human=decimal(Math.abs(temp-actual)),model=decimal(Math.abs(ai.temp-actual));
  return {ai,temp,human,model,winner:human===model?'tie':human<model?'team':'ai'};
}
export function news(id,b){
  const col=b.metric==='rh'?1:0,unit=col?'%p':'°C',what=col?'습도가':'기온이';
  const start=stations[id][b.from][col],end=stations[id][b.to][col];
  const change=decimal(end-start);
  const line=sites[id]+'에서는 '+b.from+'시부터 '+b.to+'시까지 '+what+' '+(b.amount===0?'변하지 않았습니다.':b.amount+unit+(b.up?' 올랐습니다.':' 내렸습니다.'));
  const value=change===0?'변화 없음':Math.abs(change)+unit+(change>0?' 상승':' 하락');
  return {line,truth:change===(b.up?b.amount:-b.amount),proof:hh(b.from)+' '+start+(col?'%':'°C')+' → '+hh(b.to)+' '+end+(col?'%':'°C')+' · '+value};
}
export function response(id,n,b){
  if(!b)return '예측 마감 후 공개';
  if(n===1)return hh(b.hour)+' 시정 '+visibility.find(x=>x.h===b.hour).km+' km · 04시와 '+b.gap+' km 차이';
  if(n===2)return sites[b.city]+' · 기온 '+b.rise+'°C 상승 · 습도 '+b.drop+'%p 하락';
  if(n===3)return '예측 '+b.temp+'°C · 비교한 아침 '+dateOf(b.sample);
  if(n===4)return '오차 '+b.human+'°C vs AI '+b.model+'°C · '+(b.winner==='tie'?'무승부':b.winner==='team'?'모둠 승':'AI 승');
  return news(id,b).line;
}
export function check(id,live,entry){
  const b=entry?.body;
  if(live.round===1){
    const v=visibility.find(x=>x.h===b?.hour),gap=v&&decimal(Math.abs(v.km-visibility.find(x=>x.h===4).km));
    return {ok:v&&v.km>=1&&gap===b.gap,
      text:'02시 9.4 km, 08시 2.0 km로 두 번은 1 km 이상이에요. 04시 0.1 km와 각각 9.3 km, 1.9 km 차이예요.'};
  }
  if(live.round===2)return {ok:b&&b.city==='156'&&b.rise===2.6&&b.drop===9,
    text:'광주가 두 조건에 맞아요. 기온은 22.4 → 25.0°C로 2.6°C 올랐고 습도는 81 → 72%로 9%p 내렸어요.'};
  if(live.round===3){
    const samples=series(id);
    return {text:b?dateOf(b.sample)+' 다음 날은 '+samples[b.sample+1][0]+'°C였어요. 이번에도 비슷할까요?':'예측은 잠겼어요. 어떤 날과 비교했는지 들어 볼까요?'};
  }
  if(live.round===4){
    if(!b)return {text:'오차는 예측과 관측의 차이를 양수 또는 0으로 나타낸 값이에요. 더 작은 쪽이 이번에 더 가까웠어요.'};
    const c=compare(id,live.actual,entry.forecast);
    return {ok:c.human===b.human&&c.model===b.model&&c.winner===b.winner,
      text:(entry.forecast==null?'전날 기준':'모둠')+' 오차 '+c.human+'°C · AI 오차 '+c.model+'°C · '+(c.winner==='tie'?'무승부':c.winner==='team'?'모둠 승리':'AI 승리')+'. 하루 결과로 늘 더 잘 맞는다고 할 수 있을까요?'};
  }
  if(!b)return {text:'관측부터 방송까지, 내가 가장 잘한 일은 무엇인가요?'};
  const info=news(id,b);
  return {text:(info.truth?'사실':'오보')+' · '+info.proof,truth:info.truth};
}
