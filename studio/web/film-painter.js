async function drawFilmTile(target,film,frame,signal) {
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

// Keep a running composite and at most eight evenly spaced checkpoints.
// Seeking backwards costs at most one interval after the first pass.
function filmCursor({frames},signal,{advance,copy,restore,current}) {
  const stride=Math.ceil(frames.length/8);
  const snapshots=new Map();
  let cursor=-1;
  return async (index,preferred=()=>true)=>{
    const key=Math.floor(index/stride)*stride;
    if(key!==cursor && snapshots.has(key) && (key>cursor || cursor>index)) {
      restore(snapshots.get(key));
      cursor=key;
    } else if(index<cursor) cursor=-1;
    while(cursor<index) {
      signal.throwIfAborted();
      await advance(frames[cursor+1]);
      cursor++;
      if(cursor%stride===0 && !snapshots.has(cursor))
        snapshots.set(cursor,copy());
      if(!preferred()) return;
    }
    return current;
  };
}

function filmStream(film,signal,readback=false) {
  const {width,height}=film;
  const composite=document.createElement('canvas');
  composite.width=width;
  composite.height=height;
  const ctx=composite.getContext('2d',{willReadFrequently:readback});
  return filmCursor(film,signal,{
    advance:frame=>drawFilmTile(ctx,film,frame,signal),
    copy:()=>ctx.getImageData(0,0,width,height),
    restore:snapshot=>ctx.putImageData(snapshot,0,0),
    current:ctx,
  });
}

function filmPainter(film,signal) {
  const stream=filmStream(film,signal);
  return async (canvas,index,delta,preferred)=>{
    const output=canvas.getContext('2d');
    if(delta||index===-1) {
      output.clearRect(0,0,film.width,film.height);
      await drawFilmTile(output,film,index<0?film.poster:film.frames[index],signal);
      return;
    }
    const decoded=await stream(index,preferred);
    if(decoded) output.drawImage(decoded.canvas,0,0);
  };
}
