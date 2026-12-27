class FramePair {
  constructor(pause,save,paint) {
    const $=id=>document.getElementById(id);
    this.$=$;
    this.modes=[...$('compare-modes').querySelectorAll('button')];
    this.mode=0;
    this.modes.forEach((button,i)=>button.onclick=()=>{
      pause();
      this.choose(i);
      this.update(this.trace,this.index);
      if(i===0) paint();
    });
    this.art=$('pair-art');
    this.before=$('pair-before');
    this.after=$('pair-after');
    this.mask=$('pair-change');
    this.out=this.mask.getContext('2d');
    this.overlay=this.out.createImageData(MotionPixels.width,MotionPixels.height);
    this.split=$('pair-split');
    this.split.oninput=()=>this.divide(this.split.valueAsNumber);
    this.divide(50);
    $('pair-png').onclick=()=>{
      pause();
      this.export(save);
    };
  }

  divide(value) {
    this.split.value=value;
    this.art.style.setProperty('--split',value+'%');
    this.split.setAttribute('aria-valuetext','左图 '+value+'%，右图 '+(100-value)+'%');
  }

  attach(open) {
    this.$('compare-modes').hidden=!open;
    document.querySelector('.preview').classList.toggle('paired',open);
    if(!open) {
      this.choose(0);
      this.trace=null;
      this.rows=null;
    }
  }

  choose(mode) {
    this.mode=mode;
    this.modes.forEach((button,i)=>button.setAttribute('aria-pressed',i===mode));
    this.$('pair').hidden=this.$('pair-info').hidden=mode===0;
    this.art.classList.toggle('highlight',mode===2);
    this.split.hidden=mode!==1;
  }

  present(surface,source) {
    surface.getContext('2d').putImageData(new ImageData(source,MotionPixels.width,MotionPixels.height),0,0);
  }

  update(trace,index) {
    if(this.trace!==trace) this.rows=null;
    this.trace=trace;
    this.index=index;
    const single=trace.frames.length===1;
    if(single && this.mode) this.choose(0);
    this.modes[1].disabled=this.modes[2].disabled=single;
    if(!this.mode) return;

    const adjacent=MotionPixels.neighbors(index);
    const {frames}=trace;
    const stamps=this.$('pair-stamps').children;
    adjacent.forEach((i,j)=>{
      stamps[j].textContent='#'+(i+1)+'　'+(frames[i][0]/1000).toFixed(3)+' s';
      stamps[j].classList.toggle('here',i===index);
    });
    if(!this.rows || this.rows[0].index!==adjacent[0]) {
      const keep=this.rows??[];
      const spare=keep.filter(item=>!adjacent.includes(item.index));
      this.rows=adjacent.map(i=>keep.find(item=>item.index===i)??sampleLayer(trace,i,spare.pop()));
      const [a,b]=this.rows;
      this.present(this.before,a.pixels);
      this.present(this.after,b.pixels);
      this.changed=MotionPixels.change(a.pixels,b.pixels,this.overlay.data);
      this.out.putImageData(this.overlay,0,0);
    }
    const interval=frames[adjacent[1]][0]-frames[adjacent[0]][0];
    const percent=(100*this.changed/(MotionPixels.width*MotionPixels.height)).toFixed(2);
    this.$('pair-readout').textContent=this.mode===1?
      '相隔 '+interval+' 毫秒，拖动分界线对照':
      '变化 '+this.changed+' 像素，占 '+percent+'%';
  }

  export(save) {
    const {trace,rows,index,changed}=this;
    const {width,height}=MotionPixels;
    const poster=document.createElement('canvas');
    poster.width=1440;poster.height=720;
    const ctx=poster.getContext('2d');
    ctx.fillStyle='#101620';
    ctx.fillRect(0,0,1440,720);
    const text=(label,x,y,size,color='#eef6ff',weight=400)=>{
      ctx.font=weight+' '+size+'px system-ui,"Microsoft YaHei",sans-serif';
      ctx.fillStyle=color;
      ctx.fillText(label,x,y);
    };
    const muted='#b1c3d8',mint='#91e8d0',gold='#ffbc78';
    const left=rows[0].index,right=rows[1].index;
    const a=trace.frames[left],b=trace.frames[right];
    text('锁屏动画实验室',60,57,19,mint,600);
    text(art.label(trace.style)+'的相邻帧',58,115,38,'#f1f6ff',650);
    ctx.textAlign='right';
    text((trace.sample?'Android 模拟器':'Android')+'  API '+trace.api,1380,60,19,muted);
    text('动画时间相隔 '+(b[0]-a[0])+' ms',1380,111,23);
    ctx.textAlign='left';

    for(const [column,source] of [this.before,this.after,this.mask].entries()) {
      const x=60+column*449;
      const slot=column===0?left:right;
      const color=column===2?gold:slot===index?mint:'#ebf4ff';
      const name=column===2?'变化区域':'第 '+(slot+1)+' 帧'+(slot===index?'　当前':'');
      text(name,x,176,21,color,600);
      ctx.save();
      ctx.translate(x,196);
      ctx.beginPath();
      ctx.roundRect(0,0,422,308,20);
      ctx.clip();
      landscape(ctx,422,308);
      ctx.drawImage(source,25,25);
      ctx.restore();
      if(column===2) {
        text(changed+' 像素',x,556,28,gold,600);
        text('占画面 '+(100*changed/(width*height)).toFixed(2)+'%',x,596,21,muted);
      } else {
        text((trace.frames[slot][0]/1000).toFixed(3)+' s',x,556,28,color,600);
        text('窗口耗时 '+MotionData.milliseconds(trace.frames[slot][2])+' ms',x,596,21,muted);
      }
    }

    ctx.fillStyle='#324254';
    ctx.fillRect(60,637,1320,1);
    text('按 Android 记录的动画时刻在浏览器重绘。比较 372 × 258 像素，预乘透明度后逐通道检查，变化阈值为 12 / 255。',60,680,18,muted);
    poster.toBlob(blob=>save(blob,'帧对照-'+art.label(trace.style)+'-'+a[0]+'-'+b[0]+'ms.png'));
  }
}
