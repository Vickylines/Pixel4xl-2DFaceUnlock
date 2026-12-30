// Locate the densest w by h window in a binary difference map. Slide a column
// histogram instead of rescanning every pixel for each candidate rectangle.
globalThis.MotionDetail=(()=>{
  const lensWidth=62,lensHeight=43;
  function locate(pixels,width,height,w=lensWidth,h=lensHeight){
    const columns=new Int32Array(width);
    let best;
    for(let y=0;y<height;y++){
      let count=0;
      for(let x=0;x<width;x++){
        columns[x]+=pixels[y*width+x];
        if(y>=h)columns[x]-=pixels[(y-h)*width+x];
        count+=columns[x];
        if(x>=w)count-=columns[x-w];
        if(x<w-1||y<h-1)continue;
        if(best&&count<best.count)continue;
        const x0=x+1-w,y0=y+1-h;
        const radius=(2*x0+w-width)**2+(2*y0+h-height)**2;
        if(!best||count>best.count||radius<best.radius)best={x:x0,y:y0,count,radius};
      }
    }
    return best;
  }

  function compare(before,after){
    const {width,height,change}=MotionPixels;
    const mask=new ImageData(width,height);
    const count=change(before,after,mask.data);
    const points=new Uint8Array(width*height);
    // The shared overlay dims unchanged alpha below 128 and highlights changes at 245.
    for(let i=0;i<points.length;i++)points[i]=Number(mask.data[4*i+3]>128);
    return {mask,count,best:locate(points,width,height)};
  }
  function constrain(x,y){
    const bound=(n,size)=>Math.max(0,Math.min(Math.round(n),size));
    return {x:bound(x,MotionPixels.width-lensWidth),y:bound(y,MotionPixels.height-lensHeight)};
  }
  return {lensWidth,lensHeight,locate,compare,constrain};
})();
