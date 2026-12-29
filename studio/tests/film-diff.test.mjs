import test from 'node:test';
import assert from 'node:assert/strict';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/sheet-layout.js';
import '../web/film-diff.js';

const pulse={failure:1150,retry:1920,success:1928,horizon:4880,end:4880};
const ready=650;
const {combine,locate,measure,summarize,counts,csv}=MotionFilmDiff;
function film(aligned,{fps=15,scene=pulse,style=2,columns=1,speed=.5}={}) {
  const {times}=MotionSamples.plan(scene,fps,ready,aligned);
  const frames=times.slice(0,-1).map((at,i)=>({at,ms:times[i+1]-at}));
  return {scene,style,columns,speed,fps,aligned,elapsed:scene.end,
    events:MotionCoverage.intervals(scene,ready),frames};
}

test('the clock, labels and surrounding artwork live outside each measured rectangle',()=>{
  assert.deepEqual(MotionSheet(1,.5),{width:600,height:451,cells:[{x:20,y:60,w:560,h:316}]});
  assert.deepEqual(MotionSheet(2,.5),{width:600,height:611,cells:[
    {x:20,y:60,w:280,h:206},{x:300,y:60,w:280,h:206},
    {x:20,y:330,w:280,h:206},{x:300,y:330,w:280,h:206},
  ]});
  const four=MotionSheet(4,.5);
  assert.deepEqual([four.width,four.height],[1160,341]);
  assert.deepEqual(four.cells.map(c=>c.x),[20,300,580,860]);
});

test('the 8 ms retry and 5 ms success transition use the held frames on both sides',()=>{
  const {spans,stop,points}=combine(film(false),film(true));
  const sample=ms=>spans[locate(spans,ms)];
  assert.equal(spans.length,144);
  assert.equal(stop,4880);
  assert.deepEqual(sample(1920),{at:1920,until:1928,i:28,j:29,event:2});
  assert.equal(points[sample(1927).event].key,'retry');
  assert.deepEqual(sample(1928),{at:1928,until:1933,i:28,j:30,event:3});
  assert.deepEqual(sample(1933),{at:1933,until:1997,i:29,j:30,event:3});
  assert.equal(sample(4879).until,4880);
});

test('a missing event splits a shared hold even without a new frame',()=>{
  const {spans}=combine(film(false),film(false));
  const retry=spans[locate(spans,1920)];
  assert.deepEqual(retry,{at:1920,until:1928,i:28,j:28,event:2});
  assert.ok(spans.every(s=>s.i===s.j));
});

test('the union is symmetric and covers each millisecond once across clocks and shared events',()=>{
  let n=0;
  for(const retry of [1800,1801,1892,1920]) for(const hold of [0,1,8,43,107,481]){
    const scene={...pulse,retry,success:retry+hold};
    const a=film(false,{scene,fps:30,speed:.25}),b=film(true,{scene,speed:2});
    const r=combine(a,b),s=combine(b,a);
    assert.deepEqual(r.spans,s.spans.map(({i,j,...other})=>({...other,i:j,j:i})));
    let end=0;
    for(const span of r.spans){
      assert.equal(span.at,end);
      assert.ok(span.until>span.at);
      end=span.until;
    }
    assert.equal(end,scene.end);
    for(let t=0;t<scene.end;t++) {
      const row=r.spans[locate(r.spans,t)];
      assert.equal(row.i,a.frames.findLastIndex(f=>f.at<=t));
      assert.equal(row.j,b.frames.findLastIndex(f=>f.at<=t));
      assert.equal(row.event,r.points.findLastIndex(p=>p.at<=t));
      n++;
    }
  }
  assert.equal(n,117120);
});

test('use the actual file clock, and only the duration held in both files',()=>{
  const a=film(false),b=film(true);
  b.frames[29].at++;
  b.frames[29].ms--;
  b.frames[28].ms++;
  a.elapsed=1927;
  a.frames.splice(29);
  a.frames[28].ms=60;
  const r=combine(a,b);
  assert.deepEqual(r.spans.at(-1),{at:1921,until:1927,i:28,j:29,event:2});
  assert.equal(r.points.length,3);
  assert.equal(r.stop,1927);
});

test('movies need the same artwork, column layout and cue times',()=>{
  assert.throws(()=>combine(film(false),film(true,{style:1})),/相同样式/);
  assert.throws(()=>combine(film(false,{style:-1,columns:2}),film(true,{style:-1,columns:4})),/列数/);
  assert.throws(()=>combine(film(false),film(true,{scene:{...pulse,success:1930}})),/同一段动画/);
});

test('all three colour channels count once, and the stronger colour includes a step of exactly 16',()=>{
  const a=Uint8Array.of(1,2,3,255, 50,67,93,255, 220,70,9,255, 200,4,18,255);
  const b=Uint8Array.of(1,2,3,255, 65,66,93,255, 220,54,9,255, 200,4,255,255);
  const initial=a.slice(),map=new Uint8Array(a.length);
  assert.deepEqual(measure(a,b,map),{changed:3,strong:2});
  assert.deepEqual(measure(b,a),{changed:3,strong:2});
  assert.deepEqual(measure(a,a),{changed:0,strong:0});
  assert.deepEqual(a,initial);
  assert.deepEqual([...map.slice(4,12)],[116,224,210,255,255,183,106,255]);
});

test('shared sampling points reveal redraw differences independently of hold splits',()=>{
  const report=combine(film(false),film(false));
  for(const span of report.spans) span.deltas=[{changed:span.i===28?20:0,strong:0}];
  assert.ok(report.spans.filter(s=>s.i===28).length>1);
  assert.deepEqual(MotionFilmDiff.common(report,0),{shared:73,different:1});
  const mixed=combine(film(true),film(false));
  for(const span of mixed.spans) span.deltas=[{changed:0,strong:0}];
  assert.deepEqual(MotionFilmDiff.common(mixed,0),{shared:2,different:0});
});

test('aggregate by time, preserve the first peak in a tie and export the selected track',()=>{
  const config={style:-1,columns:4};
  const report=combine(film(false,config),film(true,config));
  const {spans}=report;
  for(const span of spans) span.deltas=Array.from({length:4},()=>({changed:0,strong:0}));
  const at=locate(spans,1920);
  spans[at].deltas[0]={changed:7,strong:3};
  spans[at].deltas[2]={changed:3,strong:1};
  spans[at+1].deltas[0]={changed:7,strong:2};
  spans[at+1].deltas[2]={changed:4,strong:3};
  assert.deepEqual(counts(spans[at],-1),{changed:10,strong:4});
  assert.deepEqual(summarize(spans,-1),{peak:at+1,active:13});
  assert.deepEqual(summarize(spans,0),{peak:at,active:13});
  assert.deepEqual(summarize(spans,3),{peak:0,active:0});
  const data=cell=>csv(report,cell).trim().split('\r\n').map(s=>s.split(','));
  const all=data(-1),single=data(2);
  assert.ok(all.every(r=>r.length===20));
  assert.equal(all.length,spans.length+1);
  assert.deepEqual(all[at+1].slice(0,8),['1920','1928','8','retry','all','29','1867','1933']);
  assert.deepEqual(all[at+1].slice(-3),['230720','10','4']);
  assert.deepEqual(single[at+1].slice(-3),['57680','3','1']);
  assert.equal(single[at+1][4],String(MotionTrace.ids[2]));
});
