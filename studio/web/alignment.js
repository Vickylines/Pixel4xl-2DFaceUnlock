// Contrast two recorded instants with the same-time reconstruction. Only
// actual samples carry a frame ordinal and a measured window cost.
class FrameAlignment {
  constructor({ready,save}) {
    this.$=id=>document.getElementById(id);
    this.ready=ready;
    this.$('show-alignment').onclick=()=>this.reveal();
    this.$('save-alignment').onclick=()=>this.export(save);
  }

  // Shared comparisons put the evidence first. Restore the normal editor
  // layout when the reader resumes navigation from the reference.
  lead() {
    document.querySelector('.workbench').before(this.$('aligned-frames'));
  }

  reveal() {
    this.$('align-title').focus({preventScroll:true});
    this.$('aligned-frames').scrollIntoView({block:'center',behavior:'instant'});
  }

  clear() {
    this.$('show-alignment').hidden=this.$('aligned-frames').hidden=true;
    this.$('align-plates').replaceChildren();
    this.$('pair-info').after(this.$('aligned-frames'));
    this.frames=null;
  }

  show(point,trace,index) {
    const $=this.$;
    if(trace===point.source) {
      if(this.frames) this.clear();
      return;
    }
    $('show-alignment').hidden=$('aligned-frames').hidden=false;
    const ms=trace.positions[index],same=ms===point.time;
    this.skew=point.offset(ms);
    this.title=art.label(point.source.style)+'与'+art.label(trace.style)+'的采样对照';
    if(point.source.style===trace.style) this.title=art.label(trace.style)+'的两次采样';
    this.note=this.explain(trace,index,point.time);
    const {failure,retry}=trace.scene;
    const ready=failure+this.ready;
    const threshold=failure>=0 && ready<retry &&
      Math.min(ms,point.time)<ready && ready<=Math.max(ms,point.time);
    const source=point.source.sample && trace.sample && point.source.api===trace.api?
      'Android API '+trace.api+' 模拟器':'Android';
    this.foot='窗口耗时来自 '+source+'，画面由浏览器按时序重绘。'+
      (threshold?'这段动画从 '+(ready/1000).toFixed(3)+' s 开始接受上滑重试。':'');
    $('align-title').textContent=this.title;
    $('align-note').textContent=this.note.replace(/(\d) (m?s)/g,'$1\u00a0$2');
    $('align-foot').textContent=this.foot.replace(/(\d) (m?s)/g,'$1\u00a0$2');
    this.frames=[this.frame('基准帧',point.source,point.time,point.index)];
    if(!same) this.frames.push(this.frame('同刻重绘',trace,point.time));
    this.frames.push(this.frame('最近采样',trace,ms,index));
    $('align-plates').replaceChildren(...this.frames.map(f=>this.card(f)));
  }

  explain(trace,index,base) {
    const list=trace.positions,ms=list[index];
    const show=t=>(t/1000).toFixed(3)+' s';
    if(ms===base) return '两份记录都在 '+show(ms)+' 采到这一帧。';
    const j=index+(ms>base?-1:1);
    const range=j>=0 && j<list.length?
      '相邻两帧在 '+show(Math.min(ms,list[j]))+' 和 '+show(Math.max(ms,list[j]))+'，':
      '基准时刻在这份记录的采样范围外，';
    const gap=ms-base;
    return range+'最近一帧比基准'+(gap>0?'晚 ':'早 ')+Math.abs(gap)+' ms。';
  }

  frame(kind,trace,ms,index) {
    const canvas=document.createElement('canvas');
    canvas.width=744;canvas.height=516;
    sampleFrame(new StudioCanvas(canvas),trace.style,trace.scene,ms,0);
    const {scene}=trace;
    const status=scene.failure>=0 && ms>=scene.failure && ms<scene.retry?
      (ms<scene.failure+this.ready?'失败反馈中':'可上滑重试'):MotionStory.caption(scene,ms,this.ready);
    const time=(ms/1000).toFixed(3)+' s';
    const label=art.label(trace.style);
    const row=trace.frames[index];
    const cost=row?'第 '+(index+1)+' 帧，窗口耗时 '+MotionData.milliseconds(row[2])+' ms':'按基准时刻重绘';
    const info=row?(trace.sample?'模拟器 API ':'Android API ')+trace.api:'浏览器';
    return {kind,canvas,time,status,label,cost,info,ms};
  }

  card({canvas,kind,label,status,time,cost,info}) {
    const box=document.createElement('figure'),text=document.createElement('figcaption');
    canvas.setAttribute('aria-hidden','true');
    for(const [tag,value] of [['span',kind+'　'+label],['b',time+'　'+status],['small',cost]]) {
      const item=document.createElement(tag);
      item.textContent=value;
      text.append(item);
    }
    text.title=info;
    box.append(canvas,text);
    return box;
  }

  export(save) {
    const poster=document.createElement('canvas');
    poster.width=1600;poster.height=900;
    const ctx=poster.getContext('2d'),frames=this.frames;
    const muted='#b1c3d8',mint='#91e8d0',gold='#ffbc78',paper='#eff5ff';
    const text=(value,x,y,size,color=paper,weight=400,max=1456)=>{
      ctx.font=weight+' '+size+'px system-ui,"Microsoft YaHei",sans-serif';
      ctx.fillStyle=color;
      ctx.fillText(value,x,y,max);
    };
    ctx.fillStyle='#101620';
    ctx.fillRect(0,0,1600,900);
    text('锁屏动画实验室',72,66,22,mint,600);
    text(this.title,70,136,46,paper,650);
    ctx.textAlign='right';
    text(this.skew,1528,136,36,frames.length===2?mint:gold,600);
    ctx.textAlign='left';
    text(this.note,72,190,25,muted);
    const width=frames.length===2?712:464;
    const pad=(1456-frames.length*width)/(frames.length-1);
    for(const [i,f] of frames.entries()) {
      const x=72+i*(width+pad),color=i===0?mint:i===frames.length-1?gold:muted;
      text(f.kind+'　'+f.label,x,266,26,color,600);
      ctx.textAlign='right';
      text(f.info,x+width,266,18,muted);
      ctx.textAlign='left';
      ctx.save();
      ctx.translate(x,294);
      ctx.beginPath();
      ctx.roundRect(0,0,width,322,20);
      ctx.clip();
      landscape(ctx,width,322);
      ctx.drawImage(f.canvas,(width-464)/2,0,464,322);
      ctx.restore();
      text(f.time,x,683,35,paper,600);
      ctx.textAlign='right';
      text(f.status,x+width,683,26,color,600);
      ctx.textAlign='left';
      text(f.cost,x,736,22,muted,400,width);
    }
    ctx.fillStyle='#324254';
    ctx.fillRect(72,790,1456,1);
    text(this.foot,72,848,21,muted);
    const name='采样对照-'+frames[0].ms+'-'+frames.at(-1).ms+'ms.png';
    poster.toBlob(blob=>save(blob,name));
  }
}
