// Decode one composite at a time. Save only images touching the playback
// window, so a late callback can seek to its image in one canvas operation.
globalThis.MotionPlayRun=(()=>{
  async function prepare(film,part,signal,onStep) {
    const size=MotionPlayback.layout(film.width,film.height,part.frames.length);
    const {columns,rows,w,h}=size;
    const source=document.createElement('canvas'),atlas=document.createElement('canvas');
    source.width=film.width;
    source.height=film.height;
    atlas.width=columns*w;
    atlas.height=rows*h;
    const ctx=source.getContext('2d'),tiles=atlas.getContext('2d');
    const origin=part.frames[0].index,end=part.frames.at(-1).index;
    const x=i=>(i-origin)%columns*w;
    const y=i=>Math.floor((i-origin)/columns)*h;
    const release=()=>{atlas.width=atlas.height=0;};
    try {
      for(let i=0;i<=end;i++) {
        signal.throwIfAborted();
        await drawFilmTile(ctx,film,film.frames[i],signal);
        if(i>=origin)tiles.drawImage(source,x(i),y(i),w,h);
        if(i%8===7||i===end)onStep(i+1,end+1);
      }
      return {w,h,release,
        draw(target,index) {
          target.drawImage(atlas,x(index),y(index),w,h,0,0,w,h);
        },
      };
    } catch(error) {
      release();
      throw error;
    } finally {
      source.width=source.height=0;
    }
  }

  // The first callback defines local zero. Using the same timestamp for
  // selection and reporting keeps replay independent of callback cost.
  function record(part,draw,signal,clock=globalThis) {
    const length=part.end-part.start,next=MotionPlayback.cursor(part);
    return new Promise((resolve,reject)=>{
      let start,handle,prior;
      const times=[];
      function cancel() {
        clock.cancelAnimationFrame(handle);
        reject(signal.reason);
      }
      function finish() {
        signal.removeEventListener('abort',cancel);
      }
      function tick(stamp) {
        start??=stamp;
        const elapsed=Math.round((stamp-start)*1000);
        times.push(elapsed);
        if(elapsed>=length) {
          finish();
          resolve(times);
          return;
        }
        const index=next(elapsed);
        if(index!==prior){
          try { draw(index); }
          catch(error) { finish();reject(error);return; }
          prior=index;
        }
        handle=clock.requestAnimationFrame(tick);
      }
      signal.throwIfAborted();
      signal.addEventListener('abort',cancel,{once:true});
      handle=clock.requestAnimationFrame(tick);
    });
  }
  return {prepare,record};
})();
