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
import '../web/refresh.js';

const {period,frequencies,exposure,schedule,phaseAt,bounds,cycleHits,count,nearby,csv}=MotionRefresh;
const clip=async key=>{
  const bytes=await readFile(new URL('../samples/film/'+key+'.png',import.meta.url));
  return MotionFilm.open(new Blob([bytes]),650,new AbortController().signal);
};
const aligned=await clip('aligned'),regular=await clip('uniform');
const retry=p=>p.events.find(e=>e.keys.includes('retry'));

test('the eight-millisecond hold survives in 96% of start phases at half speed and 48% at normal speed on 60 Hz',()=>{
  const p=schedule(aligned,60);
  const row=retry(p);
  assert.deepEqual([row.first,row.last,p.speed,p.loops],[29,29,.5,5]);
  assert.deepEqual(bounds(row),{min:0,max:1,covered:1920});
  assert.deepEqual(exposure(row),[
    {from:0,to:720,hit:true},{from:720,to:800,hit:false},{from:800,to:2000,hit:true},
  ]);
  assert.equal(cycleHits(p,row,720),4);
  assert.equal(cycleHits(p,row,0),5);
  assert.deepEqual(Array.from({length:5},(_,i)=>count(row,phaseAt(p,720,i))),[0,1,1,1,1]);
  assert.deepEqual(frequencies.map(hz=>bounds(retry(schedule(aligned,hz,1))).covered),[960,1440,1920,2000]);
  assert.deepEqual(bounds(retry(schedule(aligned,144,1))),{min:1,max:2,covered:2000});
});

test('the instant at the right edge shows success, one phase tick earlier still shows the retry',()=>{
  const p=schedule(aligned,60);
  const next=nearby(p,retry(p),720);
  assert.deepEqual(next.map(i=>i.index),[28,28,30,30,30]);
  assert.equal(next[2].ms,3856);
  assert.ok(next.every(i=>!i.hit));
  const before=nearby(p,retry(p),719);
  assert.equal(before[2].index,29);
  assert.ok(before[2].hit);
  assert.equal(nearby(p,retry(p),800)[2].ms,3840);
});

test('a skipped cue remains absent regardless of speed or display rate',()=>{
  for(const hz of frequencies) for(const speed of [.25,.5,1,2]) {
    const p=schedule(regular,hz,speed),row=retry(p);
    assert.equal(row.first,-1);
    assert.equal(bounds(row).covered,0);
    assert.equal(cycleHits(p,row,1777),0);
    assert.equal(nearby(p,row,1042).filter(i=>i.hit).length,0);
  }
});

// Walk actual refresh instants on the unscaled playback timeline. The
// reference only knows the PNG durations, not any interval arithmetic.
test('the phase sweep agrees with literal refresh playback across every start phase',()=>{
  for(const film of [aligned,regular]) for(const speed of [.25,.5,1,2]) for(const hz of frequencies) {
    const p=schedule(film,hz,speed);
    const ends=film.frames.map(f=>(f.at+f.ms)*hz*2/speed);
    const tally=new Int32Array(ends.length);
    const distinct=new Int32Array(period);
    for(let phase=0;phase<period;phase++) {
      let i=0,last=-1;
      for(let tick=phase;tick<ends.at(-1);tick+=period) {
        while(ends[i]<=tick)i++;
        if(last===i)continue;
        distinct[phase]++;
        tally[i]++;
        last=i;
      }
    }
    assert.deepEqual(p.visible.values,distinct);
    assert.deepEqual(p.frames.map(row=>bounds(row).covered),Array.from(tally));
    assert.deepEqual([p.visible.min,p.visible.max],[Math.min(...distinct),Math.max(...distinct)]);
  }
});

test('a complete repeat cycle matches the predicted count at every covered residue',()=>{
  for(const ms of [1,7,8,19,85,200,1175,2000,2999,6000,65535]) {
    const film={events:[],frames:[{at:0,ms:91},{at:91,ms},{at:91+ms,ms:301}]};
    for(const hz of frequencies) for(const speed of [.25,.5,1,2]) {
      const p=schedule(film,hz,speed),row=p.frames[1];
      for(let offset=0;offset<p.step;offset++) {
        let visible=0;
        const seen=new Set();
        for(let i=0;i<p.loops;i++) {
          const phase=phaseAt(p,offset,i);
          assert.ok(!seen.has(phase));
          seen.add(phase);
          if(count(row,phase)>0) visible++;
        }
        assert.equal(phaseAt(p,offset,p.loops),offset);
        assert.equal(visible,cycleHits(p,row,offset));
      }
    }
  }
});

test('on a loop shorter than a refresh there may be zero screen samples',()=>{
  const p=schedule({frames:[{at:0,ms:1}],events:[]},60,2),row=p.frames[0];
  assert.deepEqual(nearby(p,row,60),[]);
  assert.equal(nearby(p,row,59).length,1);
  assert.equal(cycleHits(p,row,0),3);
  assert.equal(p.loops,100);
});

test('the CSV retains the initial phase, local phase and full cycle',()=>{
  const p=schedule(aligned,60);
  const lines=csv(p,720,1).trim().split('\r\n');
  assert.equal(lines.length,74);
  assert.deepEqual(lines[30].split(',').map(Number),[30,1920,8,60,.5,720,2,1520,1,0,1,1920,4,5]);
});

test('a duration of exactly one refresh works at every phase',()=>{
  assert.equal(MotionRefresh.fastest(0,120),undefined);
  assert.equal(MotionRefresh.fastest(4,60),undefined);
  assert.equal(MotionRefresh.fastest(5,60),.25);
  assert.equal(MotionRefresh.fastest(8,60),.25);
  assert.equal(MotionRefresh.fastest(8,90),.5);
  assert.equal(MotionRefresh.fastest(8,120),.5);
  assert.equal(MotionRefresh.fastest(8,144),1);
  assert.equal(MotionRefresh.fastest(25,120),2);
  assert.equal(MotionRefresh.fastest(25,80),2);
  for(const hz of frequencies) for(let length=1;length<=90;length++) {
    const best=MotionRefresh.fastest(length,hz);
    const expected=[.25,.5,1,2].filter(speed=>length/speed>=1000/hz).at(-1);
    assert.equal(best,expected);
  }
});

test('retiming shares every compressed frame and the poster, and survives a full speed round trip',async()=>{
  for(const film of [aligned,regular]) {
    const bytes=Buffer.from(await film.file.arrayBuffer());
    for(const speed of [.25,.5,1,2]) {
      const next=film.atRate(speed);
      assert.equal(next.type,'image/png');
      const copy=await MotionFilm.open(next,650,new AbortController().signal);
      assert.equal(copy.speed,speed);
      assert.deepEqual(copy.scene,film.scene);
      assert.deepEqual(copy.events,film.events);
      assert.equal(copy.aligned,film.aligned);
      assert.equal(copy.elapsed,film.elapsed);
      assert.equal(copy.frames.length,film.frames.length);
      assert.deepEqual(await copy.compressed(copy.poster),await film.compressed(film.poster));
      for(const [i,f] of copy.frames.entries()) {
        const src=film.frames[i];
        for(const k of ['x','y','w','h','ms','at','length'])assert.equal(f[k],src[k]);
        assert.deepEqual(await copy.compressed(f),await film.compressed(src));
      }
      assert.ok(Buffer.from(await copy.atRate(film.speed).arrayBuffer()).equals(bytes));
    }
  }
});
