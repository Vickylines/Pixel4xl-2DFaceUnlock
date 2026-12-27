import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';

const data=await Promise.all([0,1,2,3].map(async n=>
  JSON.parse(await readFile(new URL('../samples/'+n+'.json',import.meta.url)))));
const traces=data.map(item=>MotionData.traceFrom(item,650));
const file=value=>new Blob([JSON.stringify(value)]);
const open=value=>MotionData.open([file(value)],650);
const {FramePoint}=MotionTrace;
const focus=traces[2],island=traces[1];
const anchor=new FramePoint(focus,103);
const group=MotionData.comparisonOf(traces,island,anchor);

function paths(items) {
  if(items.length===0) return [[]];
  return items.flatMap(item=>paths(items.filter(t=>t!==item)).map(more=>[item,...more]));
}

test('every visit matches the reference directly and every round trip returns the original ordinal',()=>{
  let routes=0,drift=0,largest=0;
  for(const source of traces) {
    const orders=paths(traces.filter(trace=>trace!==source));
    for(const [index,time] of source.positions.entries()) {
      const point=new FramePoint(source,index);
      const best=new Map(traces.map(trace=>[trace,Math.min(...trace.positions.map(t=>Math.abs(t-time)))]));
      for(const order of orders) {
        let oldTime=time,oldIndex;
        for(const trace of [...order,source]) {
          oldIndex=MotionTrace.nearest(trace.positions,oldTime);
          oldTime=trace.positions[oldIndex];
          assert.equal(Math.abs(trace.positions[point.match(trace)]-time),best.get(trace));
        }
        if(oldIndex!==index) drift++;
        largest=Math.max(largest,Math.abs(oldTime-time));
        assert.equal(point.match(source),index);
        routes++;
      }
    }
  }
  // These counts describe the bundled emulator recording, not a device benchmark.
  assert.deepEqual({routes,drift,largest},{routes:6804,drift:756,largest:168});
});

test('largest gap leads to the 1.715 s failure before the retry prompt appears',()=>{
  const gap=MotionData.widestGap(traces,focus);
  assert.equal(gap.distance,168);
  assert.equal(gap.other,island);
  assert.equal(gap.point.index,103);
  assert.equal(gap.point.time,1715);
  assert.equal(gap.point.match(island),82);
  const ms=island.positions[82];
  assert.equal(gap.point.offset(ms),'当前晚 168 ms');
  assert.equal(MotionStory.caption(focus.scene,1715,650),'识别失败');
  assert.equal(MotionStory.caption(island.scene,ms,650),'上滑重试');
  assert.equal(MotionData.widestGap([focus,focus],focus),null);
  assert.equal(gap.point.offset(1714),'当前早 1 ms');
});

test('on-disk ordinals are one-based, duplicate times preserve the chosen row',async()=>{
  const {traces:opened,selection,point}=await open(group);
  assert.equal(selection,1);
  assert.equal(point.source,opened[2]);
  assert.equal(point.index,103);
  assert.equal(point.match(opened[selection]),82);
  assert.deepEqual(group,{format:'motion-comparison',version:1,selectedRecord:2,referenceRecord:3,
    referenceFrame:104,records:data});
  const twice=MotionData.traceFrom({...data[1],frames:[[0,0,1,-1,0,-1],[0,2,3,-1,0,-1]]},650);
  const next=await open(MotionData.comparisonOf([island,twice],island,new FramePoint(twice,1)));
  assert.equal(next.point.match(next.traces[1]),1);
  assert.equal(next.point.match(next.traces[0]),0);
});

test('reject partial, mixed, oversized or ambiguous groups before opening a report',async()=>{
  for(const invalid of [{version:2},{selectedRecord:0},{selectedRecord:'1'},{selectedRecord:5},
    {referenceRecord:1.5},{referenceRecord:5},{referenceRecord:'2'},{referenceFrame:0},{referenceFrame:295},
    {referenceFrame:'3'},{records:[data[0]]},{records:Array(9).fill(data[0])},
    {records:[data[0],{...data[1],failureMs:1130}]},{records:[data[1],{...data[0],frames:[]}]}])
    await assert.rejects(open({...group,...invalid}));
  await assert.rejects(MotionData.open([file(group),file(data[0])],650),/单独/);
  await assert.rejects(MotionData.open([{size:16*1024*1024+1}],650),/16 MB/);
});
