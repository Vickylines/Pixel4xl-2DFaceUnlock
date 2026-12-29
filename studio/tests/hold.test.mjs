import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {chunks,combine,filmEvidence} from './verify-png.mjs';
import '../web/hold.js';

const {original,scan,select,table}=MotionHold;
const folder=new URL('../samples/film/',import.meta.url);
const data=JSON.parse(await readFile(new URL('callbacks.json',folder),'utf8'));
const png=await readFile(new URL(data.source,folder));
const frames=filmEvidence(png).csv;
const study=scan(data,original.start);
const results=select(study,original.duration);

test('36 complete recordings of the original retry start at zero and share the same source',()=>{
  assert.equal(createHash('sha256').update(png).digest('hex'),data.sha256);
  assert.equal(data.series.length,36);
  assert.equal(data.series.reduce((s,r)=>s+r.times.length-1,0),10565);
  assert.deepEqual(frames[29].slice(0,3),[30,1920,8]);
  for(const [i,{times,browser,tab,pass}] of data.series.entries()){
    assert.deepEqual([browser,tab,pass],[Math.floor(i/12),Math.floor(i%12/4)+1,i%4+1]);
    assert.equal(times[0],0);
    assert(times.at(-1)>=data.end&&times.at(-2)<data.end);
    assert(times.every((t,n)=>Number.isSafeInteger(t)&&(!n||t>=times[n-1])));
    const frameNumbers=times.slice(0,-1).map(t=>frames.findLast(row=>row[1]*1000<=t)[0]);
    assert.equal(results.rows[i].count,frameNumbers.filter(n=>n===30).length);
  }
  assert.deepEqual(data.browsers.map((_,b)=>results.rows.filter(r=>r.browser===b&&r.selected).length),[9,8,9]);
  assert.deepEqual([results.hits,results.added,results.removed],[26,0,0]);
  assert.equal(study.thresholds.at(-1),66);
});

test('a callback exactly at the success boundary first enters at nine milliseconds',()=>{
  const trial=select(study,9);
  assert.equal(trial.hits,27);
  assert.deepEqual(trial.rows.filter(r=>r.change).map(r=>r.id),[0]);
  assert.equal(trial.rows[0].wait,8000);
  assert.equal(trial.rows[1].wait,4000);
  const lines=table(data,study,trial).trim().split('\r\n');
  assert.equal(lines.length,37);
  assert.equal(lines[1],'WebKit,26.6,1,1,1920,9,1912000,1928000,8000,9,1,1,0,1');
  assert.equal(select(study,65).hits,35);
  assert.equal(select(study,66).hits,36);
});

test('all 96,400 intervals match independent millisecond histograms of 10,565 callbacks',()=>{
  const tallies=data.series.map(({times})=>{
    const bins=new Uint16Array(3001);
    for(const t of times.slice(0,-1))bins[Math.floor(t/1000)+1]++;
    for(let i=1;i<bins.length;i++)bins[i]+=bins[i-1];
    return bins;
  });
  const base=tallies.map(b=>b[1928]>b[1920]);
  for(let t=1800;t<=2040;t++){
    const study=scan(data,t);
    assert(study.thresholds.at(-1)<=400);
    for(let d=1;d<=400;d++){
      const trial=select(study,d);
      let sum=0,more=0,less=0;
      for(const [i,r] of trial.rows.entries()){
        const n=tallies[i][t+d]-tallies[i][t];
        assert.equal(r.count,n);
        assert.equal(r.min<=d,n>0);
        if(n)sum++;
        if(n&&!base[i])more++;
        if(!n&&base[i])less++;
      }
      assert.equal(trial.hits,sum);
      assert.equal(trial.added,more);
      assert.equal(trial.removed,less);
      assert.equal(study.points.findLast(p=>p.ms<=d).n,sum);
    }
  }
});

test('the three report images are the exact centre crops of the encoded frames',async()=>{
  const sharp=createRequire(new URL('../../tools/playback/package.json',import.meta.url))('sharp');
  const full=Buffer.alloc(600*451*4);
  let index=0,box;
  for(const {name,body} of chunks(png)){
    if(name==='fcTL'){
      const [w,h,x,y]=[4,8,12,16].map(i=>body.readUInt32BE(i));
      box={w,h,x,y};
    }
    if(name!=='fdAT')continue;
    combine(full,600,box,body.subarray(4));
    if(++index<29)continue;
    const pixels=await sharp(await readFile(new URL('crop-'+index+'.png',folder))).ensureAlpha().raw().toBuffer();
    for(let y=0;y<200;y++) {
      const from=((y+112)*600+144)*4,offset=y*312*4;
      assert(pixels.subarray(offset,offset+312*4).equals(full.subarray(from,from+312*4)));
    }
    if(index===31)break;
  }
  assert.equal(index,31);
});

const measurements=await Promise.all(['webkit','firefox','chromium'].map(async engine=>
  JSON.parse(await readFile(new URL('round-two/'+engine+'.json',folder),'utf8'))));
const comparison=MotionHold.compare(data,measurements);

test('144 new trials match the frame boundaries, rotated file order and original browser logs',async()=>{
  const trials=new Set();
  const subset=measurements[0].clips;
  assert.equal(new Set(subset.map(c=>c.sha256)).size,4);
  for(const {duration,ends,sha256} of subset){
    const file=await readFile(new URL('round-two/hold-'+duration+'.png',folder));
    assert.equal(createHash('sha256').update(file).digest('hex'),sha256);
    const timing=filmEvidence(file).csv;
    assert.deepEqual(timing.map(([,start,span])=>(start+span)*1000),ends);
    assert.equal(ends.length,73);
    assert.equal(ends.at(-1),4880000);
    assert(ends.every((t,i)=>t>(ends[i-1]??0)));
    assert.deepEqual(ends.slice(28,30),[1920000,1920000+duration*1000]);
  }
  for(const [i,{engine,viewport,series,clips}] of measurements.entries()){
    assert.deepEqual(clips,subset);
    assert.deepEqual(viewport,{width:1366,height:900});
    assert.equal(series.length,48);
    const shift=['chromium','firefox','webkit'].indexOf(engine);
    for(const [k,{batch,duration,pass,hits,times}] of series.entries()){
      const position=[0,1,3,2][Math.floor(k%16/4)];
      const clip=clips[(position+shift+batch-1)%4];
      assert.deepEqual([duration,batch,pass],[clip.duration,Math.floor(k/16)+1,k%4+1]);
      assert.equal(times[0],0);
      assert(times.every((t,n)=>Number.isSafeInteger(t)&&(!n||t>=times[n-1])));
      assert(times.at(-2)<3000000&&times.at(-1)>=3000000);
      const frames=times.slice(0,-1).map(t=>clip.ends.findIndex(end=>end>t)+1);
      const key=[engine,batch,duration,pass].join('-');
      trials.add(key);
      const g=comparison.find(g=>g.duration===duration);
      const r=g.rows.find(r=>r.key===key);
      assert.equal(r.count,hits);
      assert.equal(r.count,frames.filter(n=>n===30).length);
      assert.equal(r.calls,frames.length);
      assert.equal(r.gap,r.first-r.previous);
      assert.equal(r.wait,r.first-1920000);
      assert.equal(r.first,times.find(t=>t>=1920000));
      assert.equal(r.previous,times.findLast(t=>t<1920000));
      assert.equal(g.misses.includes(r),hits===0);
    }
    for(const g of comparison)assert.equal(g.counts[i],series.filter(r=>r.duration===g.duration&&r.hits).length);
  }
  assert.equal(trials.size,144);
  assert.equal(comparison.flatMap(g=>g.rows).reduce((n,r)=>n+r.calls,0),41616);
  assert.deepEqual(comparison.map(g=>g.measured),[23,20,31,33]);
  assert.deepEqual(comparison.map(g=>g.duration),[8,9,14,66]);
  assert.deepEqual(comparison.map(g=>g.estimate),[26,27,32,36]);
  for(const g of comparison){
    assert.equal(g.rows.length,36);
    assert.equal(g.measured,g.counts.reduce((a,b)=>a+b));
    assert(g.misses.every((r,i)=>i===0||r.gap<=g.misses[i-1].gap));
  }
});

test('the longest missed 66 ms window stays in the comparison and the CSV',()=>{
  const g=comparison.at(-1);
  assert.deepEqual(g.misses.filter(r=>r.engine==='chromium').map(r=>r.gap),[407400,352900,282400]);
  const csv=MotionHold.measuredTable(comparison).trim().split('\r\n');
  assert.equal(csv.length,145);
  const rows=csv.slice(1).map(line=>line.split(','));
  assert.equal(new Set(rows.map(r=>r[0])).size,144);
  assert.deepEqual(rows.find(r=>r[0]==='chromium-3-66-3').slice(3,13).map(Number),
    [3,3,1920,66,1802400,2209800,407400,289800,0,0]);
});
