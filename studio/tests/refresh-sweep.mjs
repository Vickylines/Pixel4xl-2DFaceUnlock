// Run after film-compare.mjs. Check real exported APNGs using the frame
// control records directly, independently of the browser's PNG reader.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/apng.js';
import '../web/sheet-layout.js';
import '../web/film-reader.js';
import '../web/refresh.js';
import {chunks} from './verify-png.mjs';

const dir=resolve('reports',process.env.ENGINE||'chromium','film','comparison');
const names=['single-a','single-b','grid-2-a','grid-2-b','grid-4-a','grid-4-b','fast'];
const speeds=[.25,.5,1,2],frequencies=[60,90,120,144];
const read=raw=>MotionFilm.open(new Blob([raw]),650,new AbortController().signal);
const results=[];
let loopStarts=0,holds=0,exports=0,visits=0;
const median=values=>values.sort((a,b)=>a-b)[values.length>>1];
const measure=async fn=>{
  const times=[];
  for(let i=0;i<13;i++) {
    const start=performance.now();
    await fn();
    if(i>=2)times.push(performance.now()-start);
  }
  return +median(times).toFixed(3);
};

function screen(stops,speed,hz) {
  const times=stops.map(stop=>stop*2*hz/speed);
  const shown=new Int32Array(times.length);
  const counts=new Int32Array(2000);
  for(let start=0;start<2000;start++) {
    let index=0,previous=-1;
    for(let tick=start;tick<times.at(-1);tick+=2000) {
      while(times[index]<=tick)index++;
      if(index!==previous) {
        counts[start]++;
        shown[index]++;
        previous=index;
      }
      visits++;
    }
    loopStarts++;
  }
  return {counts,shown};
}
for(const name of names) {
  const raw=await readFile(resolve(dir,name+'.png'));
  const film=await read(raw);
  const blocks=[...chunks(raw)],stops=[];
  let time=0;
  for(const {name,body} of blocks) if(name==='fcTL') {
    time+=body.readUInt16BE(20);
    stops.push(time);
  }
  assert.equal(stops.length,film.frames.length);
  const clocks=[];
  for(const speed of speeds) {
    const copy=Buffer.from(await film.atRate(speed).arrayBuffer());
    const next=await read(copy);
    assert.equal(next.speed,speed);
    assert.deepEqual(next.scene,film.scene);
    const after=[...chunks(copy)];
    assert.equal(after.length,blocks.length);
    for(const [i,{name,body}] of after.entries()) {
      assert.equal(name,blocks[i].name);
      if(name==='fcTL') {
        const original=Buffer.from(blocks[i].body);
        original.writeUInt16BE(speed*1000,22);
        assert.ok(body.equals(original));
        holds++;
      } else if(name!=='iTXt') assert.ok(body.equals(blocks[i].body));
    }
    assert.ok(raw.equals(Buffer.from(await next.atRate(film.speed).arrayBuffer())));
    exports++;
    for(const hz of frequencies) {
      const plan=MotionRefresh.schedule(next,hz);
      const {counts,shown}=screen(stops,speed,hz);
      assert.deepEqual(plan.visible.values,counts);
      assert.deepEqual(plan.frames.map(f=>MotionRefresh.bounds(f).covered),Array.from(shown));
      const cue=plan.events.find(e=>e.keys.includes('retry'));
      const retry=MotionRefresh.bounds(cue).covered;
      clocks.push({speed,hz,retry,min:plan.visible.min,max:plan.visible.max,loops:plan.loops});
    }
  }
  // Include the read of the new PNG bytes. Exclude disk writes.
  const retimeMs=await measure(()=>film.atRate(.25).arrayBuffer());
  const chartMs=await measure(()=>frequencies.map(hz=>MotionRefresh.schedule(film,hz)));
  results.push({name,bytes:raw.length,frames:film.frames.length,aligned:film.aligned,columns:film.columns,retimeMs,chartMs,clocks});
}
assert.equal(exports,28);
assert.equal(holds,2336);
assert.equal(loopStarts,224000);
const report={node:process.version,loopStarts,visits,exports,holds,results};
await writeFile(resolve(dir,'display.json'),JSON.stringify(report,null,2)+'\n');
console.log(names.length,'APNGs,',exports,'retimed,',holds,'frame controls,',loopStarts,'first phases,',visits,'screen samples');
