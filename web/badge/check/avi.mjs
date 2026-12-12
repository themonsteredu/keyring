import {isStudioVideo} from '../artwork.mjs';

// Only parse the layout produced by the studio's AVI writer. Never assume that
// membership in BAG means a file belongs to the studio.
export function inspectMovie(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const uint=i=>view.getUint32(i,true);
  const four=i=>String.fromCharCode(bytes[i],bytes[i+1],bytes[i+2],bytes[i+3]);
  const broken=()=>{throw new Error('영상이 끝까지 저장되지 않았거나 파일이 손상됐어요.');};
  if(bytes.length<12||four(0)!=='RIFF'||four(8)!=='AVI ')throw new Error('키링 스튜디오에서 보낸 AVI 파일을 선택해 주세요.');
  if(uint(4)+8!==bytes.length||bytes.length<5746)broken();
  if(!isStudioVideo(bytes.subarray(0,5746),bytes.length))throw new Error('키링 스튜디오에서 만든 영상 형식을 확인하지 못했어요.');
  const width=uint(64),height=uint(68),frames=uint(48),interval=uint(32)/1000;
  if(width<32||width>1024||height!==width||!frames||!interval)broken();
  const end=5742+uint(5738);
  if(end<=5746||end+8>bytes.length||four(end)!=='idx1'||end+8+uint(end+4)!==bytes.length)broken();
  const video=[];
  let position=5746,index=end+8;
  while(position<end){
    if(index+16>bytes.length||position+8>end)broken();
    const type=four(position),size=uint(position+4);
    if(four(index)!==type||uint(index+8)!==position-5742||uint(index+12)!==size||position+8+size>end)broken();
    const from=position+8,to=from+size;
    if(type==='00dc'){
      if(size<4||bytes[from]!==255||bytes[from+1]!==216||bytes[to-2]!==255||bytes[to-1]!==217)broken();
      video.push([from,to]);
    }else if(type!=='01wb')broken();
    index+=16;position=to+(size&1);
  }
  if(position!==end||index!==bytes.length||video.length!==frames)broken();
  return {width,height,frames,interval,seconds:frames*interval/1000,video};
}

export async function fingerprint(bytes) {
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
