import {el} from '../kma/ui.mjs';
import {sites,sourceUrl} from '../kma/record.mjs';
import {tag,icon} from '../relay/visuals.mjs';
import {stations,day,hh,when} from './model.mjs';

export function historyChart(id,{initial=9,onPick,allowHumidity=true}={}){
  const data=stations[id],canvas=el('canvas',{'aria-label':'시간별 관측 그래프',role:'img'});
  const temp=el('button',{type:'button',onclick:()=>series(0)},'기온');
  const rh=el('button',{type:'button',onclick:()=>series(1)},'습도');
  const chart=el('div',{class:'plot'},canvas);
  const readout=el('output',{class:'point'});
  const input=el('input',{type:'range',class:'hour-bar',min:0,max:23,step:1,value:initial,'aria-label':'관측 시각',oninput:()=>pick(Number(input.value))});
  const origin=el('a',{class:'attribution',target:'_blank',rel:'noopener noreferrer'},'기상청 원본',icon('external',14));
  const controls=el('div',{class:'series'},temp,rh);
  const panel=el('section',{class:'history'},
    el('div',{class:'plot-head'},el('strong',{class:'display'},sites[id]+' 관측소'),allowHumidity?controls:null),
    chart,input,readout,el('div',{class:'credit-row'},tag('',day.replaceAll('-','.')+'  ·  한국 시각'),origin));
  let field=0,hour=initial,threshold=null;
  const left=37,right=18;
  function draw(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    const ratio=Math.min(3,devicePixelRatio||1);
    canvas.width=width*ratio;canvas.height=height*ratio;
    const c=canvas.getContext('2d');
    c.scale(ratio,ratio);c.lineJoin='round';c.lineCap='round';
    const values=data.map(r=>r[field]),accent=field?'#08765e':'#3458d5';
    const top=16,bottom=height-28,step=field?10:5;
    const floor=Math.floor(Math.min(...values)/step)*step,ceil=Math.ceil(Math.max(...values)/step)*step;
    const px=h=>left+(width-left-right)*h/23,py=v=>top+(bottom-top)*(ceil-v)/(ceil-floor);
    const line=(a,b,x,y,color,w=1)=>{c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.strokeStyle=color;c.lineWidth=w;c.stroke();};
    c.font='600 '+(width<420?11:13)+'px system-ui';c.fillStyle='#5a6987';c.textBaseline='middle';c.textAlign='right';
    for(let n=floor;n<=ceil;n+=step){
      line(left,py(n),width-right,py(n),'#dfe6f3');c.fillText(n+(field?'%':'°'),left-8,py(n));
    }
    c.textAlign='center';for(const h of [0,6,12,18,23])c.fillText(h+'시',px(h),height-8);
    c.beginPath();values.forEach((v,h)=>c.lineTo(px(h),py(v)));
    c.strokeStyle=accent;c.lineWidth=2.7;c.stroke();
    const gradient=c.createLinearGradient(0,top,0,bottom);gradient.addColorStop(0,accent+'30');gradient.addColorStop(1,accent+'03');
    c.lineTo(px(23),bottom);c.lineTo(left,bottom);c.fillStyle=gradient;c.fill();
    if(threshold!==null&&threshold>=floor&&threshold<=ceil){
      c.setLineDash([5,5]);line(left,py(threshold),width-right,py(threshold),'#c03572',2);c.setLineDash([]);
    }
    line(px(hour),top,px(hour),bottom,accent+'86');
    values.forEach((v,h)=>{
      c.beginPath();c.arc(px(h),py(v),h===hour?6:width<420?3:4,0,Math.PI*2);
      c.fillStyle=threshold!==null&&v>=threshold?'#d33374':accent;c.fill();
      if(h===hour){c.strokeStyle='#fff';c.lineWidth=2;c.stroke();}
    });
  }
  function series(n){field=n;[temp,rh].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)));draw();}
  function pick(n,manual=true){
    hour=Math.max(0,Math.min(23,n));input.value=hour;input.setAttribute('aria-valuetext',hh(hour));
    const [t,h]=data[hour];
    readout.replaceChildren(tag('display',hh(hour)),tag('display',t+'°C'),tag('display',h+'%'));
    origin.href=sourceUrl(when(hour));draw();
    if(manual)onPick?.(hour);
  }
  function point(event){const r=canvas.getBoundingClientRect();pick(Math.round((event.clientX-r.left-left)/(r.width-left-right)*23));}
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);point(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))point(e);};
  const size=new ResizeObserver(()=>{if(!canvas.isConnected)size.disconnect();else draw();});
  size.observe(canvas);document.fonts.ready.then(draw);series(0);pick(hour,false);
  return {panel,pick,get hour(){return hour;},cut:n=>{threshold=n;series(0);}};
}
