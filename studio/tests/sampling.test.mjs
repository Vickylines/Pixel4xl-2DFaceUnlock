import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../web/scenario.js';
import '../web/sampling.js';

const {plan,uniform}=MotionSamples;
const ready=650;
const short={failure:1150,retry:1920,success:1928,end:4880};
const starts=p=>p.cues.map(c=>c.sample);

test('a short retry has its own frame, including on a 15 fps export',()=>{
  const regular=plan(short,15,ready,false),aligned=plan(short,15,ready,true);
  assert.equal(regular.times.length,74);
  assert.deepEqual(starts(regular),[1200,1800,undefined,1933]);
  assert.deepEqual(starts(aligned),[1150,1800,1920,1928]);
  assert.deepEqual(aligned.times.slice(29,31),[1920,1928]);
  assert.equal(regular.cues[2].index,-1);
  assert.equal(aligned.cues[2].index,29);
  assert.equal(aligned.cues[3].index,30);
});

test('events at the same instant have one frame with the final state',()=>{
  for(const align of [false,true]) {
    const scene={failure:0,retry:650,success:650,end:3000};
    const {times,cues}=plan(scene,15,ready,align);
    const first=align?650:667;
    assert.deepEqual(cues.map(c=>[c.sample,c.shared]),[[0,false],[first,true],[first,true],[first,false]]);
    assert.equal(times.filter(t=>t===first).length,1);
    assert.equal(MotionStory.caption(scene,first,ready),'识别成功');
    assert.equal(MotionStory.caption(scene,0,ready),'识别失败');
  }
});

test('every edit keeps exactly one end marker, the target frame count and positive holds',()=>{
  const clips=[
    MotionStory.first(),MotionStory.repeat(),short,
    {failure:-1,retry:-1,success:0,end:3000},
    {failure:-1,retry:-1,success:1,end:3001},
    {failure:0,retry:651,success:652,end:3000},
    {failure:1,retry:651,success:651,end:3000},
    {failure:12000,retry:24000,success:36000,end:MotionStory.maxHorizon}
  ];
  for(const scene of clips) for(const fps of [15,30]) for(const align of [false,true]) {
    const {end}=scene;
    const {times,cues}=plan(scene,fps,ready,align);
    assert.equal(times[0],0);
    assert.equal(times.at(-1),end);
    assert.equal(times.length,Math.round(end*fps/1000)+1);
    for(let i=1;i<times.length;i++) assert.ok(Number.isInteger(times[i]) && times[i]>times[i-1]);
    if(align) {
      for(const cue of cues) assert.equal(times[cue.index],cue.at);
    } else assert.deepEqual(times,uniform(end,fps));
  }
});

// Explore every possible division of a given frame budget among the
// intervals. The reference calculation uses no greedy allocation.
function minimum(boundaries,count) {
  let costs=[0],previous=0;
  for(const end of boundaries) {
    const length=end-previous;
    const next=Array(count+1).fill(Infinity);
    for(let frames=1;frames<=Math.min(length,count);frames++) {
      let total=0;
      for(let i=1;i<=frames;i++) {
        const ms=Math.floor(i*length/frames)-Math.floor((i-1)*length/frames);
        total+=ms*ms;
      }
      for(let used=0;used<costs.length && frames+used<=count;used++)
        next[frames+used]=Math.min(next[frames+used],costs[used]+total);
    }
    previous=end;
    costs=next;
  }
  return costs[count];
}

test('within the event boundaries, squared hold times match a dynamic programming optimum',()=>{
  for(const scene of [short,MotionStory.repeat(),{...short,retry:1801,success:1802}]) {
    for(const fps of [15,30]) {
      const {times}=plan(scene,fps,ready,true);
      const total=times.slice(1).reduce((sum,t,i)=>sum+(t-times[i])**2,0);
      const boundaries=[scene.failure,scene.failure+ready,scene.retry,scene.success,scene.end];
      assert.equal(total,minimum(boundaries,times.length-1));
    }
  }
});
