// Browser reconstructions, normalized to a fixed artwork rectangle. Compare
// premultiplied color as well as alpha so invisible RGB noise stays invisible.
globalThis.MotionPixels=(()=>{
  const width=372,height=258,threshold=12;
  function change(before,after,mask) {
    let changed=0;
    const limit=threshold*255;
    for(let k=0;k<before.length;k+=4) {
      const a=before[k+3],b=after[k+3];
      const distance=Math.max(
        Math.abs(a-b)*255,
        Math.abs(before[k]*a-after[k]*b),
        Math.abs(before[k+1]*a-after[k+1]*b),
        Math.abs(before[k+2]*a-after[k+2]*b)
      );
      if(distance>=limit) {
        changed++;
        mask[k]=255;
        mask[k+1]=124+Math.round(88*distance/65025);
        mask[k+2]=70;
        mask[k+3]=245;
      } else {
        mask[k]=after[k];
        mask[k+1]=after[k+1];
        mask[k+2]=after[k+2];
        mask[k+3]=Math.round(.44*b);
      }
    }
    return changed;
  }

  function neighbors(index) {
    const before=Math.max(0,index-1);
    return [before,before+1];
  }
  return {width,height,threshold,change,neighbors};
})();
