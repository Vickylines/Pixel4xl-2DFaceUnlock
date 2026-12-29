// The APNG in this studio uses integer source milliseconds. At the four
// supported rates every playback boundary is an integer microsecond.
globalThis.MotionPlayback=(()=>{
  const second=1_000_000;
  const playbackSpan=3*second;

  // Record the second containing the cue and the neighbouring seconds.
  // Endpoints belong to the new frame. An omitted cue has no target frame.
  function segment(film,speed,subject,pinned) {
    const scale=1000/speed;
    const frames=film.frames.map(({at,ms},index)=>({from:at*scale,to:(at+ms)*scale,index}));
    const row=film.events[subject];
    const first=row?row.match.index:pinned;
    const last=first<0?-1:row?first+row.match.count-1:first;
    const duration=frames.at(-1).to;
    const from=first<0?Math.min(duration,row.at*scale):frames[first].from;
    const to=first<0?from:frames[last].to;
    const start=Math.max(0,Math.min(duration-playbackSpan,Math.floor(from/second)*second-second));
    const end=Math.min(duration,start+playbackSpan);
    const visible=frames.filter(f=>f.from<end && f.to>start);
    const name=row?row.label:'第 '+(pinned+1)+' 帧';
    return {speed,subject,pinned,name,first,last,from,to,start,end,frames:visible};
  }

  // Use complete images so any callback can jump past several APNG tiles.
  // Size the atlas once. Include unused cells of its last row in the budget.
  function layout(width,height,count) {
    const maxSide=4096, pixels=13_000_000;
    let best;
    for(let columns=1;columns<=count;columns++) {
      const rows=Math.ceil(count/columns);
      const scale=Math.min(1,maxSide/(columns*width),maxSide/(rows*height),
        Math.sqrt(pixels/(width*height*columns*rows)));
      const w=Math.floor(width*scale),h=Math.floor(height*scale);
      const area=w*h, allocation=area*columns*rows;
      if(!best||area>best.area||area===best.area&&allocation<best.allocation)
        best={w,h,columns,rows,area,allocation};
    }
    return best;
  }

  function cursor(window) {
    let i=0;
    return elapsed=>{
      const time=window.start+elapsed;
      while(time>=window.frames[i].to)i++;
      return window.frames[i].index;
    };
  }

  // The final callback closes the last interval. It contributes no frame.
  // Keep duplicate timestamps: timer precision varies between browsers.
  function inspect(window,times) {
    const next=cursor(window);
    const rows=[],skipped=[];
    let hits=0,nearest=0,peak=0,target;
    for(let i=0;i<times.length-1;i++) {
      const time=window.start+times[i],index=next(times[i]);
      const gap=times[i+1]-times[i];
      const hit=index>=window.first&&index<=window.last;
      const distance=Math.abs(time-window.from);
      if(distance<Math.abs(window.start+times[nearest]-window.from))nearest=i;
      if(hit&&!hits)target=i;
      if(hit)hits++;
      if(gap>times[peak+1]-times[peak])peak=i;
      rows.push({time,index,gap,hit});
    }
    // Prefer the first callback in the target even when a preceding one
    // was closer to its left edge.
    target??=nearest;
    const intervals=rows.map(row=>row.gap).sort((a,b)=>a-b);
    const p95=intervals[Math.ceil(intervals.length*.95)-1];
    // Partition the intervening file frames by the callback just before
    // the gap. The closing timestamp can skip the tail of a short film.
    const base=window.frames[0].index;
    for(let i=0;i<rows.length;i++) {
      const row=rows[i];
      const nextIndex=rows[i+1]?.index??base+window.frames.length;
      row.crossed=Math.max(0,nextIndex-row.index-1);
      for(let index=row.index+1;index<nextIndex;index++)
        skipped.push({...window.frames[index-base],before:i});
    }
    return {rows,times,hits,target,peak,p95,skipped};
  }

  // A fixed-rate comparison starts at the same origin as the recording.
  // Keep the nominal grid rational even for non-integral periods.
  function ideal(window,hz) {
    const left=window.from-window.start,right=Math.min(window.to,window.end)-window.start;
    return Math.ceil(right*hz/second)-Math.ceil(left*hz/second);
  }

  function csv(window,run) {
    const header=['callback','elapsedUs','playbackUs','nextIntervalUs','frame','target','speed','windowStartUs','windowEndUs','targetStartUs','targetEndUs','skippedBeforeNext'];
    const rows=run.rows.map(({time,gap,index,hit,crossed},i)=>[
      i+1,run.times[i],time,gap,index+1,Number(hit),window.speed,window.start,window.end,window.from,window.to,crossed,
    ]);
    return [header,...rows].map(r=>r.join(',')).join('\r\n')+'\r\n';
  }
  return {segment,layout,cursor,inspect,ideal,csv};
})();
