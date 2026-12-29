// One static field behind the active canvases. Draw it at display size only
// when the stage changes shape, and reuse the same function for PNG export.
function landscape(ctx,w,h) {
  ctx.save();
  ctx.scale(w,h);
  const space=ctx.createLinearGradient(.17,0,.57,1);
  for (const [stop,color] of [[0,'#1c2a41'],[.48,'#374f71'],[.8,'#283856'],[1,'#162337']])
    space.addColorStop(stop,color);
  ctx.fillStyle=space;
  ctx.fillRect(0,0,1,1);
  function bloom(x,y,r,tint) {
    const air=ctx.createRadialGradient(x,y,0,x,y,r);
    air.addColorStop(0,tint);
    air.addColorStop(1,'transparent');
    ctx.fillStyle=air;
    ctx.fillRect(0,0,1,1);
  }
  bloom(.05,.56,.67,'#4198b275');
  bloom(.8,.55,.57,'#a29cec52');
  const glow=ctx.createLinearGradient(0,0,1,0);
  for (const [t,c] of [[0,'#b9fffa'],[.32,'#77cbf3'],[.6,'#bfcfff'],[.86,'#f2c5f7'],[1,'#97cdfa']])
    glow.addColorStop(t,c);
  ctx.strokeStyle=glow;
  ctx.lineWidth=.72/Math.min(w,2*h);
  for (let j=0;j<44;j++) {
    const t=j/43;
    ctx.globalAlpha=.06+.17*Math.pow(Math.cos(t*4),2);
    ctx.beginPath();
    ctx.moveTo(-.05,.46+t*.27);
    ctx.bezierCurveTo(.22+t*.06,1.19-t*.63,.25+t*.1,.16+t*.87,.56,.58+.11*t);
    ctx.bezierCurveTo(.73,.84-.43*t,.8+t*.04,.15+t*.95,1.05,.49+.37*t);
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  const veil=ctx.createLinearGradient(0,.46,0,1);
  veil.addColorStop(0,'#0a132300');
  veil.addColorStop(.72,'#0a132351');
  veil.addColorStop(1,'#0a1323a3');
  ctx.fillStyle=veil;
  ctx.fillRect(0,0,1,1);
  ctx.restore();
}

function transitions(s) {
  return Array.from({length:4},(_,i)=>{
    art.sample(i,s.success,s.failure,s.retry,s.success,true);
    return art.duration();
  });
}

class Gallery {
  constructor(root,background) {
    this.root=root;
    this.background=background;
    background.addEventListener('contextrestored',()=>{
      this.hasBackground=false;
      this.resize();
    });
    this.styles=Array.from({length:4},(_,i)=>{
      const button=document.createElement('button');
      const label=art.label(i);
      button.innerHTML='<canvas aria-hidden="true"></canvas><strong></strong>'+
        '<small></small><svg aria-hidden="true"><use href="#expand"/></svg>';
      button.querySelector('strong').textContent=label;
      root.append(button);
      const canvas=new StudioCanvas(button.querySelector('canvas'));
      const item={label,button,canvas,info:button.querySelector('small'),last:{}};
      canvas.surface.addEventListener('contextrestored',()=>{ item.last={}; });
      return item;
    });
  }
  setView(index,locked) {
    this.index=index;
    this.root.classList.toggle('solo',index>=0);
    this.styles.forEach(({button},i)=>{
      button.hidden=index>=0 && i!==index;
      button.disabled=locked;
    });
    this.labelActions();
    this.resize();
  }
  labelActions() {
    this.styles.forEach(({button,label,info},i)=>{
      const action=button.disabled?'':this.index===i?'返回四款同步，':'放大';
      button.setAttribute('aria-label',action+label+' '+info.textContent);
    });
  }
  resize() {
    const dpr=Math.min(2,devicePixelRatio);
    const bg=this.background;
    // A collapsed embed has no viewport. Keep its last backing stores until
    // layout gives it space again, including while a composited frame is up.
    const w=bg.clientWidth,h=bg.clientHeight;
    this.visible=w>0 && h>0;
    if (!this.visible) return;
    const width=Math.ceil(w*dpr),height=Math.ceil(h*dpr);
    if(bg.width!==width || bg.height!==height || !this.hasBackground) {
      bg.width=width;
      bg.height=height;
      landscape(bg.getContext('2d'),width,height);
      this.hasBackground=true;
    }
    for (const item of this.styles) {
      const {button,canvas}=item;
      if (button.hidden) continue;
      const el=canvas.surface;
      // Cap the mesh resolution on very wide displays. PNG export renders afresh.
      const scale=Math.min(2.5,Math.max(1.5,devicePixelRatio),900/el.clientWidth);
      const x=Math.round(el.clientWidth*scale),y=Math.round(el.clientHeight*scale);
      if(el.width!==x || el.height!==y) {
        el.width=x;
        el.height=y;
        item.last={};
      }
    }
  }
  annotate(s) {
    const recording=s.success<0;
    const lengths=recording?[]:transitions(s);
    this.styles.forEach(({info},i)=>{
      info.textContent=recording?'周期 '+art.cycle(i)+' ms':'成功动画 '+lengths[i]+' ms';
    });
    this.labelActions();
  }
  draw(s,t,pull) {
    if (!this.visible) return;
    for (const [i,{button,canvas,last}] of this.styles.entries()) {
      if (!button.hidden) sampleFrame(canvas,i,s,t,pull,last);
    }
  }
  sheet(scene,scale=1,layout) {
    const cols=this.index>=0?1:layout>1?layout:this.root.clientWidth<680?2:4;
    return new FrameSheet(this.styles,scene,cols,scale);
  }
}

class FrameSheet {
  constructor(styles,scene,columns,scale) {
    this.scene=scene;
    this.cols=columns;
    this.items=styles.map((style,i)=>({...style,i})).filter(item=>!item.button.hidden);
    const single=columns===1;
    const cw=this.cw=single?1120:560, ch=this.ch=single?760:540;
    const rows=this.items.length/columns;
    const w=this.w=columns*cw+80,h=rows*ch+142;
    this.scale=scale;
    this.background=document.createElement('canvas');
    this.canvas=document.createElement('canvas');
    this.width=this.background.width=this.canvas.width=Math.round(w*scale);
    this.height=this.background.height=this.canvas.height=Math.round(h*scale);
    this.ctx=this.canvas.getContext('2d',{willReadFrequently:scale<1});
    const ctx=this.background.getContext('2d');
    ctx.scale(scale,scale);
    landscape(ctx,w,h);
    ctx.fillStyle='#fff';
    ctx.textBaseline='middle';
    ctx.font='600 34px system-ui, sans-serif';
    ctx.fillText('锁屏动画实验室',68,69);
    ctx.textAlign='center';
    for(const [j,{label,info}] of this.items.entries()) {
      const x=40+j%columns*cw,y=120+Math.floor(j/columns)*ch;
      ctx.fillStyle='#fff';
      ctx.font='600 32px system-ui, sans-serif';
      ctx.fillText(label,x+cw/2,y+ch-94);
      ctx.fillStyle='#dbe7ff';
      ctx.font='24px system-ui, sans-serif';
      ctx.fillText(info.textContent,x+cw/2,y+ch-42);
    }
    for(const item of this.items) {
      const layer=document.createElement('canvas');
      layer.width=Math.round(cw*scale);
      layer.height=Math.round((ch-128)*scale);
      item.drawing=new StudioCanvas(layer);
      item.last={};
    }
  }

  render=(t)=>{
    const {cols,cw,ch,ctx,scene,scale}=this;
    ctx.drawImage(this.background,0,0);
    ctx.save();
    ctx.scale(scale,scale);
    ctx.textBaseline='middle';
    ctx.textAlign='right';
    ctx.fillStyle='#fff';
    ctx.font='30px system-ui, sans-serif';
    const status=MotionStory.caption(scene,t,art.readyAfter());
    ctx.fillText(status+'   '+(t/1000).toFixed(3)+' s',this.w-68,69);
    ctx.restore();
    for(const [j,{i,drawing,last}] of this.items.entries()) {
      const x=40+j%cols*cw,y=120+Math.floor(j/cols)*ch;
      sampleFrame(drawing,i,scene,t,0,last);
      ctx.drawImage(drawing.surface,x*scale,y*scale);
    }
    return this.canvas;
  };

  frame=t=>{
    this.render(t);
    return new Uint32Array(this.ctx.getImageData(0,0,this.width,this.height).data.buffer);
  };
}
