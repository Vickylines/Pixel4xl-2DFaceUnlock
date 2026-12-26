// Sample the original successDuration functions. A change of scan phase can
// create a jump, so plot integer milliseconds rather than fitting a spline.
class Durations {
  constructor(panel) {
    this.panel=panel;
    this.canvas=panel.querySelector('canvas');
    this.input=panel.querySelector('input');
    this.output=panel.querySelector('#range');
    this.text=panel.querySelector('#explain');
    this.colors=['#7adac6','#a8bcff','#ffb690','#f5aad1'];
    this.table=this.colors.map((color,i)=>{
      const row=document.createElement('span');
      row.style.setProperty('--line',color);
      row.append(art.label(i));
      const b=document.createElement('b');
      row.append(b);
      panel.querySelector('#legend').append(row);
      return b;
    });
  }

  update(scene,ready) {
    const {bounds,elapsed,origin}=MotionStory;
    this.panel.hidden=scene.success<0;
    if (this.panel.hidden) return;
    const lengths=transitions(scene), age=elapsed(scene);
    this.output.textContent=Math.min(...lengths)+' 至 '+Math.max(...lengths)+' ms';
    if(!this.panel.open) return;
    this.input.max=bounds(scene,'success',ready)[1]-origin(scene);
    this.input.disabled=Number(this.input.max)===0;
    this.input.value=age;
    this.input.setAttribute('aria-valuetext',age+' 毫秒');
    this.table.forEach((b,i)=>b.textContent=lengths[i]+' ms');
    this.text.textContent='扫描开始 '+age+' 毫秒后收到成功事件。'+
      (lengths[1]>art.islandConfirmation()?'灵动岛先走完入场，再开始确认。':'灵动岛已完成入场。')+
      (lengths[2]>art.focusConfirmation()?'聚焦还要转完这一段，才会画出对勾。':'聚焦可以直接画出对勾。')+
      '面容光环和轻锁的时长固定。';
    this.canvas.parentElement.hidden=this.input.disabled;
    if (this.input.disabled) this.text.textContent+='重试和成功都在时间轴末端，提前重试即可调整间隔。';
    else this.paint(+this.input.max,age);
  }

  // Build the expensive line data once per range, not on every pointer move.
  lines(end) {
    if (this.end===end) return this.data;
    this.end=end;
    this.data=this.colors.map((_,i)=>{
      const values=new Uint16Array(end+1);
      for(let t=0;t<=end;t++) {
        art.sample(i,t,-1,-1,t,true);
        values[t]=art.duration();
      }
      return values;
    });
    return this.data;
  }

  paint(end,age) {
    const canvas=this.canvas, dpr=Math.min(devicePixelRatio,2);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const ctx=canvas.getContext('2d');
    canvas.width=Math.round(w*dpr);
    canvas.height=Math.round(h*dpr);
    ctx.scale(dpr,dpr);
    const left=41,right=w-18,bottom=h-27,top=10;
    const x=t=>left+(right-left)*t/end;
    const y=v=>bottom-(bottom-top)*v/1800;
    ctx.font='11px ui-monospace, monospace';
    ctx.textBaseline='middle';
    ctx.textAlign='right';
    for(const value of [0,600,1200,1800]) {
      ctx.fillStyle='#b6c5d4';
      ctx.fillText(value,left-8,y(value));
      ctx.fillStyle='#455261';
      ctx.fillRect(left,y(value),right-left,.65);
    }
    ctx.textAlign='center';
    const marks=Math.min(end,w<420?3:5);
    for(let j=0;j<=marks;j++) {
      const t=end*j/marks;
      ctx.fillStyle='#b6c5d4';
      ctx.fillText(end<1000?Math.round(t)+'ms':(t/1000).toFixed(1)+'s',x(t),bottom+17);
    }
    const paths=this.lines(end);
    const selected=x(age);
    ctx.fillStyle='#dbe8fa';
    ctx.fillRect(selected-.6,top,1.2,bottom-top);
    paths.forEach((values,i)=>{
      ctx.beginPath();
      ctx.strokeStyle=this.colors[i];
      ctx.lineWidth=1.8;
      let slope=0;
      ctx.moveTo(left,y(values[0]));
      for(let t=1;t<=end;t++) {
        const delta=values[t]-values[t-1];
        if (delta!==slope) ctx.lineTo(x(t-1),y(values[t-1]));
        slope=delta;
      }
      ctx.lineTo(right,y(values[end]));
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle=this.colors[i];
      ctx.arc(selected,y(values[age]),4.5,0,2*Math.PI);
      ctx.fill();
      ctx.strokeStyle='#101720';
      ctx.lineWidth=1.5;
      ctx.stroke();
    });
  }
}
