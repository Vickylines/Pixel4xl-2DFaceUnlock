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
