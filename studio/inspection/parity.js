// Only pixels visible on at least one side contribute to these scores.
globalThis.MotionParity=(()=>{
  const threshold=24;
  function measure(a,b) {
    let union=0,overlap=0,error=0;
    for(let k=0;k<a.length;k+=4) {
      const alpha=a[k+3],beta=b[k+3];
      if(alpha<threshold && beta<threshold) continue;
      union++;
      if(alpha>=threshold && beta>=threshold) overlap++;
      error+=Math.abs(alpha-beta);
      for(let c=k;c<k+3;c++) error+=Math.abs(alpha*a[c]-beta*b[c])/255;
    }
    return {union,overlap,error};
  }
  const iou=row=>row.overlap/row.union;
  const mae=row=>row.error/(4*row.union);

  function aggregate(trace,rows) {
    const sum=key=>rows.reduce((t,row)=>t+row[key],0);
    const worst=rows.toSorted((a,b)=>iou(a)-iou(b))[0];
    const largest=rows.toSorted((a,b)=>mae(b)-mae(a))[0];
    const peak=rows[MotionData.analyze(trace).peak];
    const describe=r=>({index:r.index,ms:r.ms,iou:iou(r),mae:mae(r)});
    return {id:MotionTrace.ids[trace.style],api:trace.api,trace:MotionData.documentOf(trace),
      count:rows.length,iou:sum('overlap')/sum('union'),
      mae:sum('error')/(4*sum('union')),minimum:describe(worst),maximumError:describe(largest),
      slowest:describe(peak),rows};
  }

  // The Android reference plus this bytewise difference restores either
  // browser rendering exactly. Long transparent runs compress to a few bytes.
  function difference(a,b) {
    const pixels=new Uint8Array(a.length);
    for(let i=0;i<pixels.length;i++) pixels[i]=a[i]^b[i];
    return pixels;
  }
  return {threshold,measure,iou,mae,aggregate,difference};
})();
