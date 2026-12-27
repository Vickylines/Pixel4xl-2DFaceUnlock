import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';

const ready=650;
const {open,traceFrom,sceneFrom,documentFor,documentOf,key,analyze,csv,milliseconds}=MotionData;
const {move,first,repeat,record,capture,phases}=MotionStory;
const demo=JSON.parse(await readFile(new URL('short-retry.json',import.meta.url)));
const custom={failure:1150,retry:1920,success:3100,horizon:4500,end:4880};
const fields={format:'motion-frames',version:2,style:5,api:35,drawings:7,droppedReports:1,columns:MotionTrace.columns};
const raw={...demo,...fields,frames:[
  [0,0,15_000_000,16_000_000,500_000,120_000],
  [1150,1,17_000_000,17_000_000,0,-1],
  [1920,2,40_000_000,30_000_000,650_000,0],
  [1920,3,40_000_000,-1,-1,-1],
  [3100,4,16_666_667,16_666_668,350_000,50_000],
  [4880,5,12_000_000,-1,600_000,50_000]
]};
const file=src=>new Blob([typeof src==='string'?src:JSON.stringify(src)],{type:'application/json'});

test('the shared Studio file preserves last hold, horizon and Android style ID',async()=>{
  assert.deepEqual(documentFor(custom,2),demo);
  assert.deepEqual(await open([file(demo)],ready),{scene:custom,style:2});
  const inside=move(custom,'success',2510,ready);
  assert.equal(inside.end,4500);
  assert.notEqual(key(inside),key(custom));
  assert.deepEqual(MotionTrace.ids.map((_,i)=>documentFor(inside,i).style),[0,1,5,6]);
});

test('all styles round-trip for presets, short phases, no retry and a 39.56 s clip',()=>{
  let longest=record();
  for(const [key,t] of [['failure',12000],['retry',24000],['success',36000]])
    longest=capture(longest,key,t,ready);
  longest=move(longest,'success',longest.horizon,ready);
  assert.equal(longest.end,39560);
  for(const scene of [first(),repeat(),custom,longest,move(first(),'success',0,ready),
      {failure:0,retry:650,success:650,end:3000,horizon:3000}]) {
    for(let style=0;style<4;style++)
      assert.deepEqual(sceneFrom(documentFor(scene,style),ready),{scene,style});
    const spans=phases(scene);
    assert.equal(spans.reduce((t,p)=>t+p.end-p.start,0),scene.end);
    assert.ok(spans.every(p=>p.start<p.end));
  }
});

test('drafts, unrecognized fields, repeated names and shifted timing limits are rejected',async()=>{
  const bad=[
    {version:2},{style:4},{style:'5'},{failureMs:-1},{failureMs:1300},{successMs:1919},
    {successMs:4501},{retryMs:1919.9},{retryMs:-1},{durationMs:4500},{horizonMs:2999},
    {horizonMs:37781,durationMs:37781},{successMs:-1},{title:'unrelated'}
  ];
  for(const extra of bad) await assert.rejects(open([file({...demo,...extra})],ready));
  assert.throws(()=>sceneFrom(documentFor(record(),0),ready));
  await assert.rejects(open([file('{"style":6,'+JSON.stringify(demo).slice(1))],ready));
  await assert.rejects(open([file(JSON.stringify(demo)+' '.repeat(4096))],ready),/大小/);
  await assert.rejects(open([file('broken')],ready),/JSON/);
});

test('a selection opens atomically and is bounded before reading the payload',async()=>{
  await assert.rejects(open([],ready));
  await assert.rejects(open([file(raw),file(demo)],ready),/单独/);
  await assert.rejects(open([file(raw),file({...raw,drawings:0})],ready),/帧数/);
  await assert.rejects(open([file(raw),{size:MotionTrace.maxFileBytes+1}],ready),/2 MB/);
  const max=Array.from({length:8},()=>file(raw));
  assert.equal((await open(max,ready)).traces.length,8);
  await assert.rejects(open([...max,file(raw)],ready),/八份/);
});

test('v1 retains the fixed retry story and v2 requires a renderer that can seek to custom times',async()=>{
  const legacy=JSON.parse(await readFile(new URL('../../showcase/inspection/samples/0.json',import.meta.url)));
  const old=traceFrom(legacy,ready);
  assert.deepEqual(old.scene,repeat());
  assert.deepEqual(documentOf(old),legacy);
  assert.equal(old.p95,MotionTrace.read(legacy,'reference').p95);
  assert.throws(()=>MotionTrace.read(raw,'extended'),/动画实验室/);
  assert.deepEqual(documentOf(traceFrom(raw,ready)),raw);
  assert.throws(()=>traceFrom({...raw,horizonMs:5000},ready),/播放长度/);
  assert.throws(()=>traceFrom({...raw,frames:[[4881,0,1,1,1,1]]},ready),/顺序/);
  assert.throws(()=>traceFrom({...raw,frames:[raw.frames[0],raw.frames[0]]},ready),/顺序/);
  assert.throws(()=>traceFrom({...raw,api:28},ready),/JSON/);
  assert.throws(()=>traceFrom({...raw,columns:[...raw.columns].reverse()},ready),/JSON/);
});

test('exact event boundaries, duplicate positions and the last endpoint have one owner each',()=>{
  const t=traceFrom(raw,ready);
  const all=analyze(t);
  assert.deepEqual(all.segments.map(p=>[p.key,p.first,p.stop,p.peak]),[
    ['scan',0,1,0],['failure',1,2,1],['retry',2,4,2],['success',4,6,4]
  ]);
  assert.equal(all.median,16_666_667);
  assert.equal(all.p95,40_000_000);
  assert.equal(all.draw95,650_000);
  assert.equal(all.gpu95,120_000);
  for(const name of ['median','p95','peak','late','compared']) assert.deepEqual(all[name],t[name]);
  assert.equal(MotionTrace.nearest(t.positions,1920),2);
  assert.equal(all.peak,2);
  assert.equal(all.compared,4);
  assert.deepEqual(all.late,[1,2]);
  assert.equal(milliseconds(17_005_000),'17.01');
  assert.equal(milliseconds(-1),'—');
});

test('empty stages and missing GPU and deadline readings stay distinct from zero',()=>{
  const t=traceFrom({...raw,api:29,frames:[[0,0,12_000_000,-1,0,-1]]},ready);
  const all=analyze(t);
  assert.equal(all.compared,0);
  assert.equal(all.draw95,0);
  assert.equal(all.gpu95,-1);
  assert.deepEqual(all.segments.map(p=>p.p95),[12_000_000,-1,-1,-1]);
  assert.deepEqual(all.segments.map(p=>p.peak),[0,-1,-1,-1]);
  assert.equal(analyze(t,90).compared,1);
  assert.deepEqual(analyze(t,90).late,[0]);
  assert.throws(()=>analyze(t,20));
});

test('simulation and CSV leave the source deadline and missing values intact',()=>{
  const t=traceFrom({...raw,note:'</script>',serial:'device'},ready);
  const original=documentOf(t);
  assert.deepEqual(original,raw);
  assert.deepEqual(analyze(t,60).late,[1,2,3,4]);
  assert.deepEqual(analyze(t,90).late,[0,1,2,3,4,5]);
  assert.deepEqual(analyze(t).late,[1,2]);
  assert.deepEqual(documentOf(t),original);
  const lines=csv(t,60).trim().split('\r\n');
  assert.equal(lines.length,7);
  assert.equal(lines[4],'1920,3,40000000,-1,-1,-1,retry,,60,1');
  assert.equal(lines[5],'3100,4,16666667,16666668,350000,50000,success,0,60,1');
  assert.equal(csv(t).trim().split('\r\n')[4],'1920,3,40000000,-1,-1,-1,retry,');
  assert.doesNotMatch(JSON.stringify(original)+csv(t,60),/script|device/);
});
