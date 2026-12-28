import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/pulse-model.js';

const data=await Promise.all([0,1,2,3].map(async n=>
  JSON.parse(await readFile(new URL('../samples/'+n+'.json',import.meta.url)))));
const traces=data.map(item=>MotionData.traceFrom(item,650));
const {compare,inspect,intervals,csv}=MotionCoverage;
const short={failure:1150,retry:1920,success:1928,end:4880,horizon:4880};
const window=intervals(short,650)[2];

test('the original captures choose the first sample in each event, even when an earlier frame is closer',()=>{
  const report=compare(traces,650,15);
  const ready=report.windows[1];
  assert.equal(ready.at,1800);
  assert.equal(ready.until,1920);
  assert.deepEqual(ready.matches.map(m=>m.delay),[0,83,0,0,0,0]);
  const island=ready.matches[1];
  assert.equal(island.count,2);
  assert.equal(traces[1].positions[island.before],1533);
  assert.equal(traces[1].positions[island.index],1883);
  const retry=report.windows[2];
  assert.deepEqual(retry.matches.map(m=>m.delay),[13,30,13,13,13,0]);
  for (const [i,match] of retry.matches.entries()) {
    const row=report.rows[i];
    assert.ok(row.positions[match.index]>=retry.at);
    assert.ok(row.positions[match.before]<retry.at);
  }
});

test('one run is one vote even if it contains three samples and four export schedules',()=>{
  const group=counts=>counts.map(count=>({traces:[{}],
    rows:[count,1,1,1,1].map(n=>({match:{count:n}}))}));
  const rounds=[group([0,0,1,3]),group([0,0,1,1]),group([0,2,0,1])];
  assert.deepEqual(PulseStudy.repeatability(rounds),{
    counts:[[0,1,2,3]],total:3,histogram:[1,1,1,1],changes:[{row:0,index:1},{row:0,index:2}]
  });
});

test('clock gaps use the selected uniform schedule and count complete pairs separately',()=>{
  const group=(p,q)=>({
    rows:[...[[1917,1933],[1900,1950],[1900,1933],[1920],[1917]].map((positions,i)=>({
      trace:{drawings:positions.length+(i===2?1:0)},positions,match:inspect(positions,window)
    })),...[p,1,q,1].map((count,i)=>({fps:i<2?15:30,match:{count}}))]
  });
  const rounds=[[group(1,0),group(0,1)],[group(0,1)]];
  assert.deepEqual(PulseStudy.clockGaps(rounds,15),{total:5,sampled:1,complete:2,gaps:[16,50,33]});
  assert.deepEqual(PulseStudy.clockGaps(rounds,30),{total:10,sampled:2,complete:4,gaps:[16,50,33,16,50,33]});
});

test('missing a short retry is distinct from ending or starting outside it',()=>{
  assert.deepEqual(inspect([1916,1933],window),{before:0,after:1,count:0,index:-1,delay:null,status:'skipped'});
  assert.equal(inspect([1916],window).status,'ends-early');
  assert.equal(inspect([1928],window).status,'starts-late');
  assert.deepEqual(inspect([1919,1920,1920,1927,1928],window),
    {before:0,after:4,count:3,index:1,delay:0,status:'sampled'});
  const record={scene:short,positions:[0,1919,1925,1928,4880],api:35,style:2};
  for (const fps of [15,30]) {
    const {windows}=compare([record],650,fps);
    assert.deepEqual(windows[2].matches.map(x=>x.delay),[5,null,0]);
    assert.equal(windows[3].matches[0].count,2);
    assert.ok(windows[3].matches[2].count>1);
  }
});

test('shared timestamps produce one visible state and no artificial misses',()=>{
  const scene={...short,retry:1800,success:1800};
  const report=compare([{scene,positions:[1000,1800],api:29,style:0}],650,15);
  assert.deepEqual(report.windows.map(e=>e.keys),[['failure'],['ready','retry','success']]);
  assert.equal(report.windows[0].matches[0].count,0);
  assert.deepEqual(report.windows[1].matches.map(m=>m.count),[1,46,46]);
  const direct={...scene,failure:-1,retry:-1};
  const success=intervals(direct,650);
  assert.equal(success.length,1);
  assert.equal(inspect([4880],success[0]).count,1);
});

test('CSV preserves frame numbers, boundaries and independent clock domains',()=>{
  const lines=csv(compare(traces,650,30)).trim().split('\r\n');
  assert.equal(lines.length,25);
  assert.ok(lines.every(line=>line.split(',').length===17));
  assert.equal(lines[8].split(',').slice(0,10).join(','),'android,2,1,35,,ready,1800,1920,sampled,2');
  assert.ok(lines[8].includes(',1883,83,'));
  assert.equal(lines[12].split(',').slice(0,6).join(','),'aligned,,,,30,ready');
  const gapped=compare([{scene:short,positions:[1919,1928],api:33,style:3}],650,15);
  assert.match(csv(gapped),/android,1,6,33,,retry,1920,1928,skipped,0,,,,1,1919,2,1928/);
});

test('binary searches agree with a linear scan across 12000 duplicate and sparse timelines',()=>{
  let seed=701;
  const next=limit=>Math.floor(((seed=seed*48271%2147483647)/2147483647)*limit);
  for(let i=0;i<12000;i++) {
    const positions=Array.from({length:1+next(40)},()=>1900+next(42)).sort((a,b)=>a-b);
    const got=inspect(positions,window);
    const found=positions.map((t,k)=>[t,k]).filter(([t])=>t>=1920 && t<1928);
    assert.equal(got.index,found[0]?.[1]??-1);
    assert.equal(got.count,found.length);
    assert.equal(got.before,positions.findLastIndex(t=>t<1920));
    assert.equal(got.after,positions.findIndex(t=>t>=1928));
    assert.equal(got.delay,found.length?found[0][0]-1920:null);
  }
});
