// Use the animation clock for every source. Frame metrics describe captured
// samples, independently of the wall-clock budget or a selected playback speed.
globalThis.MotionCoverage=(()=>{
  function intervals(scene,ready) {
    const rows=[];
    for(const cue of MotionSamples.events(scene,ready)) {
      const prior=rows.at(-1);
      if(prior?.at===cue.at) {
        prior.keys.push(cue.key);
        prior.label+=' / '+cue.label;
        prior.key=cue.key;
      } else {
        rows.push({at:cue.at,until:cue.until,key:cue.key,label:cue.label,keys:[cue.key]});
      }
    }
    return rows;
  }

  function lowerBound(positions,at) {
    let low=0,high=positions.length;
    while(low<high) {
      const mid=(low+high)>>1;
      if(positions[mid]<at) low=mid+1;
      else high=mid;
    }
    return low;
  }

  // An Android record can include a drawing at durationMs. Export plans
  // omit the closing marker before they enter this function.
  function inspect(positions,event) {
    const first=lowerBound(positions,event.at);
    const stop=event.key==='success'?positions.length:lowerBound(positions,event.until);
    const before=first-1, after=stop<positions.length?stop:-1;
    const count=stop-first;
    if(!count) return {before,after,count,index:-1,delay:null,
      status:before<0?'starts-late':after<0?'ends-early':'skipped'};
    return {before,after,count,index:first,delay:positions[first]-event.at,status:'sampled'};
  }

  function compare(records,ready,fps) {
    const scene=records[0].scene;
    const rows=records.map((trace,index)=>({kind:'android',record:index+1,positions:trace.positions,trace}));
    for(const aligned of [false,true]) {
      const {times}=MotionSamples.plan(scene,fps,ready,aligned);
      rows.push({kind:aligned?'aligned':'uniform',positions:times.slice(0,-1)});
    }
    const windows=intervals(scene,ready).map(event=>({
      ...event,matches:rows.map(row=>inspect(row.positions,event)),
    }));
    return {rows,windows,fps,scene};
  }

  function csv(report) {
    const header=['source','record','styleId','api','fps','events','startMs','stopMs','status','sampleCount',
      'firstFrame','firstMs','offsetMs','priorFrame','priorMs','followingFrame','followingMs'];
    const lines=[header];
    const sample=(row,index)=>index<0?['','']:[index+1,row.positions[index]];
    for(const event of report.windows) {
      for(const [i,row] of report.rows.entries()) {
        const trace=row.trace;
        const m=event.matches[i];
        lines.push([row.kind,row.record??'',trace?MotionTrace.ids[trace.style]:'',trace?.api??'',trace?'':report.fps,
          event.keys.join('+'),event.at,event.until,m.status,m.count,...sample(row,m.index),m.delay??'',
          ...sample(row,m.before),...sample(row,m.after)]);
      }
    }
    return lines.map(line=>line.join(',')).join('\r\n')+'\r\n';
  }
  return {intervals,inspect,compare,csv};
})();
