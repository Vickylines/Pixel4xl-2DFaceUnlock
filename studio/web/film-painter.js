// Keep a running composite and at most eight evenly spaced checkpoints.
// Seeking backwards costs at most one interval after the first pass.
function filmPainter(film,signal) {
  const {width,height,frames}=film;
  const stride=Math.ceil(frames.length/8);
  const snapshots=new Map();
  const composite=document.createElement('canvas');
  composite.width=width;
  composite.height=height;
  const context=composite.getContext('2d');
  let cursor=-1;

  async function patch(target,frame) {
    const blob=await film.raster(frame);
    signal.throwIfAborted();
    if(typeof createImageBitmap==='function') {
      const bitmap=await createImageBitmap(blob);
      try {
        signal.throwIfAborted();
        target.drawImage(bitmap,frame.x,frame.y);
      } finally { bitmap.close(); }
    } else {
      const image=new Image();
      image.src=URL.createObjectURL(blob);
      try {
        await image.decode();
        signal.throwIfAborted();
        target.drawImage(image,frame.x,frame.y);
      } finally { URL.revokeObjectURL(image.src); }
    }
  }

  function reset(target) {
    const key=Math.floor(target/stride)*stride;
    if(key!==cursor && snapshots.has(key) && (key>cursor || cursor>target)) {
      context.putImageData(snapshots.get(key),0,0);
      cursor=key;
    } else if(target<cursor) cursor=-1;
  }
  return async (canvas,index,delta,preferred)=>{
    const output=canvas.getContext('2d');
    if(delta||index===-1) {
      output.clearRect(0,0,width,height);
      await patch(output,index<0?film.poster:frames[index]);
      return;
    }
    reset(index);
    while(cursor<index) {
      signal.throwIfAborted();
      await patch(context,frames[cursor+1]);
      cursor++;
      if(cursor%stride===0 && !snapshots.has(cursor))
        snapshots.set(cursor,context.getImageData(0,0,width,height));
      if(!preferred()) return;
    }
    output.drawImage(composite,0,0);
  };
}
