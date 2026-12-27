import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import '../web/apng.js';

function options() {
  const pixels=new Uint32Array(16).fill(0xff0000ff);
  return {width:4,height:4,end:3067,fps:30,rate:.25,at:1000,
    signal:new AbortController().signal,progress(){},frame:()=>pixels};
}
async function blocks(settings) {
  const file=Buffer.from(await (await MotionPng.encode(settings)).arrayBuffer());
  const parts=[];
  for(let i=8;i<file.length;) {
    const size=file.readUInt32BE(i);
    parts.push({name:file.toString('ascii',i+4,i+8),data:file.subarray(i+8,i+8+size)});
    i+=12+size;
  }
  return parts;
}

test('non-integral frame counts keep exact playback time without a zero-delay tail',async()=>{
  for(const fps of [15,30]) for(const rate of [.25,.5,1,2]) for(const end of [3067,4880,4899,4900]) {
    const settings={...options(),fps,rate,end};
    const parts=await blocks(settings);
    const frames=parts.filter(p=>p.name==='fcTL');
    const expected=Math.round(settings.end*fps/1000);
    assert.equal(frames.length,expected);
    let ms=0;
    for(const [index,{data}] of frames.entries()) {
      assert.equal(ms,Math.round(index*1000/fps));
      assert.equal(data.readUInt16BE(22),rate*1000);
      assert.ok(data.readUInt16BE(20)>0);
      ms+=data.readUInt16BE(20);
    }
    assert.equal(ms,settings.end);
  }
});

test('a held drawing uses a transparent pixel and the next change retains its coordinates',async()=>{
  const settings={...options(),end:100,frame:t=>{
    const pixels=new Uint32Array(16).fill(0xff0000ff);
    if (t>=67) pixels[14]=0xffffffff;
    return pixels;
  }};
  const parts=await blocks(settings);
  const boxes=parts.filter(p=>p.name==='fcTL').map(({data})=>[4,8,12,16].map(offset=>data.readUInt32BE(offset)));
  assert.deepEqual(boxes,[[4,4,0,0],[1,1,0,0],[1,1,2,3]]);
  const hold=parts.filter(p=>p.name==='fdAT')[1];
  assert.deepEqual(inflateSync(hold.data.subarray(4)),Buffer.alloc(5));
});

test('cancellation stops before drawing the next frame',async()=>{
  const cancel=new AbortController();
  let calls=0;
  await assert.rejects(MotionPng.encode({...options(),signal:cancel.signal,progress(){
    if(++calls===3) cancel.abort();
  }}),{name:'AbortError'});
  assert.equal(calls,3);
});
