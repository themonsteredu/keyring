import assert from 'node:assert/strict';
import test from 'node:test';
import { command, crc16, frameReader, normalRequest, pictureSize, response, sendFile, u16, u32 } from '../web/badge/protocol.mjs';

test('split and coalesced E01 notifications preserve boundaries and validate checksums', () => {
  const decoder=frameReader(true);
  const a=normalRequest(0xc7,[1,112,1,112,1,112,1,112,1,0,0,0,1],1);
  const corrupted=a.slice(); corrupted[1]^=1;
  assert.deepEqual(decoder(corrupted),[]);
  assert.deepEqual(decoder(a.slice(0,2)),[]);
  assert.deepEqual(pictureSize(decoder(a.slice(2))[0].data),{width:368,height:368});
  const rcsp=frameReader(false), first=command(0x1d,9,[0,0,4,...u32(100)]);
  assert.deepEqual(rcsp(first.slice(0,2)),[]);
  const packets=rcsp([...first.slice(2),...response(0x1b,19,[0,4])]);
  assert.deepEqual(packets.map((p)=>[p.op,p.seq,p.request]),[[0x1d,9,true],[0x1b,19,false]]);
  assert.equal(crc16(new TextEncoder().encode('123456789')),0x31c3);
});

function badgeExchange(bytes,{ dropTail=false, finish=0 }={}) {
  const replies=[], blocks=[], names=[];
  let offset=0;
  const push=(raw)=>replies.push(...frameReader(false)(raw));
  return {names, blocks, io:{
    write: async(raw)=>{
      const p=frameReader(false)(raw)[0];
      if (!p.request) { if(p.op===0x20) names.push(new TextDecoder().decode(Uint8Array.from(p.data)));return; }
      if (p.op===1) {
        assert.equal(p.data[0],0x1d);
        const part=p.data.slice(4);
        assert.equal(crc16(part),p.data[2]*256+p.data[3]);
        blocks.push([offset+p.data[1]*6,...part]);return;
      }
      const record=[0xff,14,2,4,0,0,0,0,0,0,0,0,0,0,0,5];
      const result={7:record,0x21:[],0x27:[1],0x1b:[0,6]}[p.op];
      assert.ok(result);
      push(response(p.op,p.seq,result));
      if(p.op===0x1b) {
        const windows=dropTail?[[0,10]]:[[0,10],[10,20],[0,2]];
        for(const [start,length] of windows) push(command(0x1d,29,[0,...u16(length),...u32(start)]));
        push(command(0x20,30,[]));
        push(command(0x1c,31,[finish]));
      }
    },
    take:async(match)=>{
      const i=replies.findIndex(match);
      assert.notEqual(i,-1,'unexpected request from host');
      const m=replies.splice(i,1)[0];
      if(m.op===0x1d)offset=m.data[6];
      return m;
    }
  }};
}

test('send completes only after badge commits all image ranges with an AVI filename',async()=>{
  const bytes=Uint8Array.from({length:28},(_,i)=>i+55);
  const device=badgeExchange(bytes), progress=[];
  await sendFile(device.io,bytes,(p)=>progress.push(p));
  const sent=new Uint8Array(bytes.length);
  for(const [offset,...block] of device.blocks)sent.set(block,offset);
  assert.deepEqual(sent,bytes);
  assert.match(device.names[0],/^M[0-9A-F]{7}\.AVI\x00\x00$/);
  assert.deepEqual(progress,[35,100,100]);
});

test('incomplete ranges and device-reported write failures are not successes',async()=>{
  const bytes=new Uint8Array(28);
  for(const config of [{dropTail:true}, {finish:5}]) {
    await assert.rejects(sendFile(badgeExchange(bytes,config).io,bytes,()=>{}),/저장/);
  }
});
