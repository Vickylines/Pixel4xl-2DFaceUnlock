globalThis.LightPictures=(()=>{
  const {width:W,height:H,w,h,ticks,passCount,index,inside}=LightMeter;
  const sans='"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
  const pct=n=>(n*100).toFixed(1).replace(/\.0$/,'')+'%';
  const time=ms=>ms.toLocaleString('en-US')+' ms';

  const clocks=new Map();
  function clock(id) {
    if(clocks.has(id)) return clocks.get(id);
    const label=document.createElement('canvas');
    label.width=W;label.height=228;
    const g=label.getContext('2d');
    // Clock, soft shade and handle are outside every movable position.
    const shade=g.createLinearGradient(0,0,0,225);
    shade.addColorStop(0,'#10152650');
    shade.addColorStop(1,'#10152600');
    g.fillStyle=shade;g.fillRect(0,0,W,225);
    g.save();g.textAlign='center';g.fillStyle='#fffefa';
    g.shadowColor='#13253836';g.shadowBlur=9;
    g.font='400 23px '+sans;
    g.fillText('9 月 18 日   星期五',W/2,73);
    g.font='300 127px '+sans;
    g.fillText(['18:06','08:35','21:48','10:08'][id],W/2,193);
    g.restore();
    clocks.set(id,label);
    return label;
  }
  function backdrop(sheet,id,c=LightPaper.board(),crop) {
    const g=c.getContext('2d');
    if(crop) LightCrop.draw(g,crop.plane,crop.p);
    else g.drawImage(sheet,0,0);
    g.drawImage(clock(id),0,0);
    g.fillStyle='#ffffffcc';
    g.beginPath();g.roundRect(W/2-86,H-36,172,9,5);g.fill();
    return c;
  }
  function preview(c,wall,icon,p) {
    const ctx=c.getContext('2d');
    if(wall) ctx.drawImage(wall,0,0);
    ctx.drawImage(icon,p.x-w/2,p.y-h/2);
  }
  function crop(out,frame,wall,screen,p,target,mark,probe=p) {
    // Keep the same pixel-to-pixel scale in both views. Crop to a square
    // around the measured edge rather than the animation's nominal center.
    const offsets=frame.offset;
    let x0=181,x1=-181,y0=124,y1=-124;
    for(const d of offsets) {
      const y=Math.round(d/W),x=d-y*W;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const size=Math.max(72,x1-x0+25,y1-y0+25);
    const u=Math.max(0,Math.min(W-size,p.x+Math.floor((x1+x0-size)/2)));
    const v=Math.max(0,Math.min(H-size,p.y+Math.floor((y1+y0-size)/2)));
    out.width=out.height=size;
    const ctx=out.getContext('2d');
    ctx.drawImage(screen,-u,-v);
    if(mark) {
      const missed=[];
      passCount(wall,frame,index(probe),target,missed);
      ctx.fillStyle='#ff1957';
      for(const k of missed) ctx.fillRect(k%W-u+p.x-probe.x,Math.floor(k/W)-v+p.y-probe.y,1,1);
    }
  }
  function download(blob,name) {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function report(a,b,style,paper,target,base,current,i,label) {
    const c=document.createElement('canvas');c.width=1640;c.height=2056;
    const g=c.getContext('2d');
    function text(str,x,y,size,weight=500,color='#f6f7f2',align='left') {
      g.font=weight+' '+size+'px '+sans;
      g.fillStyle=color;g.textAlign=align;g.fillText(str,x,y);
    }
    const green='#cee97b',soft='#b5b9bc';
    g.fillStyle='#141618';g.fillRect(0,0,c.width,c.height);
    text('壁纸试片',72,109,53,600);
    text(paper+'   /   '+style+'   /   '+time(ticks[i]),1568,107,34,500,soft,'right');
    for(const [k,canvas,row,name] of [[0,a,base,current.plane?'原图':'原位置'],[1,b,current,label]]) {
      const x=72+776*k;
      g.save();g.beginPath();g.roundRect(x,174,W,H,36);g.clip();g.drawImage(canvas,x,174);g.restore();
      const color=k?green:'#f6f7f2';
      text(name,x,1692,35,500,color);
      text('当前帧   '+pct(row.rows[i].rate),x+W,1692,36,600,color,'right');
      text('整段最低   '+pct(row.min)+'     '+time(ticks[row.low]),x,1762,31,500,soft);
      const d=LightCrop.position(row.p);
      const place=row.plane?'取景   '+row.plane.z+'%   '+d.x+' , '+d.y:'坐标   '+row.p.x+' , '+row.p.y;
      text(place+'     平均   '+pct(row.mean),x,1821,29,400,soft);
    }
    g.fillStyle='#484d50';g.fillRect(72,1886,1496,2);
    text('轮廓对比度 ≥ '+target+' ∶ 1       43 帧取样       720 × 1,440 px',72,1981,28,500,soft);
    text('锁屏动画实验室',1568,1981,28,500,soft,'right');
    c.toBlob(blob=>download(blob,'壁纸试片-'+paper+'-'+style+'-'+ticks[i]+'ms.png'));
  }
  function spreadsheet(frames,style,paper,target,base,current) {
    const header='壁纸,样式,目标,时刻毫秒,原位横坐标,原位纵坐标,调整横坐标,调整纵坐标,轮廓点数,原位达标点数,调整达标点数,图案底板样本,图案底板达标,倍率百分比,裁切横偏移,裁切纵偏移';
    const pos=current.plane?base.p:current.p;
    const delta=current.plane?LightCrop.position(current.p):{x:0,y:0};
    const rows=ticks.map((ms,i)=>{
      const d=inside(frames[i],target);
      return [paper,style,target,ms,base.p.x,base.p.y,pos.x,pos.y,
        base.rows[i].total,base.rows[i].pass,current.rows[i].pass,d.total,d.pass,current.plane?.z||100,delta.x,delta.y].join(',');
    });
    const text='\uFEFF'+[header,...rows,''].join('\r\n');
    download(new Blob([text],{type:'text/csv;charset=utf-8'}),'壁纸试片-'+paper+'-'+style+'.csv');
  }
  function savePaper(sheet,name) {
    sheet.toBlob(blob=>download(blob,'壁纸-'+name+'.png'));
  }
  return {backdrop,preview,crop,pct,time,report,spreadsheet,savePaper};
})();
