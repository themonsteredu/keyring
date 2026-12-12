import {brand} from '../relay/visuals.mjs';
import {inspectMovie,fingerprint} from './avi.mjs';

const el=id=>document.getElementById(id);
document.querySelector('.word').replaceWith(brand());
const original=/^#[0-9a-f]{64}$/.test(location.hash)?location.hash.slice(1):null;
if(original)el('hint').append(' 방금 보낸 원본과 비교해요.');
const canvas=el('preview'),view=canvas.getContext('2d');
const tiny=document.createElement('canvas');
tiny.width=tiny.height=48;
const sample=tiny.getContext('2d',{willReadFrequently:true});
let version=0,selected,playing=false,loop=0,paintId=0,generation=0;

function status(message,state=''){
  el('status').textContent=message;
  el('status').dataset.state=state;
}
function stop(){
  playing=false;clearTimeout(loop);generation++;
  el('play').textContent='재생';
}
function reset(){
  stop();paintId++;version++;selected=null;
  el('player').hidden=canvas.hidden=true;
  el('empty').hidden=false;el('result').hidden=false;
  el('info').textContent=el('next').textContent='';
}
function dark(image){
  sample.drawImage(image,0,0,48,48);
  const data=sample.getImageData(0,0,48,48).data;
  for(let n=0;n<data.length;n+=4)if(Math.max(data[n],data[n+1],data[n+2])>=24)return false;
  return true;
}
async function decode(bytes,[start,end]){
  const jpeg=new Blob([bytes.subarray(start,end)],{type:'image/jpeg'});
  try{return await createImageBitmap(jpeg);}
  catch{throw new Error('읽을 수 없는 그림이 포함돼 있어요.');}
}
function updateFrame(image,i,meta){
  view.drawImage(image,0,0,canvas.width,canvas.height);
  el('position').value=String(i);
  el('clock').textContent=(i*meta.interval/1000).toFixed(1)+'초';
}
async function show(i){
  const id=++paintId;
  const {bytes,meta}=selected;
  try{
    const image=await decode(bytes,meta.video[i]);
    if(id===paintId)updateFrame(image,i,meta);
    image.close();
  }catch(error){if(id===paintId){stop();status(error.message,'warning');}}
}
el('position').oninput=()=>{stop();show(Number(el('position').value));};
el('play').onclick=()=>{
  if(playing)return stop();
  playing=true;el('play').textContent='멈추기';
  const {meta}=selected,job=++generation;
  let frame=Number(el('position').value);
  if(frame===meta.frames-1)frame=0;
  const start=performance.now()-frame*meta.interval;
  const advance=async()=>{
    if(!playing||job!==generation)return;
    const i=Math.floor((performance.now()-start)/meta.interval);
    if(i>=meta.frames){stop();return show(meta.frames-1);}
    await show(Math.max(0,i));
    if(playing&&job===generation)loop=setTimeout(advance,Math.max(10,start+(i+1)*meta.interval-performance.now()));
  };
  advance();
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});

async function inspect(file){
  reset();
  const id=version;
  el('name').textContent=file.name;
  status('영상 읽는 중…');
  try{
    if(!file.size)throw Error('파일이 비어 있어요. 저장이 끝나지 않았을 수 있어요.');
    if(file.size>96*1024*1024)throw Error('이 화면에서는 96MB 이하의 키링 영상을 확인할 수 있어요.');
    if(typeof createImageBitmap!=='function')throw Error('이 브라우저에서는 영상을 읽을 수 없어요. 컴퓨터의 Chrome이나 Edge에서 확인해 주세요.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(id!==version)return;
    const meta=inspectMovie(bytes);
    const equal=original?await fingerprint(bytes)===original:null;
    if(id!==version)return;
    const {width,height,frames,seconds}=meta;
    canvas.width=width;canvas.height=height;
    el('position').max=String(frames-1);
    let black=0,havePreview=false;
    for(let i=0;i<frames;i++){
      const image=await decode(bytes,meta.video[i]);
      try{
        if(id!==version)return;
        if(image.width!==width||image.height!==height)throw Error('그림 크기가 영상 정보와 달라요.');
        const isDark=dark(image);
        if(isDark)black++;
        if(i===0||(!havePreview&&!isDark))updateFrame(image,i,meta);
        if(!isDark)havePreview=true;
      }finally{image.close();}
      if(i%20===0)status('그림 확인 중  '+(i+1)+' / '+frames);
    }
    selected={bytes,meta};
    el('empty').hidden=true;
    canvas.hidden=el('player').hidden=false;
    el('info').textContent=width+' × '+height+'  ·  '+Number(seconds.toFixed(2))+'초  ·  '+frames+'프레임';
    if(equal===false)status('방금 보낸 원본과 다른 파일이에요.','warning');
    else if(black===frames)status('모든 화면이 검게 보여요.','warning');
    else status(equal?'보낸 원본과 파일 내용이 일치해요.':'영상 전체를 읽었어요.','ok');
    const next=[];
    if(black)next.push('어두운 화면이 '+black+'장 있어요.');
    if(equal===false)next.push('저장 완료 때 표시된 파일 이름을 확인해 주세요.');
    else if(black===frames)next.push('편집기에서 표정이나 그림을 확인해 주세요.');
    else next.push('USB 드라이브를 안전하게 꺼낸 뒤 키링 화면에서도 확인해 주세요.');
    el('next').textContent=next.join(' ');
  }catch(error){
    if(id!==version)return;
    status(error instanceof DOMException?'파일을 열지 못했어요. USB 연결을 확인해 주세요.':error.message,'warning');
    el('next').textContent='다른 파일을 선택하거나 키링 스튜디오에서 다시 저장해 주세요.';
  }
}
el('file').onchange=()=>{
  const file=el('file').files[0];el('file').value='';
  if(file)inspect(file);
};
