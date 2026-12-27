// Reproduce the original shadow rule in this comparison only. The normal
// Studio player uses StudioPaint. These two programs share no frame cache.
class DirectShadow extends StudioPaint {
  draw(ctx,shape,rule='nonzero') {
    if(this.opacity<=0) return;
    this.begin(ctx);
    if(this.shadow) ctx.shadowColor=this.shadow.color;
    this.mark(ctx,shape,rule);
    ctx.restore();
  }
}

async function comparePadlock({trace:documentOfRun,references,layers}) {
  const $=id=>document.getElementById(id);
  const trace=MotionData.traceFrom(documentOfRun,650);
  const players=[createPlayer(DirectShadow),createPlayer(StudioPaint)];
  const rows=players.map(()=>[]);
  const progress=$('case-progress');
  progress.max=references.length;
  progress.value=0;
  await document.fonts.load('500 17px StudioHint','上滑重试');
  let started=performance.now();
  for(let base=0;base<references.length;base+=8) {
    const ids=references.slice(base,base+8);
    const images=await Promise.all(ids.map(id=>inspectPixels.load(layers[id])));
    for(const [j,native] of images.entries()) {
      const index=base+j;
      const [ms,,ns]=trace.frames[index];
      for(const [i,draw] of players.entries()) {
        const stats=MotionParity.measure(native,draw(trace,index));
        rows[i].push({index,ms,ns,android:ids[j],...stats});
      }
    }
    progress.value=base+ids.length;
    if(performance.now()-started>40) {
      await new Promise(resolve=>requestAnimationFrame(resolve));
      started=performance.now();
    }
  }
  const [previous,current]=rows.map(series=>MotionParity.aggregate(trace,series));
  const layout={width:MotionPixels.width,height:MotionPixels.height,samples:references.length};
  const sets=[{engine:'local',layout,scene:trace.scene,results:[current],previous:[previous]}];
  $('case-count').textContent=references.length;
  $('case-before').textContent=(previous.iou*100).toFixed(2)+'%';
  $('case-after').textContent=(current.iou*100).toFixed(2)+'%';
  document.querySelector('.working').hidden=true;
  document.querySelector('.result').hidden=false;
  document.body.classList.add('ready');

  // Keep scores and the two drawing surfaces. Recreate selected images
  // on demand instead of retaining 432 decoded RGBA buffers.
  const controller=openInspection({sets,layers},(at,native)=>
    players.map(draw=>MotionParity.difference(native,draw(trace,at))));
  const jump=$('case-jump');
  jump.hidden=false;
  jump.onclick=()=>{
    document.querySelector('#modes button:nth-child(2)').click();
    $('metric').click();
    controller.select(trace.frames.findIndex(frame=>frame[0]===3200));
    $('rail').focus({preventScroll:true});
    $('workspace').scrollIntoView({block:'nearest'});
  };
}
comparePadlock(JSON.parse(document.getElementById('recording').textContent)).catch(error=>{
  document.getElementById('error').textContent='请用支持 Canvas 和解压数据流的浏览器打开。';
  throw error;
});
