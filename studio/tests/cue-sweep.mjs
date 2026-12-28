// Scan all millisecond phases of three 15 Hz periods (six periods at
// 30 Hz) and each short retry duration separately. No device clock involved.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import '../web/scenario.js';
import '../web/sampling.js';

const {plan}=MotionSamples;
const data={failureMs:1150,readyMs:1800,firstRetryMs:1867,lastRetryMs:2066,
  minLengthMs:1,maxLengthMs:70,endMs:4880,results:[]};
for(const fps of [15,30]) {
  const result={fps,total:0,skipped:0,late:0,onTime:0,longestSkippedMs:0,aligned:0};
  for(let retry=data.firstRetryMs;retry<=data.lastRetryMs;retry++) {
    for(let length=data.minLengthMs;length<=data.maxLengthMs;length++) {
      const scene={failure:data.failureMs,retry,success:retry+length,end:data.endMs};
      const regular=plan(scene,fps,650,false);
      const aligned=plan(scene,fps,650,true);
      const expected=Array.from({length:Math.round(scene.end*fps/1000)},(_,i)=>Math.round(1000*i/fps));
      assert.equal(aligned.times.length,expected.length+1);
      assert.equal(aligned.times.at(-1),scene.end);
      assert.ok(aligned.times.every((t,i)=>i===0?t===0:t>aligned.times[i-1]));
      const sample=expected.find(t=>t>=retry && t<scene.success);
      assert.equal(regular.cues[2].sample,sample);
      result.total++;
      if(sample===undefined) {
        result.skipped++;
        result.longestSkippedMs=Math.max(result.longestSkippedMs,length);
      } else if(sample>retry) result.late++;
      else result.onTime++;
      const start=aligned.times.indexOf(retry);
      assert.ok(start>=0);
      assert.equal(MotionStory.caption(scene,aligned.times[start],650),'重新扫描');
      for(const t of [data.failureMs,data.readyMs,retry,scene.success]) assert.ok(aligned.times.includes(t));
      result.aligned++;
    }
  }
  assert.equal(result.total,14000);
  assert.equal(result.aligned,result.total);
  assert.equal(result.skipped+result.late+result.onTime,result.total);
  data.results.push(result);
}
console.table(data.results);
await mkdir('reports',{recursive:true});
await writeFile('reports/short-retries.json',JSON.stringify(data,null,2)+'\n');
