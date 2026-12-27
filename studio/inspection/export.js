function saveComparison(panels,engine,style,group,phase,row,mode) {
  const out=Object.assign(document.createElement('canvas'),{width:1440,height:760});
  const ctx=out.getContext('2d');
  const label=(text,x,y,size,color,weight=400,mono=false)=>{
    ctx.font=weight+' '+size+'px '+(mono?'Consolas,monospace':'"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif');
    ctx.fillStyle=color;
    ctx.fillText(text,x,y);
  };
  const muted='#b8c8db',ink='#eef4ff',mint='#9bf0d6';
  ctx.fillStyle='#0d1219';
  ctx.fillRect(0,0,1440,760);
  label('锁屏动画实验室',54,57,19,mint,600);
  label(style+'   /   '+phase,52,115,38,ink,600);
  ctx.textAlign='right';
  label(engine+'    /    Android API '+group.api,1386,57,19,muted);
  label('第 '+(row.index+1)+' 帧   /   '+(row.ms/1000).toFixed(3)+' s',1386,111,27,ink,500);
  ctx.textAlign='left';
  const w=1332/panels.items.length;
  for(const [i,item] of panels.items.entries()) {
    const x=54+i*w;
    const tone=getComputedStyle(item.figure).getPropertyValue('--tone');
    const sky=ctx.createRadialGradient(x+w/2,360,20,x+w/2,360,304);
    sky.addColorStop(0,'#384f74');
    sky.addColorStop(1,'#1b2c46');
    ctx.fillStyle=sky;
    ctx.fillRect(x+1,153,w-2,439);
    label(item.label,x+27,197,21,tone,600);
    const drawW=Math.min(w-18,426),h=drawW*258/372;
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(item.canvas,x+(w-drawW)*.5,356-h/2,drawW,h);
    label(item.headline,x+27,555,31,tone,600,true);
    ctx.textAlign='right';
    label(item.detail,x+w-27,554,18,ink,500);
    ctx.textAlign='left';
  }
  if(mode===1) {
    label('■ 比 Android 少',54,651,22,'#ffa14e');
    label('■ 比 Android 多',254,651,22,'#58e2ff');
    label('前景取透明度通道达到 24 的像素，百分比为轮廓交并比。',54,697,19,muted);
  } else if(mode===2) {
    label('■ 颜色差异',54,651,22,'#ffa14e');
    label('数字为预乘透明度后的平均通道误差。橙色标出任一通道相差至少 12 的像素。',54,697,19,muted);
  } else {
    label('原图',54,651,22,ink);
    label('按 Android 采样时刻重绘，百分比为轮廓交并比。',54,697,19,muted);
  }
  ctx.textAlign='right';
  label('372 × 258 px    /    '+panels.view.scale+' 倍',1386,651,19,ink,500);
  label('窗口耗时 '+(row.ns/1e6).toFixed(2)+' ms',1386,697,19,muted);
  out.toBlob(blob=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=style+'-'+engine.split(' ')[0]+'-'+(row.index+1)+'-'+row.ms+'ms.png';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  });
}

// The CSV keeps native timings in nanoseconds, screen time in milliseconds,
// and both counts so aggregate IoU can be recomputed without rounding.
function saveMeasurements(report) {
  const fields=['styleId','sample','positionMs','offsetNs','totalNs','deadlineNs','drawNs','gpuNs'];
  const scores=['intersection','union','iou','mae'];
  if(report.previous) fields.push(...scores.map(name=>'previous_'+name));
  const records=[[...fields,...scores]];
  const numbers=row=>[row.overlap,row.union,MotionParity.iou(row),MotionParity.mae(row)];
  for(const [style,group] of report.results.entries()) {
    const before=report.previous?.[style];
    for(const [i,row] of group.rows.entries()) {
      const values=[group.id,i+1,...group.trace.frames[i]];
      if(before) values.push(...numbers(before.rows[i]));
      records.push([...values,...numbers(row)]);
    }
  }
  const text=records.map(fields=>fields.join(',')).join('\r\n')+'\r\n';
  const link=document.createElement('a');
  link.download='画面对照-'+report.engine+'-'+report.layout.samples+'.csv';
  link.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
