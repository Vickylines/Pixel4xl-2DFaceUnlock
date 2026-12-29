// The recording includes one closing timestamp after the three seconds.
// All comparisons use integer microseconds and a half-open display interval.
globalThis.MotionHold=(()=>{
  const original={start:1920,duration:8};
  function firstAt(times,point) {
    let lo=0,hi=times.length-1;
    while(lo<hi){
      const at=(lo+hi)>>>1;
      if(times[at]<point)lo=at+1;
      else hi=at;
    }
    return lo;
  }

  function scan(data,startMs) {
    const start=startMs*1000;
    const rows=data.series.map(({browser,tab,pass,times},id)=>{
      const index=firstAt(times,start);
      const wait=times[index]-start;
      const min=Math.floor(wait/1000)+1;
      const baseline=times[firstAt(times,original.start*1000)]<(original.start+original.duration)*1000;
      return {id,browser,tab,pass,times,index,wait,min,baseline};
    });
    const thresholds=rows.map(row=>row.min).sort((a,b)=>a-b);
    const points=[{ms:0,n:0}];
    for(const ms of thresholds) {
      if(points.at(-1).ms!==ms)points.push({ms,n:points.at(-1).n});
      points.at(-1).n++;
    }
    return {startMs,rows,thresholds,points};
  }

  function select(study,duration) {
    const end=(study.startMs+duration)*1000;
    const rows=study.rows.map(r=>{
      const count=firstAt(r.times,end)-r.index;
      const selected=count>0;
      return {...r,count,selected,change:Number(selected)-Number(r.baseline)};
    });
    const hits=rows.filter(r=>r.selected).length;
    const added=rows.filter(r=>r.change>0).length;
    const removed=rows.filter(r=>r.change<0).length;
    return {duration,rows,hits,added,removed};
  }

  function table(data,study,result) {
    const header=['engine','version','page','run','startMs','durationMs','previousUs','firstAtOrAfterUs',
      'waitUs','minWholeMs','callsInWindow','hit','originalHit','delta'];
    const body=result.rows.map(r=>[
      ...data.browsers[r.browser],r.tab,r.pass,study.startMs,result.duration,r.times[r.index-1],r.times[r.index],
      r.wait,r.min,r.count,Number(r.selected),Number(r.baseline),r.change,
    ]);
    return [header,...body].map(row=>row.join(',')).join('\r\n')+'\r\n';
  }
  return {original,scan,select,table};
})();
