import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/pulse-model.js';

async function check(number,input) {
  const output=resolve('samples/pulse',String(number));
  const shifts=Array.from({length:17},(_,i)=>i);
  const captures=[], totals=[0,0,0,0,0,0,0,0];
  for(const ms of shifts) {
    const key=String(ms).padStart(2,'0');
    const file=input?resolve(input,key,'scene-measurements','comparison.json'):resolve(output,key+'.json');
    const group=JSON.parse(await readFile(file,'utf8'));
    const {traces}=MotionData.comparisonFrom(group,650);
    assert.deepEqual(traces.map(t=>t.style),[0,1,2,3]);
    const scene={failure:1150,retry:1920+ms,success:1928+ms,horizon:4880,end:4880};
    const result=[];
    for(const trace of traces) {
      assert.deepEqual(trace.scene,scene);
      const actual=trace.positions.filter(t=>t>=scene.retry && t<scene.success);
      result.push(actual[0]??null);
    }
    for(const fps of [15,30]) {
      const summary=MotionCoverage.compare(traces,650,fps);
      const retry=summary.windows.find(w=>w.key==='retry');
      assert.equal(retry.until-retry.at,8);
      const times=retry.matches.map((m,i)=>summary.rows[i].positions[m.index]??null);
      assert.deepEqual(times.slice(0,4),result.slice(0,4));
      const grid=Array.from({length:Math.round(fps*4.88)},(_,i)=>Math.round(i*1000/fps));
      const uniform=grid.find(t=>t>=scene.retry && t<scene.success);
      assert.deepEqual(times.slice(4),[uniform??null,scene.retry]);
      result.push(...times.slice(4));
    }
    result.forEach((time,i)=>{if(time!==null) totals[i]++;});
    captures.push({key,group,traces,result});

  }
  const columns=PulseStudy.series(captures.map(c=>c.group),650);
  const csv=PulseStudy.csv([columns]).trim().split('\r\n').map(s=>s.split(','));
  assert.equal(csv.length,1+17*8);
  for(const [shift,column] of columns.entries()) {
    const {scene,traces,rows}=column;
    const expected=captures[shift];
    const id=[0,1,5,6];
    assert.equal(rows.length,8);
    for(const [i,row] of rows.entries()) {
      const first=expected.result[i];
      const {before,during,after}=PulseStudy.detail(column,i);
      const {positions}=row;
      const earlier=positions.filter(t=>t<scene.retry);
      const between=positions.filter(t=>t>=scene.retry && t<scene.success);
      const following=positions.filter(t=>t>=scene.success);
      assert.equal(earlier.length+between.length+following.length,positions.length);
      assert.deepEqual(before,{frame:earlier.length,at:earlier.at(-1)});
      assert.deepEqual(during,{frame:first===null?null:earlier.length+1,at:first??scene.retry});
      assert.deepEqual(after,{frame:earlier.length+between.length+1,at:following[0]});
      const fps=i<6?15:30;
      const kind=i<4?'android':i%2?'aligned':'uniform';
      assert.deepEqual(csv[1+shift*8+i],[i<4?1:'',shift,scene.retry,scene.success,kind,id[i]??'',i<4?35:'',i<4?'':fps,
        first===null?'skipped':'sampled',between.length,before.frame,before.at,during.frame??'',first??'',
        first===null?'':first-scene.retry,after.frame,after.at,positions.length,
        row.trace?.drawings??'',row.trace?.droppedReports??''].map(String));
      const style=i<4?i:2;
      const {report,time}=PulseStudy.report(column,i,style,fps);
      assert.deepEqual(report.events,{key:'retry',row:i<6?i:i-2,fps});
      assert.equal(time,traces[style].positions[report.cursor]);
      assert.equal(report.selection,style);
      assert.equal(time,expected.result[style]??traces[style].positions.filter(t=>t<scene.retry).at(-1));
    }
  }
  const all=captures.flatMap(x=>x.traces);
  const sum=read=>all.reduce((total,t)=>total+read(t),0);
  console.log('Checked',csv.length-1,'CSV rows and reports. Captured by style and export mode:',totals);
  console.log('API', [...new Set(all.map(t=>t.api))], 'traces',all.length,'frames',sum(t=>t.positions.length),
    'drawings',sum(t=>t.drawings),'dropped reports',sum(t=>t.droppedReports));
  return {output,captures,columns,csv:csv.slice(1)};
}

const inputs=process.argv.slice(2).filter(arg=>arg!=='--copy');
const copy=process.argv.includes('--copy');
assert.ok(!copy && !inputs.length || inputs.length===3,'Pass all three recording folders or use the checked-in samples');
const sets=[];
for(const number of [1,2,3]) sets.push(await check(number,inputs[number-1]));
const rounds=sets.map(s=>s.columns);
const download=PulseStudy.csv(rounds).replaceAll('\r\n','\n');
const csv=download.trim().split('\n').slice(1);
const expected=[],changes=[];
for(const [i,set] of sets.entries()) {
  for(const line of set.csv) {
    if(line[0]) expected.push([i+1,...line.slice(1)].join(','));
    else if(!i) expected.push(line.join(','));
  }
}
assert.equal(csv.length,272);
assert.deepEqual(csv,expected);
const timings=[0,0,0,0];
for(let row=0;row<4;row++) for(let index=0;index<17;index++) {
  const count=sets.filter(s=>s.captures[index].result[row]!==null).length;
  if(count===1 || count===2) changes.push({row,index});
  timings[count]++;
}
const summary=PulseStudy.repeatability(rounds);
assert.deepEqual(summary.changes,changes);
assert.deepEqual(summary.histogram,timings);
assert.equal(summary.total,3);
for(const [row,counts] of summary.counts.entries()) {
  assert.deepEqual(counts,sets[0].captures.map((_,i)=>sets.filter(s=>s.captures[i].result[row]!==null).length));
}
console.log('Unique rows',csv.length,'event recorded in 0 / 1 / 2 / 3 rounds',timings);
if(!inputs.length) {
  const saved=await readFile('docs/events.csv','utf8');
  assert.equal(saved.replaceAll('\r\n','\n'),download);
  // A separate attempt stopped at the fifth scene. Keep the four complete
  // sets available for inspection, outside the 3 × 17 × 4 comparison.
  const extra=await Promise.all([10,3,13,6].map(async ms=>{
    const file='samples/pulse/extra/'+String(ms).padStart(2,'0')+'.json';
    const group=JSON.parse(await readFile(file,'utf8'));
    const [column]=PulseStudy.series([group],650);
    assert.deepEqual(column.scene,{failure:1150,retry:1920+ms,success:1928+ms,horizon:4880,end:4880});
    return column.rows.filter(row=>row.trace).map(row=>row.match.count);
  }));
  assert.deepEqual(extra,[[0,1,0,0],[0,0,0,0],[0,0,0,1],[0,1,0,0]]);
  console.log('Additional 4 scenes, 16 traces and 3 samples, counted separately');
}
if(copy) await writeFile('docs/events.csv',download);
if(copy) for(const {output,captures} of sets) {
  await mkdir(output,{recursive:true});
  for(const {key,group} of captures) await writeFile(resolve(output,key+'.json'),JSON.stringify(group)+'\n');
}
