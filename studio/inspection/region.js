// Trim zero borders before embedding a layer. All four bytes of every pixel
// are kept, including low-alpha fringes outside the contour threshold.
globalThis.MotionRegion=(()=>{
  function crop(pixels,width,height) {
    const words=new Uint32Array(pixels.buffer,pixels.byteOffset,pixels.byteLength/4);
    let left=width,top=height,right=-1,bottom=-1;
    for(let i=0;i<words.length;i++) if(words[i]) {
      const x=i%width,y=Math.floor(i/width);
      left=Math.min(left,x); right=Math.max(right,x);
      top=Math.min(top,y); bottom=y;
    }
    if(right<0) return {left:0,top:0,w:0,h:0,body:new Uint8Array()};
    const w=right-left+1,h=bottom-top+1;
    const body=new Uint8Array(w*h*4);
    for(let y=0;y<h;y++) {
      const at=((top+y)*width+left)*4;
      body.set(pixels.subarray(at,at+w*4),y*w*4);
    }
    return {left,top,w,h,body};
  }
  function expand({left,top,w,h},body,width,height) {
    const pixels=new Uint8Array(width*height*4);
    for(let y=0;y<h;y++)
      pixels.set(body.subarray(y*w*4,(y+1)*w*4),((top+y)*width+left)*4);
    return pixels;
  }
  return {crop,expand};
})();
