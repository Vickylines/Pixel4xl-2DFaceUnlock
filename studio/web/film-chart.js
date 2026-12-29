// The horizontal scale is elapsed time. Give each sampled interval a
// minimum of one column so that a very short transition remains findable.
function differenceChart(canvas,report,cell,from,stop) {
  const {points,spans}=report;
  const {width,height}=canvas;
  const base=document.createElement('canvas');
  base.width=width;
  base.height=height;
  const paint=base.getContext('2d');
  const values=spans.map(s=>MotionFilmDiff.counts(s,cell));
  const peak=Math.max(1,...values.map(v=>v.changed));
  const sx=t=>Math.floor((t-from)*width/(stop-from));
  paint.fillStyle='#31465e';
  for(const event of points) paint.fillRect(sx(event.at),0,2,height);
  // The two series share a square-root scale. The cursor stays on the
  // linear animation clock, independently of either playback speed.
  for(const [key,colour] of [['changed','#70cdbf'],['strong','#ffb76a']]) {
    paint.fillStyle=colour;
    for(const [k,{at,until}] of spans.entries()) {
      if(at>=stop||until<=from) continue;
      const h=Math.round((height-8)*Math.sqrt(values[k][key]/peak));
      paint.fillRect(sx(at),height-h,Math.max(1,sx(until)-sx(at)),h);
    }
  }
  const ctx=canvas.getContext('2d');
  return (ms,span)=>{
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(base,0,0);
    ctx.fillStyle='#d5ffef10';
    ctx.fillRect(sx(span.at),0,sx(span.until)-sx(span.at),height);
    const mark=Math.max(0,Math.min(width-3,sx(ms)-1));
    ctx.fillStyle='#fff';
    ctx.fillRect(mark,0,3,height);
    ctx.beginPath();
    ctx.moveTo(mark-8,0);ctx.lineTo(mark+10,0);ctx.lineTo(mark+1,13);ctx.closePath();
    ctx.fill();
  };
}

// A static copy of the current comparison for a review thread. The three
// images are copied from the decoded pixels currently shown to the user.
function comparisonCard(canvases,notes) {
  const {heading,time,labels,captions,detail}=notes;
  const {width:w,height:h}=canvases[0];
  const gap=20,inset=38;
  const card=document.createElement('canvas');
  // A single selected style in a multi-style movie has a smaller viewport.
  const scale=w<400?2:1,cell=w*scale;
  card.width=cell*3+gap*2+inset*2;
  card.height=262+h*scale;
  const ctx=card.getContext('2d');
  ctx.fillStyle='#101923';
  ctx.fillRect(0,0,card.width,card.height);
  const label=(text,x,y,size,color,weight=400,width=cell)=>{
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px system-ui, sans-serif';
    ctx.fillText(text,x,y,width);
  };
  label(heading,inset,55,30,'#f3f7fc',600,card.width-400);
  ctx.textAlign='right';
  label(time,card.width-inset,55,27,'#91e8d0',600);
  ctx.textAlign='left';
  ctx.fillStyle='#32465e';
  ctx.fillRect(inset,81,card.width-inset*2,2);
  for(const [i,canvas] of canvases.entries()) {
    const x=inset+i*(cell+gap);
    label(labels[i],x,128,23,i===2?'#ffc181':'#e4f0fc',600);
    label(captions[i],x,164,20,'#b3c3d7');
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(canvas,x,186,cell,h*scale);
  }
  label(detail,inset,card.height-29,20,'#c4d3e6',400,card.width-inset*2);
  return card;
}
