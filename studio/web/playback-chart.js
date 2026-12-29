// The slider covers the full recording. The chart zooms around the cursor
// so a short event stays legible on a small phone.
function playbackChart(canvas,signal,onPick) {
  let part,run,selected,preview,from,to;
  const margin=9;
  function paint() {
    if(!run)return;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width)return;
    const ratio=window.devicePixelRatio||1;
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
    const ctx=canvas.getContext('2d');
    ctx.scale(ratio,ratio);
    const row=run.rows[selected];
    const left=Math.max(part.start,run.rows[selected-1]?.time??row.time);
    const right=Math.min(part.end,row.time+row.gap);
    const span=Math.min(part.end-part.start,Math.max(width<465?98000:210000,(right-left)*1.38));
    const midpoint=(left+right)/2;
    from=Math.max(part.start,Math.min(part.end-span,midpoint-span/2));
    to=from+span;
    const x=t=>margin+(t-from)*(width-2*margin)/span;
    const line=(at,y1,y2,colour,weight=1)=>{
      ctx.strokeStyle=colour;
      ctx.lineWidth=weight;
      ctx.beginPath();
      ctx.moveTo(at,y1);
      ctx.lineTo(at,y2);
      ctx.stroke();
    };
    const font='12px ui-monospace,Consolas,monospace';
    ctx.textBaseline='middle';
    ctx.font=font;
    ctx.textAlign='center';
    for(const tile of part.frames) {
      if(tile.to<=from||tile.from>=to)continue;
      const a=x(Math.max(tile.from,from)),b=x(Math.min(tile.to,to));
      const target=tile.index>=part.first&&tile.index<=part.last;
      const held=tile.index===preview;
      ctx.fillStyle=held?'#ffbe92':target?'#91e8d0':tile.index===row.index?'#465d73':'#283849';
      ctx.fillRect(a,4,Math.max(1,b-a-1),24);
      const name=String(tile.index+1);
      if(b-a>ctx.measureText(name).width+7) {
        ctx.fillStyle=(target||held)?'#0b3027':'#ecf3fc';
        ctx.fillText(name,(a+b)/2,16);
      }
      if(target){
        ctx.fillStyle='#1e413d';
        ctx.fillRect(a,30,Math.max(1,b-a),29);
      }
    }
    for(const r of run.rows)if(r.time>=from&&r.time<=to)
      line(x(r.time),37,54,r.hit?'#91e8d0':'#9ab1c8',2);
    const a=x(row.time),b=x(right);
    line(a,1,59,'#fff',1.6);
    ctx.fillStyle='#fff';
    ctx.beginPath();ctx.moveTo(a,34);ctx.lineTo(a-5,28);ctx.lineTo(a+5,28);ctx.fill();
    ctx.fillStyle='#ffbe92';
    ctx.fillRect(a,56,Math.max(1,b-a),2);
    ctx.fillStyle='#b2c3d6';
    ctx.textAlign='left';
    ctx.fillText(Number((from/1000).toFixed(2))+' ms',0,72);
    ctx.textAlign='right';
    ctx.fillText(Number((to/1000).toFixed(2))+' ms',width,72);
  }

  canvas.addEventListener('click',e=>{
    const rect=canvas.getBoundingClientRect();
    const at=from+(e.clientX-rect.left-margin)*(to-from)/(rect.width-2*margin);
    let best=0;
    run.rows.forEach((r,i)=>{
      if(Math.abs(r.time-at)<Math.abs(run.rows[best].time-at))best=i;
    });
    onPick(best);
  },{signal});
  const observer=new ResizeObserver(paint);
  observer.observe(canvas);
  signal.addEventListener('abort',()=>{
    observer.disconnect();
    canvas.width=canvas.height=0;
  },{once:true});
  return (windowPart,data,index,skipped)=>{
    part=windowPart;
    run=data;
    selected=index;
    preview=skipped?.index;
    canvas.setAttribute('aria-label','第 '+(index+1)+' 次回调，文件第 '+(run.rows[index].index+1)+' 帧。'+(skipped?'橙色为跨过的第 '+(preview+1)+' 帧。':'')+'绿色为目标帧，白线为当前回调，橙线为下一次回调前的间隔。');
    paint();
  };
}
