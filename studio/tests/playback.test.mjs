import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/apng.js';
import '../web/sheet-layout.js';
import '../web/film-reader.js';
import '../web/playback.js';
import '../web/playback-run.js';

const {segment,layout,inspect,ideal,csv}=MotionPlayback;
const clip=async key=>{
  const bytes=await readFile(new URL('../samples/film/'+key+'.png',import.meta.url));
  return MotionFilm.open(new Blob([bytes]),650,new AbortController().signal);
};
const aligned=await clip('aligned'),regular=await clip('uniform');
const retry=film=>film.events.findIndex(e=>e.keys.includes('retry'));

const part=segment(aligned,1,retry(aligned),0);

test('a callback on the boundary selects the new frame, including repeated timestamps',()=>{
  assert.deepEqual([part.first,part.from,part.to,part.start,part.end],[29,1920000,1928000,0,3000000]);
  const run=inspect(part,[0,1919999,1920000,1920000,1927999,1928000,3050000]);
  assert.deepEqual(run.rows.map(r=>r.index),[0,28,29,29,29,30]);
  assert.deepEqual([run.hits,run.target,run.peak,run.p95],[3,2,0,1919999]);
  assert.equal(run.skipped.length,part.frames.length-4);
  assert.equal(run.rows[0].crossed,27);
  assert.equal(run.skipped[0].before,0);
  assert.equal(run.skipped.at(-1).before,5);
  assert.equal(run.rows[2].crossed,0);
  const report=csv(part,run).trim().split('\r\n').map(r=>r.split(','));
  assert.equal(report.length,7);
  assert.deepEqual(report[3].map(Number),[3,1920000,1920000,0,30,1,1,0,3000000,1920000,1928000,0]);
  assert.equal(Number(report[6][3]),1122000);
});

test('the file missing the retry and the browser skipping it have distinct evidence',()=>{
  const missed=inspect(part,[0,1919000,1929000,3000000]);
  assert.deepEqual([missed.hits,missed.target,missed.skipped.some(f=>f.index===29)],[0,1,true]);
  const blank=segment(regular,1,retry(regular),0);
  assert.equal(blank.first,-1);
  assert.equal(blank.to,blank.from);
  assert.equal(inspect(blank,[0,1921000,3000000]).hits,0);
  for(const hz of [60,90,120,144])assert.equal(ideal(blank,hz),0);
});

test('intersect each target with a three-second playback slice and the nominal callback grid',()=>{
  for(const film of [aligned,regular])for(const rate of [.25,.5,1,2]){
    const picks=[...film.events.map((_,i)=>[i,0]),...film.frames.map((_,i)=>[-1,i])];
    for(const [subject,frame] of picks){
      const part=segment(film,rate,subject,frame);
      assert(part.start>=0&&part.end<=film.elapsed*1000/rate);
      assert.equal(part.end-part.start,Math.min(3000000,film.elapsed*1000/rate));
      assert(part.start<=part.from&&part.from<=part.end);
      assert(part.frames[0].from<=part.start&&part.frames.at(-1).to>=part.end);
      const times=[0];
      for(let t=0;t<part.end-part.start;){
        t+=11000+(times.length*359%13000);
        times.push(t);
      }
      const result=inspect(part,times);
      const truth=times.slice(0,-1).map(t=>film.frames.findLastIndex(f=>f.at*1000<=(t+part.start)*rate));
      assert.deepEqual(result.rows.map(r=>r.index),truth);
      const shown=new Set(truth);
      const gaps=part.frames.filter(f=>!shown.has(f.index));
      assert.equal(gaps.length,result.rows.reduce((n,r)=>n+r.crossed,0));
      assert.deepEqual(result.skipped.map(f=>f.index),gaps.map(f=>f.index));
      for(const f of result.skipped){
        assert(result.rows[f.before].time<f.from);
        assert((result.rows[f.before+1]?.time??part.end)>=Math.min(f.to,part.end));
      }
      assert.equal(result.hits,truth.filter(i=>i>=part.first&&i<=part.last).length);
      for(const hz of [60,90,120,144]){
        let count=0;
        for(let k=0;k*1000000<(part.end-part.start)*hz;k++){
          if(k*1000000>=(part.from-part.start)*hz&&k*1000000<(part.to-part.start)*hz)count++;
        }
        assert.equal(ideal(part,hz),count);
      }
    }
  }
});

test('the image atlas covers each grid, never enlarges, and stays within the pixel budget',()=>{
  for(const [width,height] of [[600,451],[600,611],[1160,341]])for(let n=1;n<=360;n++){
    const {w,h,columns,rows,allocation}=layout(width,height,n);
    assert(w>0&&h>0&&w<=width&&h<=height);
    assert(Math.abs(w*height-h*width)<=Math.max(width,height));
    assert(columns*rows>=n&&w*columns<=4096&&h*rows<=4096);
    assert.equal(allocation,w*h*columns*rows);
    assert(allocation<=13000000);
  }
  assert.equal(layout(600,451,24).w,600);
  assert.equal(layout(600,451,46).w,600);
});

function clock(){
  let tick;
  return {
    requestAnimationFrame(fn){assert(!tick);tick=fn;return 1;},
    cancelAnimationFrame(id){assert.equal(id,1);tick=null;},
    advance(t){const f=tick;tick=null;f(t);},
    get waiting(){return !!tick;},
  };
}

test('a slow callback skips complete frames and a repeated frame draws once',async()=>{
  const c=clock(),drawn=[];
  const result=MotionPlayRun.record(part,i=>drawn.push(i),new AbortController().signal,c);
  for(const t of [0,.0001,1919.9994,1920.0002,1928,3005])c.advance(3600.125+t);
  const times=await result;
  assert.deepEqual(times,[0,0,1919999,1920000,1928000,3005000]);
  assert.deepEqual(drawn,[0,28,29,30]);
  assert(!c.waiting);
});

test('cancelling during a run removes the callback and discards the partial series',async()=>{
  const c=clock(),ctrl=new AbortController();
  const result=MotionPlayRun.record(part,()=>{},ctrl.signal,c);
  c.advance(0);
  ctrl.abort();
  await assert.rejects(result,{name:'AbortError'});
  assert(!c.waiting);
});
