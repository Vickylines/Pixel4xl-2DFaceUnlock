// One horizontal step per measured sample. Equal timestamps remain separately
// selectable. Keep the tallest discrepancy in each occupied display column.
class ParityTrend {
  constructor(select) {
    this.canvas=document.querySelector('#plot canvas');
    this.rail=document.getElementById('rail');
    const point=e=>{
      const rect=this.rail.getBoundingClientRect();
      const fraction=MotionStory.clamp((e.clientX-rect.left)/rect.width,0,1);
      select(Math.round((this.count-1)*fraction));
    };
    this.rail.onpointerdown=e=>{
      if(e.button!==0) return;
      this.rail.setPointerCapture(e.pointerId);
      this.rail.focus({preventScroll:true});
      point(e);
    };
    this.rail.onpointermove=e=>{
      if(this.rail.hasPointerCapture(e.pointerId)) point(e);
    };
    this.rail.onkeydown=e=>{
      const positions={Home:0,End:this.count-1,PageUp:this.index+10,PageDown:this.index-10,
        ArrowUp:this.index+1,ArrowDown:this.index-1,ArrowRight:this.index+1,ArrowLeft:this.index-1};
      if(!Object.hasOwn(positions,e.key)) return;
      e.preventDefault();
      select(positions[e.key]);
    };
    new ResizeObserver(()=>this.draw()).observe(this.canvas);
  }
  record(series,phases,color) {
    this.series=series;
    this.count=series[0].rows.length;
    this.rail.setAttribute('aria-valuemax',this.count);
    this.phases=phases;
    this.color=color;
    this.draw();
  }
  show(index,caption) {
    this.index=index;
    this.rail.setAttribute('aria-valuenow',index+1);
    this.rail.setAttribute('aria-valuetext',caption);
    this.rail.firstElementChild.style.left=100*index/Math.max(1,this.count-1)+'%';
  }
  draw() {
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!this.series || !w || !h) return;
    const ratio=devicePixelRatio || 1;
    this.canvas.width=Math.round(w*ratio);
    this.canvas.height=Math.round(h*ratio);
    const ctx=this.canvas.getContext('2d');
    ctx.scale(ratio,ratio);
    const left=54,right=w-5,span=right-left,top=13,base=h-23;
    const at=i=>left+span*i/Math.max(this.count-1,1);
    const rows=this.series.at(-1).rows;
    const score=this.color?MotionParity.mae:r=>100*(1-MotionParity.iou(r));
    let max=0;
    for(const set of this.series) for(const row of set.rows) max=Math.max(max,score(row));
    const magnitude=10**Math.floor(Math.log10(max||1));
    const ceiling=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*magnitude>=max)*magnitude;
    ctx.font='11px ui-monospace,Consolas,monospace';
    ctx.fillStyle='#a2b1c5';
    ctx.textAlign='right';
    for(const level of [0,.5,1]) {
      const y=base-(base-top)*level;
      ctx.fillStyle='#34404f';
      ctx.fillRect(left,Math.round(y),span,1);
      ctx.fillStyle='#b5c4d6';
      ctx.fillText(String(+((ceiling*level).toPrecision(3)))+(this.color?'':'%'),left-9,y+3);
    }
    const n=rows.length;
    this.phases.forEach(phase=>{
      const first=rows.findIndex(r=>r.ms>=phase.start);
      if(first<0 || rows[first].ms>=phase.end) return;
      ctx.fillStyle=phase.color;
      ctx.fillRect(at(first),base+3,right-at(first)+1,3);
    });
    const step=span>650?4:2;
    for(let i=0;i<=step;i++) {
      const sample=Math.round(i*(n-1)/step);
      ctx.textAlign=!i?'left':i===step?'right':'center';
      ctx.fillStyle='#a2b1c5';
      ctx.fillText('#'+(sample+1),at(sample),h-2);
    }
    for(const set of this.series) {
      const buckets=new Float64Array(Math.ceil(span)+1);
      set.rows.forEach((row,i)=>{
        const x=Math.round(at(i)-left);
        buckets[x]=Math.max(buckets[x],score(row));
      });
      const bar=Math.max(1,Math.min(6,span/n*.68));
      ctx.fillStyle=set.tone;
      for(let i=0;i<buckets.length;i++){
        if(!buckets[i]) continue;
        const height=Math.max(1,buckets[i]/ceiling*(base-top));
        ctx.fillRect(left+i-bar/2,base-height,bar,height);
      }
    }
  }
}
