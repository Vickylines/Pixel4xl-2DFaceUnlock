globalThis.MotionFilmPixels=(()=>{
  // Studio writes opaque artwork, transparent holes in deltas and only
  // PNG None/Sub filters. Read those bytes directly during a comparison
  // instead of allocating and reading back a browser image for each update.
  async function studioPixels(bytes,frame,signal) {
    const stride=frame.w*4+1;
    const pixels=new Uint8Array(stride*frame.h);
    const compressed=new ReadableStream({start(controller) {
      controller.enqueue(bytes);
      controller.close();
    }});
    const reader=compressed.pipeThrough(new DecompressionStream('deflate'),{signal}).getReader();
    let offset=0;
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      if(offset+value.length>pixels.length) {
        await reader.cancel();
        throw Error('动图帧的像素超出更新区域。');
      }
      pixels.set(value,offset);
      offset+=value.length;
    }
    if(offset!==pixels.length) throw Error('动图帧缺少像素数据。');
    for(let row=0;row<pixels.length;row+=stride) {
      if(pixels[row]===1) {
        for(let p=row+5;p<row+stride;p++) pixels[p]+=pixels[p-4];
      } else if(pixels[row]!==0) return;
      for(let p=row+4;p<row+stride;p+=4)
        if(pixels[p]!==0 && pixels[p]!==255) return;
    }
    return pixels;
  }

  // Copy just the intersection of a tile and one artwork viewport. The
  // boundary of a tile can fall in a caption or cross several viewports.
  function applyFilmPixels(pixels,frame,cell,output) {
    const left=Math.max(frame.x,cell.x),top=Math.max(frame.y,cell.y);
    const right=Math.min(frame.x+frame.w,cell.x+cell.w);
    const bottom=Math.min(frame.y+frame.h,cell.y+cell.h);
    if(left>=right) return;
    for(let y=top;y<bottom;y++) {
      let p=(y-frame.y)*(frame.w*4+1)+1+(left-frame.x)*4;
      let dest=((y-cell.y)*cell.w+left-cell.x)*4;
      for(let x=left;x<right;x++,p+=4,dest+=4) {
        if(pixels[p+3]===0) continue;
        output[dest]=pixels[p];
        output[dest+1]=pixels[p+1];
        output[dest+2]=pixels[p+2];
        output[dest+3]=255;
      }
    }
  }

  function pixelFilmCells(film,cells,signal) {
    const current=cells.map(({w,h})=>new ImageData(w,h));
    let native;
    let step=filmCursor(film,signal,{
      current,
      copy:()=>current.map(image=>image.data.slice()),
      restore:images=>images.forEach((data,i)=>current[i].data.set(data)),
      async advance(frame) {
        const pixels=await studioPixels(await film.compressed(frame),frame,signal);
        signal.throwIfAborted();
        if(!pixels) {
          // Another writer may have recompressed a Studio PNG with other
          // filters or partial alpha. Resume from the original browser path.
          native=canvasFilmCells(film,cells,signal);
          return;
        }
        cells.forEach((cell,i)=>applyFilmPixels(pixels,frame,cell,current[i].data));
      },
    });
    return async (index,preferred=()=>true)=>{
      if(step) {
        const result=await step(index,()=>!native&&preferred());
        if(!native) return result;
        step=null;
      }
      return native(index,preferred);
    };
  }
  return {inflate:studioPixels,apply:applyFilmPixels,open:pixelFilmCells};
})();
