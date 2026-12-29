// The sheet and the comparison tool share the exact artwork viewport.
// It excludes the running clock and the two text labels below each style.
globalThis.MotionSheet=(columns,scale=1)=>{
  const single=columns===1,rows=columns===2?2:1;
  const cw=single?1120:560,ch=single?760:540;
  const cells=Array.from({length:columns*rows},(_,i)=>({
    x:(40+i%columns*cw)*scale,y:(120+Math.floor(i/columns)*ch)*scale,
    w:cw*scale,h:(ch-128)*scale,
  }));
  return {width:(columns*cw+80)*scale,height:(rows*ch+142)*scale,cells};
};
