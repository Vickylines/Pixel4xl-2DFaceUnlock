// Timeline holds keep returning the exact same renderer inputs. Compare
// those inputs on the retained surface, including interrupted retries and
// swipe progress. The time label still advances on every playback tick.
function sameArtwork(last,pull) {
  const state=art.state(),progress=art.progress(),phase=art.phase();
  const age=art.age(),duration=art.duration(),retry=art.retryFrom();
  if(last.state===state && last.progress===progress && last.phase===phase && last.age===age &&
      last.duration===duration && last.retry===retry && last.pull===pull) return true;
  last.state=state;
  last.progress=progress;
  last.phase=phase;
  last.age=age;
  last.duration=duration;
  last.retry=retry;
  last.pull=pull;
  return false;
}

function sampleFrame(canvas,i,s,t,pull,last) {
  art.sample(i,t,s.failure,s.retry,s.success,true);
  if(last && sameArtwork(last,pull)) return false;
  const {width:w,height:h}=canvas.surface;
  const scale=Math.min(w/181,h/124);
  canvas.clear();
  canvas.translate(w*.5,h*.5);
  canvas.scale(scale,scale);
  art.draw(canvas,i,true,pull);
  return true;
}

function rasterLayer() {
  // Keep rasterization independent of the display surface. A reused DOM
  // canvas can change how Chromium antialiases paths after the first read.
  const {width,height}=MotionPixels;
  const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(width,height):
    Object.assign(document.createElement('canvas'),{width,height});
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  return {canvas,ctx,drawing:new StudioCanvas(canvas),last:{}};
}

function sampleLayer(trace,at,spare) {
  const layer=spare && typeof OffscreenCanvas==='function'?spare:rasterLayer();
  const {frames,style,scene}=trace,ms=frames[at][0];
  const painted=sampleFrame(layer.drawing,style,scene,ms,0,layer.last);
  if(painted) layer.pixels=layer.ctx.getImageData(0,0,MotionPixels.width,MotionPixels.height).data;
  layer.index=at;
  return layer;
}
