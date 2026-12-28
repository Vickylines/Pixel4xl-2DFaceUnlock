// Times are on the editor's integer millisecond clock. The end marker
// closes the final hold. Only entries before that marker are drawn.
globalThis.MotionSamples=(()=>{
  function uniform(end,fps) {
    const count=Math.round(end*fps/1000);
    const times=Array.from({length:count},(_,i)=>Math.round(i*1000/fps));
    times.push(end);
    return times;
  }

  // For a fixed span the most even holds have just two lengths, q and q+1.
  // Summing their squares measures jitter: total time and count are fixed.
  function cost(length,count) {
    const q=Math.floor(length/count),r=length%count;
    return count*q*q+r*(2*q+1);
  }

  function split(boundaries,count) {
    const spans=[];
    let start=0;
    for(const end of boundaries) {
      if(end===start) continue;
      spans.push({start,length:end-start,frames:1});
      start=end;
    }
    // Each event gets its own frame. Additional frames have diminishing
    // savings in each span, so take the largest remaining saving each time.
    for(let slots=spans.length;slots<count;slots++) {
      let best,saving=0;
      for(const span of spans) {
        const {length,frames}=span;
        const gain=cost(length,frames)-cost(length,frames+1);
        if(gain>saving) {
          best=span;
          saving=gain;
        }
      }
      best.frames++;
    }
    const times=[0];
    for(const {start,length,frames} of spans) {
      for(let i=1;i<=frames;i++) times.push(start+Math.round(length*i/frames));
    }
    return times;
  }

  function events(scene,ready) {
    const {failure,retry,success,end}=scene;
    const cues=[];
    if(failure>=0) {
      cues.push({key:'failure',label:'失败',at:failure},
        {key:'ready',label:'可上滑',at:failure+ready},
        {key:'retry',label:'重试',at:retry});
    }
    cues.push({key:'success',label:'成功',at:success});
    for(const [i,cue] of cues.entries()) {
      cue.shared=cues[i+1]?.at===cue.at;
      cue.until=cues.find(next=>next.at>cue.at)?.at??end;
    }
    return cues;
  }

  function plan(scene,fps,ready,align) {
    const cues=events(scene,ready);
    const boundaries=[...new Set([...cues.map(cue=>cue.at),scene.end])];
    const times=align?split(boundaries,Math.round(scene.end*fps/1000)):uniform(scene.end,fps);
    for(const cue of cues) {
      // Simultaneous events share the final state. The end marker closes
      // the last frame but never supplies a sample of its own.
      cue.index=times.findIndex(t=>t>=cue.at && t<cue.until);
      cue.sample=times[cue.index];
    }
    return {times,cues};
  }
  return {plan,uniform,events};
})();
