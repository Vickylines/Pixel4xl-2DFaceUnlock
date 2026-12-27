// The canvas is repainted only when the scale, data or viewport changes.
// Scrubbing moves a single DOM cursor and redraws the selected animation.
class FrameChart {
  constructor(root,zoom,pick) {
    this.root=root;
    this.canvas=root.querySelector('canvas');
    this.mark=root.querySelector('i');
    this.zoomButton=zoom;
    this.zoom=false;
    zoom.onclick=()=>{
      this.zoom=!this.zoom;
      this.anchor=this.trace.frames[this.i][0];
      this.draw();
    };
    new ResizeObserver(()=>{ if(this.trace && root.clientWidth) this.draw(); }).observe(root);

    const locate=e=>{
      const rect=this.canvas.getBoundingClientRect();
      const x=e.clientX-rect.left-this.inset;
      const height=(this.bottom-(e.clientY-rect.top))/(this.bottom-this.top);
      pick(this.axis.at(x,height*this.axis.top));
    };
    let grip;
    root.onpointerdown=e=>{
      if(!e.isPrimary || e.button!==0) return;
      root.focus({preventScroll:true});
      root.setPointerCapture(e.pointerId);
      grip=e.pointerId;
      locate(e);
    };
    root.onpointermove=e=>{ if(e.pointerId===grip) locate(e); };
    root.onpointerup=root.onpointercancel=root.onlostpointercapture=()=>{ grip=null; };
    root.onkeydown=e=>{
      if(e.metaKey || e.ctrlKey || e.altKey) return;
      const step=e.shiftKey?10:1;
      const at={ArrowLeft:this.i-step,ArrowRight:this.i+step,ArrowUp:this.i+step,
        ArrowDown:this.i-step,Home:0,End:this.trace.frames.length-1,
        PageDown:this.i-10,PageUp:this.i+10}[e.key];
      if(typeof at==='number') {
        e.preventDefault();
        e.stopPropagation();
        pick(at);
      }
    };
  }

  load(trace,data,i,zoom=this.zoom,anchor) {
    const ms=trace.frames[i][0];
    const inside=this.range && this.range.left<=ms && ms<=this.range.right;
    this.anchor=anchor??(this.trace===trace && inside?this.anchor:ms);
    this.trace=trace;
    this.data=data;
    this.i=i;
    this.zoom=zoom;
    this.root.setAttribute('aria-valuemax',trace.frames.length);
    this.draw();
  }

  draw() {
    const {canvas,trace,data,zoom}=this;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h) return;
    const dpr=Math.min(3,devicePixelRatio);
    canvas.width=Math.round(w*dpr);
    canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');
    ctx.scale(canvas.width/w,canvas.height/h);
    const {frames,scene}=trace;
    const range=this.range=MotionAxis.range(scene.end,this.anchor,zoom);
    const inset=this.inset=38, top=this.top=11,bottom=this.bottom=h-31;
    const width=Math.max(2,w-inset-4);
    const axis=this.axis=MotionAxis.columns(trace,data.hz,range,width);
    const x=t=>inset+axis.x(t);
    const y=this.y=ns=>bottom-(bottom-top)*ns/axis.top;
    const label=seconds=>seconds.toFixed(zoom?3:2).replace(/\.?0+$/,'')+'s';

    ctx.font='11px ui-monospace, Consolas, monospace';
    ctx.fillStyle='#a3b2c3';
    ctx.textAlign='right';
    ctx.textBaseline='middle';
    for(let i=0;i<=2;i++) {
      const tick=axis.top*i/2;
      ctx.fillText(i?String(tick/1e6):'ms',inset-7,y(tick));
      ctx.fillStyle='#304050';
      ctx.fillRect(inset,Math.round(y(tick)),width,1);
      ctx.fillStyle='#a3b2c3';
    }
    ctx.textBaseline='bottom';
    const ticks=Math.min(6,Math.max(1,Math.floor(width/(this.zoom?66:56))));
    for(let n=0;n<=ticks;n++) {
      const time=Math.round(range.left+n*(range.right-range.left)/ticks);
      ctx.textAlign=n===0?'left':n===ticks?'right':'center';
      ctx.fillText(label(time/1000),x(time),h);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(inset,0,width,bottom+11);
    ctx.clip();
    for(const phase of data.segments) {
      ctx.fillStyle=phase.color;
      ctx.fillRect(x(phase.start),bottom+5,x(phase.end)-x(phase.start)+.3,5);
      if(phase.start>0) {
        ctx.globalAlpha=.19;
        ctx.fillRect(x(phase.start),top,1,bottom-top);
        ctx.globalAlpha=1;
      }
    }

    // Each column has up to two independent bars. A taller, within-budget
    // frame can otherwise conceal a smaller one with a stricter deadline.
    const bar=Math.max(1,Math.min(8,width/(axis.stop-axis.first)*.76));
    const stick=(bin,index)=>{
      const height=Math.max(1,bottom-y(frames[index][2]));
      ctx.fillRect(inset+bin.px-Math.floor(bar/2),bottom-height,bar,height);
    };
    ctx.fillStyle='#87bffa';
    for(const bin of axis.bins) stick(bin,bin.peak);
    ctx.fillStyle='#ffb96e';
    for(const bin of axis.bins) if(bin.late>=0) stick(bin,bin.late);

    ctx.strokeStyle='#ffffffdc';
    ctx.lineWidth=1.35;
    ctx.beginPath();
    let last;
    for(let i=axis.first;i<axis.stop;i++) {
      const row=frames[i],ns=MotionData.budget(row,data.hz);
      if(ns<=0) { last=null; continue; }
      const px=x(row[0]),py=y(ns);
      if(last==null) ctx.moveTo(px-1,py);
      else ctx.lineTo(px,last);
      ctx.lineTo(px,py);
      ctx.lineTo(px+1,py);
      last=py;
    }
    ctx.stroke();
    ctx.restore();
    this.zoomButton.textContent=zoom?'查看全程':'放大到 1 秒';
    this.zoomButton.setAttribute('aria-pressed',zoom);
    this.marker();
  }

  select(i) {
    this.i=i;
    const t=this.trace.frames[i][0];
    if(!this.range || t<this.range.left || t>this.range.right) {
      this.anchor=t;
      this.draw();
    } else this.marker();
  }

  marker() {
    const row=this.trace.frames[this.i];
    const [ms,,ns]=row;
    this.mark.style.transform='translateX('+(this.inset+this.axis.x(ms))+'px)';
    this.mark.style.setProperty('--dot',(this.y(ns)-3)+'px');
    this.mark.style.setProperty('--tint',MotionData.missed(row,this.data.hz)?'#fa9d44':'#347fd2');
    this.root.setAttribute('aria-valuenow',this.i+1);
    this.root.setAttribute('aria-valuetext','第 '+(this.i+1)+' 帧，'+ms+' 毫秒，窗口耗时 '+
      MotionData.milliseconds(ns)+' 毫秒');
  }
}
