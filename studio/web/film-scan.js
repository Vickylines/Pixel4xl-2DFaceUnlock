// Use the scene recorded in the original PNG, including its layout, even
// when the user has since changed the main editor. Keep its cover and speed.
async function alternateMovie(film,ready,signal,progress) {
  const {scene,style,columns,fps,speed:rate,poster:{at}}=film;
  const styles=styleNotes(scene).map((textContent,i)=>({
    button:{hidden:style>=0 && style!==i},label:art.label(i),info:{textContent},
  }));
  const frame=new FrameSheet(styles,scene,columns,.5);
  const aligned=!film.aligned;
  const {times}=MotionSamples.plan(scene,fps,ready,aligned);
  return MotionPng.encode({
    width:frame.width,height:frame.height,frame:frame.frame,times,at,rate,signal,progress,
    background:MotionPng.canOverlap(navigator),
    document:MotionData.loopDocument(scene,style,columns,at,{fps,aligned,rate}),
  });
}

// Keep the image data of the current frame only. A long hold can cover
// several frames in the other movie, so read back each new frame just once.
function canvasFilmCells(film,cells,signal) {
  const stream=filmStream(film,signal,true);
  let index=-1,previous;
  return async (i,current)=>{
    if(i===index) return previous;
    const ctx=await stream(i,current);
    if(!ctx) return;
    index=i;
    previous=cells.map(({x,y,w,h})=>ctx.getImageData(x,y,w,h));
    return previous;
  };
}

async function scanFilms(a,b,signal,progress) {
  const report=MotionFilmDiff.combine(a,b);
  const {cells,spans}=report;
  const open=typeof DecompressionStream==='function'?MotionFilmPixels.open:canvasFilmCells;
  const left=open(a,cells,signal),right=open(b,cells,signal);
  let last=performance.now();
  progress(0,spans.length);
  for(const [n,span] of spans.entries()) {
    signal.throwIfAborted();
    const [x,y]=await Promise.all([left(span.i),right(span.j)]);
    span.deltas=x.map(({data},i)=>MotionFilmDiff.measure(data,y[i].data));
    if(performance.now()-last>20) {
      progress(n+1,spans.length);
      await new Promise(resolve=>setTimeout(resolve,0));
      last=performance.now();
    }
  }
  signal.throwIfAborted();
  progress(spans.length,spans.length);
  const {w,h}=cells[0];
  const output=new ImageData(w,h);
  async function show(canvases,span,cell,current) {
    const [x,y]=await Promise.all([left(span.i,current),right(span.j,current)]);
    if(!current()) return;
    const slots=cell<0?[0,1,2,3]:[cell];
    const width=cell<0?w*2+4:w,height=cell<0?h*2+4:h;
    const contexts=canvases.map(canvas=>{
      if(canvas.width!==width || canvas.height!==height) {
        canvas.width=width;
        canvas.height=height;
      }
      return canvas.getContext('2d');
    });
    for(const [j,k] of slots.entries()) {
      const dx=(j%2)*(w+4),dy=Math.floor(j/2)*(h+4);
      MotionFilmDiff.measure(x[k].data,y[k].data,output.data);
      contexts[0].putImageData(x[k],dx,dy);
      contexts[1].putImageData(y[k],dx,dy);
      contexts[2].putImageData(output,dx,dy);
    }
  }
  return {report,show};
}
