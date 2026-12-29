// Measure the pixels that the file holds at an animation time. The poster
// is a separate image, and the last frame remains visible through its end.
globalThis.MotionFilmDiff=(()=>{
  function combine(a,b) {
    if(MotionData.key(a.scene)!==MotionData.key(b.scene))
      throw Error('请选同一段动画的另一份导出，保持失败、重试和成功时刻一致。');
    if(a.style!==b.style || a.columns!==b.columns)
      throw Error('请选择相同样式和列数的动图，帧率和倍速可以不同。');

    const stop=Math.min(a.elapsed,b.elapsed,a.scene.end);
    const points=a.events.filter(e=>e.at<stop);
    const spans=[];
    let i=0,j=0,event=-1,at=0;
    // Merge three sorted streams. An event can start halfway through a
    // shared hold, even when neither export sampled the event.
    while(at<stop) {
      if(a.frames[i+1]?.at===at) i++;
      if(b.frames[j+1]?.at===at) j++;
      if(points[event+1]?.at===at) event++;
      const until=Math.min(a.frames[i+1]?.at??stop,b.frames[j+1]?.at??stop,
        points[event+1]?.at??stop,stop);
      spans.push({at,until,i,j,event});
      at=until;
    }
    return {a,b,stop,points,spans,cells:MotionSheet(a.columns,.5).cells};
  }

  // The span at an exact boundary starts at that boundary.
  function locate(spans,time) {
    let low=0,high=spans.length;
    while(low<high) {
      const mid=(low+high)>>1;
      if(spans[mid].until<=time) low=mid+1;
      else high=mid;
    }
    return Math.min(low,spans.length-1);
  }

  // Opaque RGBA bytes from the browser compositor. For display use the blue
  // background as a guide and distinguish small changes from RGB steps >=16.
  function measure(a,b,map) {
    let changed=0,strong=0;
    for(let p=0;p<a.length;p+=4) {
      const d=Math.max(Math.abs(a[p]-b[p]),Math.abs(a[p+1]-b[p+1]),Math.abs(a[p+2]-b[p+2]));
      if(d) changed++;
      if(d>=16) strong++;
      if(map) {
        if(d>=16) {
          map[p]=255; map[p+1]=183; map[p+2]=106;
        } else if(d) {
          map[p]=116; map[p+1]=224; map[p+2]=210;
        } else {
          const v=a[p+1]>>3;
          map[p]=10+v; map[p+1]=19+v; map[p+2]=31+v;
        }
        map[p+3]=255;
      }
    }
    return {changed,strong};
  }

  const counts=(span,cell)=>cell<0?total(span.deltas):span.deltas[cell];

  function summarize(spans,cell) {
    let peak=0,active=0;
    for(const [n,span] of spans.entries()) {
      const {changed}=counts(span,cell);
      if(changed>counts(spans[peak],cell).changed) peak=n;
      if(changed) active+=span.until-span.at;
    }
    return {peak,active};
  }

  // A shared sampling instant helps separate renderer changes (fonts,
  // gradients, engine versions) from sampling. Count each pair once even
  // when an unsampled event divides the hold into several spans.
  function common({a,b,spans},cell) {
    let shared=0,different=0;
    for(const span of spans) {
      const {at,i,j}=span;
      if(a.frames[i].at!==at || b.frames[j].at!==at) continue;
      shared++;
      if(counts(span,cell).changed) different++;
    }
    return {shared,different};
  }

  function csv(report,cell) {
    const {a,b,spans,points,cells}=report;
    const lines=['fromMs,untilMs,holdMs,phase,style,aFrame,aFromMs,aUntilMs,aFps,aRate,aAligned,bFrame,bFromMs,bUntilMs,bFps,bRate,bAligned,pixels,changed,delta16'];
    const source=(film,i)=>{
      const {at,ms}=film.frames[i];
      return [i+1,at,at+ms,film.fps,film.speed,Number(film.aligned)];
    };
    const area=cells[0].w*cells[0].h*(cell<0?cells.length:1);
    const style=cell<0?'all':MotionTrace.ids[a.style<0?cell:a.style];
    for(const span of spans) {
      const {at,until,i,j,event}=span;
      const phase=points[event]?.keys.join('+')??'initial';
      const {changed,strong}=counts(span,cell);
      lines.push([at,until,until-at,phase,style,...source(a,i),...source(b,j),area,changed,strong].join(','));
    }
    return lines.join('\r\n')+'\r\n';
  }

  function total(deltas) {
    const sum={changed:0,strong:0};
    for(const delta of deltas) {
      sum.changed+=delta.changed;
      sum.strong+=delta.strong;
    }
    return sum;
  }
  return {combine,locate,measure,summarize,counts,common,csv};
})();
