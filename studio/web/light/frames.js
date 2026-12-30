// All thumbnails, measurements and exports use the same TeaVM drawing.
globalThis.LightFrames=(()=>{
  const {w,h,ticks,trace}=LightMeter;
  const scene={failure:1150,retry:1920,success:3100};
  // Use a separate raster surface. Chromium changes how a DOM canvas
  // antialiases translucent edges after it has been drawn to the screen.
  const offscreen=typeof OffscreenCanvas==='function';
  function layer() {
    const surface=offscreen?new OffscreenCanvas(w,h):
      Object.assign(document.createElement('canvas'),{width:w,height:h});
    surface.getContext('2d',{willReadFrequently:true});
    return new StudioCanvas(surface);
  }
  const shared=offscreen?layer():null;
  const turn=()=>new Promise(resolve=>setTimeout(resolve,0));

  function paint(style,time) {
    const drawing=shared||layer();
    sampleFrame(drawing,style,scene,time,0);
    return drawing.surface;
  }
  const stacks=new Map();
  async function collect(style) {
    const frames=[];
    for(const [i,time] of ticks.entries()) {
      const ctx=paint(style,time).getContext('2d');
      const image=ctx.getImageData(0,0,w,h);
      frames.push(trace(image.data));
      if(i%5===4) await turn();
    }
    return frames;
  }
  function gather(style) {
    if(!stacks.has(style)) stacks.set(style,collect(style));
    return stacks.get(style);
  }
  function state(t) {
    if(t<1150) return '扫描';
    if(t<1920) return '提示';
    if(t<3100) return '重试';
    return '完成';
  }
  return {gather,paint,scene,state};
})();
