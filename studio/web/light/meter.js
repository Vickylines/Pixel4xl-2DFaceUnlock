// Work in opaque sRGB pixels on a 720 × 1440 sheet. The measured edge
// contains holes as well as the outside of each solid part of the artwork.
globalThis.LightMeter=(()=>{
  const width=720,height=1440,w=362,h=248,step=24;
  const bounds={left:192,right:528,top:360,bottom:1128};
  const origin={x:360,y:480};
  const ticks=[...new Set([...Array.from({length:31},(_,i)=>i*160),
    1150,1210,1500,1922,1933,2010,2300,3100,3240,3700,4100,4880])].sort((a,b)=>a-b);
  const linear=Float64Array.from({length:256},(_,i)=>{
    const x=i/255;
    return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
  });
  function level(bytes,i) {
    return .05+.2126*linear[bytes[i]]+.7152*linear[bytes[i+1]]+.0722*linear[bytes[i+2]];
  }
  function surface(data) {
    const map=new Float64Array(data.length/4);
    for(let i=0;i<map.length;i++) map[i]=level(data,i*4);
    return map;
  }
  const peak=(p,i)=>Math.max(p[i],p[i+1],p[i+2]);

  function trace(pixels) {
    const keys=[],ink=[],details=[];
    // A short segment entirely on the solid layer, with a near-black
    // endpoint and a colored one, measures a mark against its own plate.
    function pair(i,delta) {
      const j=i+6*delta;
      if(pixels[j+3]!==255) return;
      const a=peak(pixels,i),b=peak(pixels,j);
      if(Math.min(a,b)>12 || Math.max(a,b)<96) return;
      for(let k=i+delta;k<j;k+=delta) if(pixels[k+3]!==255) return;
      const f=level(pixels,i),g=level(pixels,j);
      details.push(Math.max(f,g)/Math.min(f,g));
    }
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4) {
      if(pixels[i+3]!==255) continue;
      if(!x || !y || x===w-1 || y===h-1 ||
        pixels[i-1]!==255 || pixels[i+7]!==255 ||
        pixels[i+3-4*w]!==255 || pixels[i+3+4*w]!==255) {
        keys.push((y-h/2)*width+x-w/2);
        ink.push(level(pixels,i));
      }
      if(x+6<w) pair(i,4);
      if(y+6<h) pair(i,4*w);
    }
    details.sort((a,b)=>a-b);
    return {offset:Int32Array.from(keys),ink:Float64Array.from(ink),detail:Float64Array.from(details)};
  }

  function point(x,y) {
    return {x:Math.max(bounds.left,Math.min(bounds.right,Math.round(x))),
      y:Math.max(bounds.top,Math.min(bounds.bottom,Math.round(y)))};
  }
  function positions() {
    const all=[];
    for(let y=bounds.top;y<=bounds.bottom;y+=step)
      for(let x=bounds.left;x<=bounds.right;x+=step) all.push({x,y});
    return all;
  }
  const grid=positions();
  const index=p=>p.y*width+p.x;
  function passCount(map,edge,at,target,marks) {
    const {offset,ink}=edge;
    let count=0;
    for(let i=0;i<offset.length;i++) {
      const k=at+offset[i],wall=map[k],line=ink[i];
      if(wall>=line*target || line>=wall*target) count++;
      else if(marks) marks.push(k);
    }
    return count;
  }
  function inside(frame,target) {
    const details=frame.detail;
    let lo=0,hi=details.length;
    while(lo<hi) {
      const m=(lo+hi)>>>1;
      if(details[m]<target) lo=m+1; else hi=m;
    }
    return {pass:details.length-lo,total:details.length};
  }
  function evaluate(map,frames,p,target) {
    const at=index(p);
    const rows=frames.map(frame=>{
      const total=frame.ink.length;
      const pass=passCount(map,frame,at,target);
      return {pass,total,rate:total?pass/total:null};
    });
    let low=-1,sum=0,n=0;
    for(const [i,row] of rows.entries()) if(row.total) {
      if(low<0 || rows[low].rate>row.rate) low=i;
      sum+=row.rate;
      n++;
    }
    return {p,rows,low,min:n?rows[low].rate:null,mean:n?sum/n:null};
  }

  // Maximize the lowest frame score. Break ties by mean, then by
  // displacement from the original place and finally in reading order.
  // The original point always belongs to the grid.
  function fit(map,frames,target,zone) {
    const center=zone?.center||origin,places=zone?.places||grid;
    const distance=p=>(p.x-center.x)**2+(p.y-center.y)**2;
    const base=evaluate(map,frames,center,target);
    const order=frames.map((_,i)=>i).filter(i=>base.rows[i].total)
      .sort((a,b)=>base.rows[a].rate-base.rows[b].rate);
    let best=base,checks=order.length;
    const counts=new Uint32Array(frames.length);
    if(!order.length || base.min===1) return {base,best,checks,possible:places.length*order.length};
    locations: for(const p of places) {
      if(!distance(p)) continue;
      if(best.min===1 && distance(p)>=distance(best.p)) continue;
      const at=index(p);
      for(const i of order) {
        counts[i]=passCount(map,frames[i],at,target);
        checks++;
        if(counts[i]/frames[i].ink.length<best.min) continue locations;
      }
      // Sum in chronological order, even though weak frames run first.
      let sum=0,low=-1,min=1;
      for(let i=0;i<frames.length;i++) {
        if(!frames[i].ink.length) continue;
        const rate=counts[i]/frames[i].ink.length;
        if(low<0 || rate<min) { low=i; min=rate; }
        sum+=rate;
      }
      const mean=sum/order.length;
      if(min===best.min && (mean<best.mean || mean===best.mean && distance(p)>=distance(best.p))) continue;
      const rows=frames.map((frame,i)=>{
        const pass=counts[i],total=frame.ink.length;
        return {pass,total,rate:total?pass/total:null};
      });
      best={p,rows,low,min,mean};
    }
    return {base,best,checks,possible:places.length*order.length};
  }
  return {width,height,w,h,origin,bounds,grid,step,ticks,level,surface,trace,
    index,point,passCount,inside,evaluate,fit};
})();
