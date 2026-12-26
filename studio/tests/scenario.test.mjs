import test from 'node:test';
import assert from 'node:assert/strict';
import '../web/scenario.js';
const {keys,first,repeat,bounds,move,dragAt,step,caption,record,actions,capture}=MotionStory;
const ready=650;

test('the device demo and the retry preset share the same cues',()=>{
  const s=repeat();
  assert.deepEqual(keys.map(k=>s[k]),[1800,3520,5320]);
  assert.deepEqual([0,1799,1800,2449,2450,3519,3520,5319,5320,7100].map(t=>caption(s,t,ready)),
    ['扫描中','扫描中','识别失败','识别失败','上滑重试','上滑重试','重新扫描','重新扫描','识别成功','识别成功']);
});

test('success at zero bypasses failure and retry',()=>{
  const instant=move(first(),'success',-1,ready);
  assert.equal(instant.success,0);
  assert.equal(caption(instant,0,ready),'识别成功');
  assert.equal(instant.failure,-1);
  assert.equal(instant.retry,-1);
});

test('stepping follows exact frame indices without drift',()=>{
  let t=0;
  for(let i=1;i<=213;i++) {
    t=step(t,1,7100);
    assert.equal(t,Math.round(i*1000/30));
  }
  assert.equal(step(t,1,7100),7100);
  for(let i=213;i>0;i--) t=step(t,-1,7100);
  assert.equal(t,0);
  assert.equal(step(t,-1,7100),0);
});

test('a later result extends the tail, moving back restores the initial length',()=>{
  const original=repeat(), next=move(original,'success',6750,ready);
  assert.equal(next.end,8530);
  assert.deepEqual(move(next,'success',5320,ready),original);
  for(let ms=original.retry;ms<=original.horizon;ms++) {
    const changed=move(original,'success',ms,ready);
    const cursor=changed.success/changed.end;
    assert.equal(Math.round(dragAt(changed,'success',cursor)),ms);
  }
});

test('individual cue moves preserve order over a long editing session',()=>{
  let n=19,s=repeat();
  for(let i=0;i<12000;i++) {
    n=(n*16807)%2147483647;
    const key=keys[n%3],next=move(s,key,(n%14000)-3000,ready);
    assert.ok(next.failure>=0);
    assert.ok(next.retry-next.failure>=ready);
    assert.ok(next.success>=next.retry);
    assert.ok(next.end-next.success>=1780);
    for (const k of keys) {
      if(k!==key) assert.equal(next[k],s[k]);
      const [min,max]=bounds(next,k,ready);
      assert.ok(next[k]>=min && next[k]<=max);
    }
    s=next;
  }
});

test('recording waits for the actual retry threshold and accepts an immediate result',()=>{
  const start=record();
  assert.deepEqual(actions(start,0,ready),['failure','success']);
  const hold=capture(start,'failure',200,ready);
  assert.equal(capture(hold,'retry',849,ready),hold);
  assert.deepEqual(actions(hold,849,ready),[]);
  const scan=capture(hold,'retry',850,ready);
  assert.deepEqual(actions(scan,850,ready),['success']);
  const end=capture(scan,'success',850,ready);
  assert.deepEqual(keys.map(k=>end[k]),[200,850,850]);
  assert.deepEqual(actions(end,850,ready),[]);
  assert.equal(caption(end,850,ready),'识别成功');
});

test('idle time is bounded independently in each segment',()=>{
  let s=record();
  for (const key of keys) s=capture(s,key,1e6,ready);
  assert.deepEqual(keys.map(k=>s[k]),[12000,24000,36000]);
  assert.equal(s.end,37780);
});
