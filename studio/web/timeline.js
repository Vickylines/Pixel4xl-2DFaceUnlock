class Timeline {
  constructor(root,ready,edit) {
    this.root=root;
    this.seek=root.querySelector('#seek');
    this.ready=ready;
    this.nodes={};
    this.palette={scan:'#96b7eb',failure:'#ffa79e',retry:'#b9b4ff',success:'#86e5c6'};
    this.strip=root.querySelector('#strip');
    this.cues=root.querySelector('#cues');
    for(const key of MotionStory.keys) this.add(key,edit);
  }

  add(key,edit) {
    const line=document.createElement('div');
    const name=MotionStory.names[key];
    line.className='cue';
    line.style.setProperty('--tint',this.palette[key]);
    line.innerHTML='<button role="slider" aria-label="'+name+'时刻">'+name+'<span></span></button>';
    const button=line.querySelector('button');
    let grip;
    button.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return;
      grip={id:e.pointerId,x:e.clientX,ms:this.scene[key],scale:this.scene.end};
      button.setPointerCapture(e.pointerId);
      edit(key,grip.ms);
    };
    button.onpointermove=e=>{
      if (grip?.id!==e.pointerId) return;
      const fraction=grip.ms/grip.scale+(e.clientX-grip.x)/this.root.clientWidth;
      edit(key,MotionStory.dragAt(this.scene,key,fraction));
    };
    button.onlostpointercapture=()=>{ grip=null; };
    button.onkeydown=e=>{
      const [lo,hi]=MotionStory.bounds(this.scene,key,this.ready);
      const delta=e.shiftKey?100:10,t=this.scene[key];
      const value={Home:lo,End:hi,ArrowLeft:t-delta,ArrowRight:t+delta,
        ArrowDown:t-delta,ArrowUp:t+delta,PageUp:t+500,PageDown:t-500}[e.key];
      if (value===undefined) return;
      e.preventDefault();
      edit(key,value);
    };
    this.cues.append(line);
    this.nodes[key]={line,button,label:line.querySelector('span')};
  }

  ruler(end) {
    const marks=this.root.querySelector('#marks');
    marks.replaceChildren();
    const count=this.root.clientWidth<520?4:10;
    const step=[250,500,1000,2000,3000,5000,10000].find(n=>n*count>=end);
    for(let t=0;t<=end;t+=step/5) {
      const tick=document.createElement('i');
      tick.style.left=t*100/end+'%';
      marks.append(tick);
      if(t%step!==0) continue;
      const label=document.createElement('em');
      label.textContent=t/1000+'s';
      label.style.left=tick.style.left;
      marks.append(label);
    }
  }

  layout(scene) {
    const {keys,bounds,clamp}=MotionStory;
    const w=this.root.clientWidth;
    if(this.scene?.end!==scene.end || this.width!==w) this.ruler(scene.end);
    this.scene=scene;
    this.width=w;
    this.seek.max=scene.end;
    this.seek.disabled=scene.success<0;
    this.cues.hidden=this.seek.disabled;
    const active=keys.filter(k=>scene[k]>=0);
    this.strip.replaceChildren();
    const sections=['scan',...active];
    sections.forEach((key,i)=>{
      const start=i?scene[key]:0, stop=i===active.length?scene.end:scene[active[i]];
      const bar=document.createElement('i');
      bar.style.background=this.palette[key];
      bar.style.width=(stop-start)*100/scene.end+'%';
      this.strip.append(bar);
    });
    if(this.cues.hidden) return;

    for (const key of keys) {
      const {line,button,label}=this.nodes[key],t=scene[key];
      line.hidden=t<0;
      if (line.hidden) continue;
      const [lo,hi]=bounds(scene,key,this.ready);
      button.setAttribute('aria-valuemin',lo);
      button.setAttribute('aria-valuemax',hi);
      button.setAttribute('aria-valuenow',t);
      button.setAttribute('aria-valuetext',t+' 毫秒');
      label.textContent=(t/1000).toFixed(3)+'s';
    }
    // Place labels in chronological order. Leader lines retain exact times,
    // even when the retry and success events share a timestamp.
    const items=active.map(key=>({...this.nodes[key],
      center:w*scene[key]/scene.end,width:this.nodes[key].button.offsetWidth}));
    let edge=0;
    for (const item of items) {
      item.x=Math.max(edge,item.center-item.width/2);
      edge=item.x+item.width+5;
    }
    edge=w;
    for (const item of items.reverse()) {
      const {line,width,center}=item;
      item.x=Math.min(item.x,edge-width);
      line.style.left=center+'px';
      line.style.setProperty('--label',item.x-center-1+'px');
      const dx=clamp(center,item.x+10,item.x+width-10)-center;
      line.style.setProperty('--tilt',Math.atan2(dx,this.root.clientWidth>625?19:12)+'rad');
      edge=item.x-5;
    }
  }

  playhead(t) {
    this.seek.value=t;
    this.root.style.setProperty('--at',t*100/this.scene.end+'%');
    this.seek.setAttribute('aria-valuetext',(t/1000).toFixed(3)+' 秒');
  }
}
