// One display period contains 2,000 ticks. APNG frame holds in this
// studio are integer milliseconds at 1/4, 1/2, 1 or 2 times speed.
// An integral Hz setting therefore puts every endpoint on a tick.
// A refresh at the right edge of a hold belongs to the next frame.
globalThis.MotionRefresh=(()=>{
  const period=2000;
  const frequencies=[60,90,120,144];
  const wrap=n=>((n%period)+period)%period;
  const ticksBefore=(at,delay,step=period)=>Math.ceil((at-delay)/step);
  function count({from,to},phase,step=period) {
    return ticksBefore(to,phase,step)-ticksBefore(from,phase,step);
  }
  function bounds({from,to}) {
    const size=to-from;
    return {min:Math.floor(size/period),max:Math.ceil(size/period),covered:Math.min(size,period)};
  }
  // Split a circular interval into at most two non-wrapping pieces.
  // They give both the drawn visibility track and exact jump targets.
  function exposure(row) {
    const {covered}=bounds(row);
    if(!covered) return [{from:0,to:period,hit:false}];
    if(covered===period) return [{from:0,to:period,hit:true}];
    const a=wrap(row.from),b=wrap(row.to);
    return [
      {from:0,to:Math.min(a,b),hit:a>b},
      {from:Math.min(a,b),to:Math.max(a,b),hit:a<b},
      {from:Math.max(a,b),to:period,hit:a>b},
    ].filter(s=>s.to>s.from);
  }

  // A frame contributes once for every phase that can see it, however
  // many refreshes its hold covers. A difference array counts them all
  // in O(frames + period) time, without playing the clip 2,000 times.
  function distinct(rows) {
    const steps=new Int32Array(period+1);
    for(const row of rows) {
      for(const {hit,from,to} of exposure(row)) if(hit) {
        steps[from]++;
        steps[to]--;
      }
    }
    const values=steps.subarray(0,period);
    for(let i=1;i<period;i++) values[i]+=values[i-1];
    return {values,min:Math.min(...values),max:Math.max(...values)};
  }

  // The whole target is present for at least one display period at
  // every phase, including the exact one-period boundary.
  function fastest(durationMs,hz) {
    return [2,1,.5,.25].find(rate=>durationMs*hz>=1000*rate);
  }
  function gcd(a,b) {
    while(b) [a,b]=[b,a%b];
    return a;
  }
  function schedule(film,hz,speed=film.speed) {
    const scale=2*hz/speed;
    const frames=film.frames.map(({at,ms},index)=>({
      from:at*scale,to:(at+ms)*scale,first:index,last:index,
    }));
    const length=frames.at(-1).to;
    // Attribute the whole encoded hold to the cue active when its frame
    // was sampled. A skipped cue has no image, even on a faster screen.
    const events=film.events.map(({at,label,keys,match})=>{
      const first=match.index,last=first<0?-1:first+match.count-1;
      const from=first<0?Math.min(at*scale,length):frames[first].from;
      return {label,at,keys,first,last,from,to:last<0?from:frames[last].to};
    });
    const step=gcd(period,length);
    return {hz,speed,scale,frames,events,length,step,loops:period/step,visible:distinct(frames)};
  }

  // Continuous playback: after each loop the display phase relative to
  // the file moves back by its length mod period. The orbit visits every
  // residue in one congruence class exactly once.
  const phaseAt=(plan,initial,loop)=>wrap(initial-loop*plan.length);
  function cycleHits({step,loops},row,initial) {
    return Math.min(loops,count(row,initial%step,step));
  }
  function locate(rows,tick) {
    let lo=0,hi=rows.length;
    while(lo<hi) {
      const mid=(lo+hi)>>1;
      if(rows[mid].to<=tick) lo=mid+1;
      else hi=mid;
    }
    return lo;
  }
  function nearby({frames,length,hz},row,phase) {
    const n=ticksBefore(length,phase);
    const anchor=ticksBefore(row.from,phase);
    const first=Math.max(0,Math.min(n-5,anchor-2));
    const items=[];
    for(let slot=first;slot<Math.min(n,first+5);slot++) {
      const tick=slot*period+phase;
      const index=locate(frames,tick);
      items.push({slot,tick,index,ms:tick/(2*hz),hit:tick>=row.from&&tick<row.to});
    }
    return items;
  }

  function csv(plan,initial,loop) {
    const {speed,hz,frames,scale,loops}=plan;
    const phase=phaseAt(plan,initial,loop);
    const out=['frame,startMs,holdMs,hz,playbackRate,firstPhase2000,loop,loopPhase2000,refreshCount,minRefresh,maxRefresh,coveredPhases2000,visibleLoops,cycleLoops'];
    for(const [i,frame] of frames.entries()) {
      const {from,to}=frame;
      const {min,max,covered}=bounds(frame);
      out.push([i+1,from/scale,(to-from)/scale,hz,speed,initial,loop+1,phase,count(frame,phase),min,max,
        covered,cycleHits(plan,frame,initial),loops].join(','));
    }
    return out.join('\r\n')+'\r\n';
  }
  return {period,frequencies,fastest,bounds,count,exposure,distinct,schedule,phaseAt,cycleHits,nearby,csv};
})();
