import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/timeline/model.js';

const settings=['45','60','90','120x60','120'];
const batches=await Promise.all(settings.map(async name=>
  JSON.parse(await readFile(new URL('../samples/timeline/'+name+'.json',import.meta.url),'utf8'))));
const runs=batches.flat();
const study=Presentation.study(runs);

test('45 Android exports reproduce their original bytes and reopen in the editor',()=>{
  assert.equal(runs.length,45);
  for(const run of runs){
    const encoded=Presentation.comparison(run);
    const bytes=JSON.stringify(encoded);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),run.windowSha256);
    const {traces,selection,point}=MotionData.comparisonFrom(encoded,650);
    assert.equal(traces.length,4);
    assert.equal(point.index,run.referenceFrame-1);
    assert.equal(traces[run.referenceRecord-1],point.source);
    assert.deepEqual(MotionData.comparisonOf(traces,traces[selection],point),encoded);
  }
});

test('five display settings keep the two 60 Hz render rates separate',()=>{
  assert.deepEqual(study.rates.map(r=>r.key),['45/90','60/60','60/120','90/90','120/120']);
  assert.deepEqual(study.starts,[1920,1926,1931]);
  assert.equal(study.sheets.length,180);
  assert.equal(study.frames,60537);
  assert.equal(study.presented,60426);
  assert.equal(study.gaps,111);
  assert.equal(study.dropped,0);
  const hits=[];
  for(const rate of study.rates){
    const totals=[];
    for(const t of study.starts){
      const group=rate.groups.get(t),s=Presentation.summary(group);
      assert.equal(s.total,12);
      assert.equal(s.hits+s.absent+s.dropped+s.uncertain,12);
      assert.equal(s.uncertain+s.dropped,0);
      const truth=group.filter(({run,rows})=>rows.some(row=>
        row[0]>=t && row[0]<t+8 && run.labels[row[6]]==='presented')).length;
      assert.equal(s.hits,truth);
      totals.push(s.hits);
    }
    hits.push(totals);
  }
  assert.deepEqual(hits,[[0,11,12],[0,8,10],[0,9,9],[12,10,10],[12,12,12]]);
});

test('the same retry interval is plotted against elapsed milliseconds, not relative frame number',()=>{
  const pair=[0,3].map(k=>study.rates[k].groups.get(1920)[2]);
  const {tracks,x}=Presentation.aroundRetry(pair);
  assert.deepEqual(tracks.map(t=>t.rows.map(r=>r[0])),[[1911,1933],[1911,1922,1933]]);
  assert.equal(pair[0].rows[pair[0].focus][0],1933);
  assert.equal(pair[1].rows[pair[1].focus][0],1922);
  assert.equal(2*x(1922),x(1911)+x(1933));
  for(const rate of study.rates){
    for(const group of rate.groups.values()){
      for(const item of group){
        const {tracks:[track],x}=Presentation.aroundRetry([item]);
        const {rows,run}=item;
        assert.deepEqual(track.rows,rows.slice(track.from,track.to+1));
        assert.ok(track.rows.every(r=>x(r[0])>=0&&x(r[0])<=100));
        assert.equal(track.rows.filter(r=>r[0]>=run.retryMs&&r[0]<run.successMs).length,item.retry.length);
        assert.equal(Presentation.phase(run,run.retryMs-1),1);
        assert.equal(Presentation.phase(run,run.retryMs),2);
        assert.equal(Presentation.phase(run,run.successMs),3);
      }
    }
  }
});

test('time from the start of the app frame to the end of the matching compositor frame',()=>{
  let n=0;
  for(const {run,rows,presented,median,p95,slowest,late} of study.sheets){
    const complete=rows.filter(r=>run.labels[r[6]]==='presented');
    const ns=complete.map(r=>r[12]-r[9]).sort((a,b)=>a-b);
    assert.equal(ns.length,presented);
    assert.equal(ns[Math.ceil(ns.length/2)-1],median);
    assert.equal(ns[Math.ceil(ns.length*.95)-1],p95);
    assert.equal(rows[slowest][12]-rows[slowest][9],ns.at(-1));
    assert.equal(late,complete.filter(r=>r[13]===1&&run.labels[r[14]]==='Late Present').length);
    n+=ns.length;
  }
  assert.equal(n,study.presented);
});

test('a dropped layer and a gap are distinct from an interval skipped by the player',()=>{
  const custom=structuredClone(batches[2][0]);
  const status=['dropped','callback','window','presented'];
  for(const [i,window] of custom.windows.entries()){
    const row=window.rows.find(r=>r[0]===1922);
    if(i===3)continue;
    if(i>0)row.fill(null,7);
    row[6]=custom.labels.push(status[i])-1;
  }
  const {sheets}=Presentation.study(custom);
  assert.deepEqual(Presentation.summary(sheets),{hits:1,absent:0,dropped:1,uncertain:2,total:4});
  for(const {rows,focus} of sheets)assert.equal(rows[focus][0],1922);
});

test('zero recorded system frames preserves window timings and has no latency estimate',()=>{
  const custom=structuredClone(runs[0]);
  const id=custom.labels.push('surface')-1;
  for(const row of custom.windows[0].rows){
    row[6]=id;
    row.fill(null,7);
  }
  const item=Presentation.study(custom).sheets[0];
  assert.equal(item.gaps,item.rows.length);
  assert.equal(item.presented,0);
  assert.equal(item.slowest,-1);
  assert.equal(item.median,null);
  assert.equal(item.p95,null);
});

test('one-based record and frame numbers include the last frame',()=>{
  const run=structuredClone(runs[0]);
  run.referenceRecord=4;
  run.selectedRecord=4;
  run.referenceFrame=run.windows[3].rows.length;
  assert.equal(Presentation.study(run).sheets.length,4);
  for(const [field,value] of [['referenceRecord',0],['referenceFrame',0],['selectedRecord',5],
    ['referenceFrame',run.referenceFrame+1],['successMs',run.successMs+1],['columns',[]],['labels',[]]]){
    assert.throws(()=>Presentation.study({...run,[field]:value}));
  }
  for(const mutate of [
    r=>r.windows[0].style=6,r=>r.windows[0].rows[0][1]=12,
    r=>r.windows[0].rows[1][6]=999,r=>r.windows[0].rows[0].pop(),
    r=>r.windows[0].rows[1][0]=-1,r=>r.windows[1].rows[0][2]=1.5]){
    const edit=structuredClone(run);
    mutate(edit);
    assert.throws(()=>Presentation.study(edit));
  }
});

test('quoted CSV labels remain one field with punctuation, including formula prefixes',()=>{
  const custom=structuredClone(runs[0]);
  const id=custom.labels.push(' =a,b "quoted"')-1;
  custom.windows[0].rows[0][15]=id;
  const text=Presentation.csv([Presentation.study(custom).sheets[0]]);
  assert.match(text.split('\r\n')[1],/"' =a,b ""quoted"""/);
  assert.equal(text.split('\r\n').length,custom.windows[0].rows.length+2);
});

test('compression round-trips all 60,537 rows across missing records and repeated timestamps',()=>{
  const compact=Presentation.deltas(structuredClone(runs),false);
  assert.deepEqual(Presentation.deltas(compact,true),runs);
  assert.deepEqual(Presentation.portable(runs),runs);
  const single=structuredClone(runs[0]);
  single.location='local-only';
  single.windows[2].device='local-only';
  assert.deepEqual(Presentation.portable(single),[runs[0]]);
});

test('the change locator agrees with an exhaustive scan including ties and edge pixels',async()=>{
  await import('../web/timeline/detail.js');
  function exhaustive(data,width,height,w,h){
    let best;
    for(let y=0;y<=height-h;y++)for(let x=0;x<=width-w;x++){
      let count=0;
      for(let j=0;j<h;j++)for(let i=0;i<w;i++)count+=data[(y+j)*width+x+i];
      const radius=(2*x+w-width)**2+(2*y+h-height)**2;
      if(!best||count>best.count||count===best.count&&radius<best.radius)best={x,y,count,radius};
    }
    return best;
  }
  for(let bits=0;bits<512;bits++){
    const image=Array.from({length:9},(_,i)=>bits>>i&1);
    for(let w=1;w<=3;w++)for(let h=1;h<=3;h++)
      assert.deepEqual(MotionDetail.locate(image,3,3,w,h),exhaustive(image,3,3,w,h));
  }
  for(let k=0;k<15;k++){
    const image=Array.from({length:75*54},(_,i)=>Number((i*(k+1)+i%7)%17<k));
    assert.deepEqual(MotionDetail.locate(image,75,54),exhaustive(image,75,54,62,43));
  }
});
