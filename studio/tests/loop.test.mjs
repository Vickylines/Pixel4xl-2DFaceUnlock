import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crc32} from 'node:zlib';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/apng.js';

const {loopDocument,loopFrom,open}=MotionData;
const scene={failure:1150,retry:1920,success:1928,horizon:4880,end:4880};
const rate=.5,ready=650;
const options={fps:15,rate,aligned:true};
const sample=loopDocument(scene,2,1,1920,options);
const artwork=blob=>new File([blob],'export.png',{type:'image/png'});
async function encode(document=sample) {
  const {times}=MotionSamples.plan(scene,15,ready,true);
  const pixels=new Uint32Array(6).fill(0xff1080c0);
  return MotionPng.encode({width:3,height:2,frame:()=>pixels,times,at:1920,rate,
    signal:new AbortController().signal,progress(){},document});
}

test('each layout reopens at its cover with the same scene, speed and sampling',()=>{
  for(const [style,columns] of [[-1,4],[-1,2],[0,1],[1,1],[2,1],[3,1]]) {
    for(const fps of [15,30]) for(const rate of [.25,.5,1,2]) for(const aligned of [true,false]) {
      const doc=loopDocument(scene,style,columns,0,{fps,rate,aligned});
      assert.deepEqual(loopFrom(doc,ready),{scene,style,time:0,speed:rate,output:{columns,fps,aligned}});
    }
  }
});

test('open an original loop with a single bounded read, even if it has a long payload',async()=>{
  const blob=await encode();
  const data=new Uint8Array(await blob.arrayBuffer());
  assert.equal(Buffer.from(data).toString('ascii',57,61),'iTXt');
  const end=61+new DataView(data.buffer).getUint32(53);
  assert.equal(crc32(data.subarray(57,end)),new DataView(data.buffer).getUint32(end));
  const calls=[];
  const file={name:'动图.APNG',size:32*1024*1024,slice(start,end){
    calls.push([start,end]);
    return blob.slice(start,end);
  }};
  const result=await open([file],ready);
  assert.deepEqual(calls,[[0,4096]]);
  assert.deepEqual(result,{scene,time:1920,style:2,speed:.5,output:{columns:1,fps:15,aligned:true}});
});

test('frame records, filenames and unrelated fields stay out of saved settings',async()=>{
  const source={...scene,frames:[[1,2,3]],note:'private',filename:'record.json'};
  assert.deepEqual(loopDocument(source,2,1,1920,{...options,frames:source.frames}),sample);
  assert.deepEqual(loopFrom({...sample,filename:'extra',measurements:[44,42]},ready),loopFrom(sample,ready));
});

test('a still, a broken timing record and an invalid edit leave the caller in control',async()=>{
  const valid=await encode();
  const file=artwork(valid);
  assert.deepEqual((await open([file,file],ready)).movies,[file,file]);
  await assert.rejects(open([file,file,file],ready),/单独/);
  await assert.rejects(open([file,new File(['{}'],'report.json')],ready),/单独/);
  await assert.rejects(open([artwork(await encode(null))],ready),/原始动图/);
  await assert.rejects(open([artwork(valid.slice(0,80))],ready),/原始动图/);
  await assert.rejects(open([artwork('text')],ready),/原始动图/);
  const bytes=new Uint8Array(await valid.arrayBuffer());
  bytes[110]^=1;
  await assert.rejects(open([artwork(bytes)],ready),/损坏/);
  for(const change of [{style:3},{style:-1},{columns:2},{columns:4},{fps:'15'},{rate:0},{aligned:0},
      {retryMs:1},{successMs:50},{durationMs:0},{coverMs:4881},{coverMs:-1},{coverMs:1.2},{version:2}])
    assert.throws(()=>loopFrom({...sample,...change},ready));
});
