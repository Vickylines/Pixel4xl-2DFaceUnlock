// Hold the icon at its real center and translate the picture underneath.
// Luminance indexing still has a 720-pixel stride, even on enlarged sheets.
globalThis.LightCrop=(()=>{
  const {width:W,height:H,bounds,origin,grid,fit,evaluate,surface}=LightMeter;
  const center={x:360,y:744};
  const scales=[100,120,140,160];
  const range=z=>{
    const dx=Math.min((z-100)*W/200,center.x-bounds.left);
    const dy=Math.min((z-100)*H/200,center.y-bounds.top);
    return {dx,dy};
  };
  function zone(z) {
    const {dx,dy}=range(z);
    const places=grid.filter(p=>Math.abs(p.x-center.x)<=dx && Math.abs(p.y-center.y)<=dy);
    return {places,center};
  }
  const count=scales.reduce((n,z)=>n+zone(z).places.length,0);
  function plane(source,z) {
    const sheet=document.createElement('canvas');
    sheet.width=z*W/100;sheet.height=z*H/100;
    const c=sheet.getContext('2d',{willReadFrequently:true});
    c.imageSmoothingQuality='high';
    c.drawImage(source,0,0,sheet.width,sheet.height);
    const x=(sheet.width-W)/2,y=(sheet.height-H)/2;
    // All reachable frame pixels lie inside the enlarged source. The map
    // is centered on the lock, not on the wallpaper.
    const data=c.getImageData(x+origin.x-center.x,y+origin.y-center.y,W,H).data;
    return {map:surface(data),sheet,x,y,z};
  }

  function position(p) {
    return {x:p.x-center.x,y:p.y-center.y};
  }
  function draw(ctx,plane,p) {
    const {x,y}=position(p);
    ctx.drawImage(plane.sheet,-x-plane.x,-y-plane.y);
  }
  function sample(plane,p) {
    const s=LightPaper.board();
    draw(s.getContext('2d'),plane,p);
    return s;
  }
  function measure(plane,p,frames,target) {
    return {...evaluate(plane.map,frames,p,target),plane};
  }
  async function search(source,frames,target,current) {
    let best=null,checks=0;
    for(const z of scales) {
      if(!current()) return;
      const image=plane(source,z);
      const result=fit(image.map,frames,target,zone(z));
      checks+=result.checks;
      const score=result.best;
      if(!best || score.min>best.min || score.min===best.min && score.mean>best.mean)
        best={...score,plane:image};
      // Scale order is the final tie breaker. A perfect score cannot improve.
      if(best.min===1) break;
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {best,checks};
  }
  return {scales,count,center,plane,position,draw,sample,range,zone,measure,search};
})();
