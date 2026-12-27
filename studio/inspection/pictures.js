const inspectPixels=(()=>{
  const {threshold}=MotionParity;
  const {width,height}=MotionPixels;
  const areas=new Map();

  async function inflate(box) {
    const data=Uint8Array.from(atob(box.data),c=>c.charCodeAt(0));
    const stream=new DecompressionStream('deflate'),writer=stream.writable.getWriter();
    const result=new Response(stream.readable).arrayBuffer();
    await writer.write(data);
    await writer.close();
    return MotionRegion.expand(box,new Uint8Array(await result),width,height);
  }
  function load(box) {
    if(areas.has(box)) return areas.get(box);
    if(areas.size>=12) areas.delete(areas.keys().next().value);
    const pixels=inflate(box);
    areas.set(box,pixels);
    return pixels;
  }

  function sample(native,pixels,mode) {
    let lost=0,extra=0,area=0,marked=0;
    const image=new ImageData(width,height),dst=image.data;
    if(mode===0) dst.set(pixels);
    if(mode===2) marked=MotionPixels.change(native,pixels,dst);
    for(let i=0;i<pixels.length;i+=4) {
      const a=native[i+3]>=threshold,b=pixels[i+3]>=threshold;
      if(a) area++;
      if(a && !b) lost++;
      if(b && !a) extra++;
      if(mode!==1) continue;
      if(a!==b) {
        dst[i]=a?255:88;
        dst[i+1]=a?161:226;
        dst[i+2]=a?78:255;
        dst[i+3]=255;
      } else {
        dst[i]=pixels[i];
        dst[i+1]=pixels[i+1];
        dst[i+2]=pixels[i+2];
        dst[i+3]=pixels[i+3];
      }
    }
    return {pixels,image,lost,extra,area,marked};
  }

  function frame(pixels,zoom,pin) {
    let left=width,top=height,right=0,bottom=0;
    for(let i=3;i<pixels.length;i+=4) if(pixels[i]>=threshold) {
      const x=(i>>2)%width,y=Math.floor((i>>2)/width);
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    const fit=Math.floor(.78*Math.min(width/(right-left+1),height/(bottom-top+1)));
    const scale=zoom || MotionStory.clamp(fit,1,8);
    const x=pin?.x??(left+right)/2,y=pin?.y??(top+bottom)/2;
    return {scale,dx:Math.round(MotionStory.clamp(width/2-(x+.5)*scale,width*(1-scale),0)),
      dy:Math.round(MotionStory.clamp(height/2-(y+.5)*scale,height*(1-scale),0))};
  }

  const buffer=Object.assign(document.createElement('canvas'),{width,height});
  function draw(canvas,image,{scale,dx,dy}) {
    buffer.getContext('2d').putImageData(image,0,0);
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,width,height);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(buffer,dx,dy,width*scale,height*scale);
  }

  function coords(canvas,e,{scale,dx,dy}) {
    const rect=canvas.getBoundingClientRect();
    return {x:MotionStory.clamp(Math.floor(((e.clientX-rect.left)/rect.width*width-dx)/scale),0,width-1),
      y:MotionStory.clamp(Math.floor(((e.clientY-rect.top)/rect.height*height-dy)/scale),0,height-1)};
  }

  function crosshair(panel,point,view,data) {
    const marker=panel.querySelector('i'),value=panel.querySelector('output');
    marker.hidden=!point;
    if(!point) return;
    const {x,y}=point;
    marker.style.left=(view.dx+(x+.5)*view.scale)*100/width+'%';
    marker.style.top=(view.dy+(y+.5)*view.scale)*100/height+'%';
    const start=(y*width+x)*4;
    value.textContent=Array.from(data.pixels.subarray(start,start+4)).join(' ');
  }
  return {load,sample,frame,draw,coords,crosshair};
})();
