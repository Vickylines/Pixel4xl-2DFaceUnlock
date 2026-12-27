// The entire recording or a one-second loupe. Several samples can share the
// same millisecond or display column. Preserve both the maximum time and the
// highest over-budget sample, with their original indices for inspection.
globalThis.MotionAxis=(()=>{
  const {clamp}=MotionStory;
  const {missed,budget}=MotionData;

  function range(end,center,zoom) {
    const span=zoom?Math.min(1000,end):end;
    const left=clamp(center-Math.floor(span/2),0,end-span);
    return {left,right:left+span};
  }

  function columns(trace,hz,{left,right},width) {
    const {frames}=trace;
    const bins=[];
    let first=0,stop=0,max=0;
    function x(ms) { return (ms-left)*(width-1)/(right-left); }
    while(first<frames.length && frames[first][0]<left) first++;
    for(stop=first;stop<frames.length && frames[stop][0]<=right;stop++) {
      const frame=frames[stop];
      const px=Math.round(x(frame[0]));
      let bin=bins[bins.length-1];
      if(!bin || bin.px!==px) {
        bin={px,peak:stop,late:-1};
        bins.push(bin);
      }
      if(frame[2]>frames[bin.peak][2]) bin.peak=stop;
      if(missed(frame,hz) && (bin.late<0 || frame[2]>frames[bin.late][2])) bin.late=stop;
      max=Math.max(max,frame[2],budget(frame,hz));
    }
    // Choose an axis maximum with an exact, readable label in milliseconds.
    const unit=max>100e6?10e6:max>20e6?5e6:max>4e6?1e6:500_000;
    const top=Math.max(unit,Math.ceil(max/unit)*unit);
    const pixels=bins.map(bin=>bin.px);
    function at(px,ns) {
      const bin=bins[MotionTrace.nearest(pixels,px)];
      if(bin.late<0 || ns>=frames[bin.late][2]+top*.02) return bin.peak;
      return bin.late;
    }
    return {first,stop,bins,x,top,at};
  }

  return {range,columns};
})();
