// A column is one Android capture at a particular start time. The two
// export grids are computed from that same scene, independent of device fps.
globalThis.PulseStudy=(()=>{
  function series(groups,ready) {
    return groups.map(group=>{
      const {traces}=MotionData.comparisonFrom(group,ready);
      const scene=traces[0].scene;
      function layout(fps) {
        const report=MotionCoverage.compare(traces,ready,fps);
        const event=report.windows.find(window=>window.key==='retry');
        return report.rows.map((row,index)=>({
          ...row,match:event.matches[index],fps:row.trace?null:fps
        }));
      }
      const fifteen=layout(15),thirty=layout(30);
      return {scene,traces,rows:[...fifteen,...thirty.slice(traces.length)]};
    });
  }

  // The centre of an empty interval is illustrated with the renderer at
  // the event boundary. Never give this reference a measured frame number.
  function detail(column,index) {
    const {scene,rows}=column,{positions,match}=rows[index];
    const sample=i=>i<0?null:{frame:i+1,at:positions[i]};
    return {
      before:sample(match.before),
      during:sample(match.index) ?? {frame:null,at:scene.retry},
      after:sample(match.after)
    };
  }

  function report(column,row,style,fps) {
    const {scene,traces,rows}=column;
    const {match,positions}=rows[style];
    const cursor=match.count?match.index:match.before>=0?match.before:match.after;
    const events={key:'retry',row:row<4?row:4+row%2,fps};
    return {scene,time:positions[cursor],view:style,speed:1,playing:false,loop:false,
      report:{items:traces.map(t=>t.style),selection:style,cursor,zoom:true,hz:0,events}};
  }

  // Count runs with a sample, even when a run has multiple frames in the window.
  function repeatability(rounds) {
    const total=rounds.length;
    const histogram=Array(total+1).fill(0);
    const changes=[];
    const counts=rounds[0][0].traces.map((_,row)=>rounds[0].map((_,index)=>{
      const hits=rounds.filter(round=>round[index].rows[row].match.count).length;
      if(hits && hits<total) changes.push({row,index});
      histogram[hits]++;
      return hits;
    }));
    return {counts,changes,histogram,total};
  }

  // Compare device runs only at start times for which the uniform
  // sampling plan actually lands in the retry interval.
  function clockGaps(rounds,fps) {
    let total=0,sampled=0,complete=0;
    const gaps=[];
    for(const round of rounds) for(const column of round) {
      const schedule=column.rows.find(row=>row.fps===fps);
      if(!schedule.match.count) continue;
      for(const {match,positions,trace} of column.rows) {
        if(!trace) continue;
        total++;
        if(match.count) sampled++;
        else if(match.status==='skipped') {
          gaps.push(positions[match.after]-positions[match.before]);
          if(trace.drawings===positions.length) complete++;
        }
      }
    }
    return {total,sampled,complete,gaps};
  }

  // The export schedule depends only on the scene. Enter it once, without
  // an Android round number. Every measured row carries its own frame count.
  function csv(rounds) {
    const header=['round','shiftMs','retryMs','successMs','source','styleId','api','fps','status','samples',
      'beforeFrame','beforeMs','firstFrame','firstMs','delayMs','afterFrame','afterMs',
      'framesInClip','drawings','droppedReports'];
    const lines=[header];
    for(const [number,columns] of rounds.entries()) {
      const origin=columns[0].scene.retry;
      for(const column of columns) {
        const {scene,rows}=column;
        for(const [i,{trace,kind,fps,match,positions}] of rows.entries()) {
          if(number && !trace) continue;
          const {before,during,after}=detail(column,i);
          lines.push([trace?number+1:'',scene.retry-origin,scene.retry,scene.success,kind,
            trace?MotionTrace.ids[trace.style]:'',trace?.api,fps,match.status,match.count,
            before?.frame,before?.at,during.frame,during.frame?during.at:'',match.delay,after?.frame,after?.at,
            positions.length,trace?.drawings,trace?.droppedReports]);
        }
      }
    }
    return lines.map(row=>row.join(',')).join('\r\n')+'\r\n';
  }

  return {series,detail,report,repeatability,clockGaps,csv};
})();
