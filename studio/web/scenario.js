// All event times use the same millisecond clock as DemoTimeline.
// Editing a cue changes its timestamp. The other two stay where the user put them.
globalThis.MotionStory=(()=>{
  const keys=['failure','retry','success'];
  const names={failure:'失败',retry:'重试',success:'成功'};
  const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
  const scene=(failure,retry,success,end)=>({failure,retry,success,end,horizon:end});
  const first=()=>scene(-1,-1,320,4000);
  const repeat=()=>scene(1800,3520,5320,7100);
  const origin=s=>Math.max(0,s.retry);
  const elapsed=s=>s.success-origin(s);
  const postroll=1780; // includes the longest transition and a brief hold
  const segment=12000; // maximum captured duration per gesture

  function bounds(s,key,ready) {
    switch (key) {
      case 'failure': return [0,s.retry-ready];
      case 'retry': return [s.failure+ready,s.success];
      case 'success': return [origin(s),s.horizon];
    }
  }
  function move(s,key,ms,ready) {
    const next={...s,[key]:clamp(Math.round(ms),...bounds(s,key,ready))};
    next.end=Math.max(next.horizon,next.success+postroll);
    return next;
  }
  // Near the end, extending the clip also changes the scale under the
  // pointer. Invert the new position x=t/(t+postroll) for a stable drag.
  function dragAt(s,key,x) {
    if(key!=='success') return s.end*x;
    if(x>=1) return s.horizon;
    return Math.max(s.horizon*x,postroll*x/(1-x));
  }
  function step(time,by,end) {
    const frame=Math.round(time*30/1000)+by;
    return clamp(Math.round(frame*1000/30),0,end);
  }
  function caption(s,t,ready) {
    if (s.success>=0 && t>=s.success) return '识别成功';
    if (s.retry>=0 && t>=s.retry) return '重新扫描';
    if (s.failure>=0 && t>=s.failure) return t-s.failure>=ready?'上滑重试':'识别失败';
    return '扫描中';
  }

  // A recording is a draft until a success event is sent. At the end of a
  // segment, keep accepting input without recording any extra idle time.
  function record() { return scene(-1,-1,-1,segment); }
  function actions(s,t,ready) {
    if(s.success>=0) return [];
    if(s.failure<0) return ['failure','success'];
    if(s.retry>=0) return ['success'];
    return t-s.failure>=ready?['retry']:[];
  }
  function capture(s,key,t,ready) {
    t=clamp(Math.round(t),0,s.end);
    if (!actions(s,t,ready).includes(key)) return s;
    if (key==='success') return scene(s.failure,s.retry,t,Math.max(3000,t+postroll));
    return {...s,[key]:t,end:t+segment};
  }
  const colors={scan:'#96b7eb',failure:'#ffa79e',retry:'#b9b4ff',success:'#86e5c6'};
  function phases(s) {
    const active=['scan',...keys.filter(k=>s[k]>=0)];
    return active.map((key,i)=>({
      key,title:key==='scan'?'扫描':names[key],color:colors[key],
      start:i===0?0:s[key],end:i+1===active.length?s.end:s[active[i+1]]
    })).filter(phase=>phase.end>phase.start);
  }
  return {keys,names,clamp,first,repeat,origin,elapsed,bounds,move,dragAt,step,caption,record,actions,capture,
    phases,colors,postroll,maxHorizon:3*segment+postroll};
})();
