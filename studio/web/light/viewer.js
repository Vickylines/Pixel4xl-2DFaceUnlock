(() => {
  const el=id=>document.getElementById(id);
  const {width,height,ticks,point,evaluate,inside,fit,surface}=LightMeter;
  const {gather,paint,state}=LightFrames;
  const {preview,backdrop,crop,time,pct,report,spreadsheet}=LightPictures;
  const {board,print,names}=LightPaper;
  const papers=[],artwork=[],choices=[];
  const bars=ticks.map(()=>{
    const bar=document.createElement('b');
    el('bars').append(bar);
    return bar;
  });
  let paper=0,style=3,target=3,at=1;
  const held=Object.assign(document.createElement('canvas'),{width:LightMeter.w,height:LightMeter.h});
  const heldInk=held.getContext('2d');
  let frames,wall,base,best,current;
  let fixed=false;
  const C=LightCrop;
  let generation=0,upload=0,run=0,drag=null;

  function sceneName() { return names[paper]||'本地图片'; }
  function isSuggested() {
    return current.p.x===best.p.x && current.p.y===best.p.y && current.plane?.z===best.plane?.z;
  }
  function label() {
    return (isSuggested()?'推荐':'自选')+(current.plane?'取景':'位置');
  }
  function updateLabels() {
    el('paper-name').textContent=sceneName();
    el('label-a').textContent=fixed?'原图':'原位置';
    el('crop').setAttribute('aria-pressed',String(fixed));
    el('place').setAttribute('aria-pressed',String(!fixed));
    el('scale-label').hidden=!fixed;
    artwork.forEach((b,i)=>b.setAttribute('aria-pressed',String(paper===i)));
    choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(style===i)));
  }
  function ready(on) {
    el('analysis').setAttribute('aria-busy',String(!on));
    for(const id of ['export','play','detail','scrub','weak','auto','x','y','scale','wallpaper']) el(id).disabled=!on;
  }
  function right(icon) {
    const out=el('b');
    if(current.plane) backdrop(null,paper,out,current);
    preview(out,current.plane?null:wall,icon,current.plane?base.p:current.p);
  }
  function draw(ms,hold=false) {
    const icon=paint(style,ms);
    if(hold) {
      heldInk.clearRect(0,0,held.width,held.height);
      heldInk.drawImage(icon,0,0);
    }
    preview(el('a'),wall,icon,base.p);
    right(icon);
    el('state').textContent=state(ms);
    el('tick').textContent=time(ms);
  }
  function cursor(i) {
    bars[at].classList.remove('current');at=i;
    bars[i].classList.add('current');
    el('scrub').value=i;
    el('scrub').setAttribute('aria-valuetext',time(ticks[i])+'，'+state(ticks[i])+
      '，原位 '+pct(base.rows[i].rate)+'，调整后 '+pct(current.rows[i].rate));
  }
  function show(i) {
    cursor(i);
    draw(ticks[i],true);
    el('score-a').textContent=pct(base.rows[i].rate);
    el('score-b').textContent=pct(current.rows[i].rate);
  }
  function number(id,n) {
    el(id).textContent=pct(n).slice(0,-1);
    const sign=document.createElement('small');sign.textContent='%';el(id).append(sign);
  }
  function stats(start=false) {
    const plane=current.plane;
    const {x,y}=plane?C.position(current.p):current.p;
    const {dx,dy}=plane?C.range(plane.z):{};
    const bounds=plane?{left:-dx,right:dx,top:-dy,bottom:dy}:LightMeter.bounds;
    for(const [name,min,max,value] of [['x',bounds.left,bounds.right,x],['y',bounds.top,bounds.bottom,y]]) {
      const input=el(name);
      input.min=min;input.max=max;input.value=value;
      input.disabled=min===max;
    }
    if(plane) el('scale').value=plane.z;
    el('coords').textContent=(plane?'偏移　':'位置　')+'X '+x+'　Y '+y;
    el('label-b').textContent=label();
    if(start) number('baseline',base.min);
    number('minimum',current.min);
    const mean=pct(current.mean);
    el('summary').textContent=(current.min===1?'43 帧轮廓全部达标':label()+'在 '+time(ticks[current.low])+' 最低')+
      '，43 帧平均 '+mean+'。';
    bars.forEach((bar,i)=>{
      if(start) bar.style.setProperty('--before',pct(base.rows[i].rate));
      bar.style.setProperty('--after',pct(current.rows[i].rate));
    });
  }
  function halt() {
    if(!run) return;
    cancelAnimationFrame(run);run=0;
    el('play').setAttribute('aria-label','播放动画');
    el('play').querySelector('path').setAttribute('d','M6 4v16l14-8z');
    show(at);
  }
  const compact=matchMedia('(max-width:785px)');
  const pair=document.querySelector('.pair');
  function dock() {
    (compact.matches?pair:el('analysis')).append(el('transport'));
  }
  compact.addEventListener('change',dock);
  dock();
  function play() {
    if(run) return halt();
    if(compact.matches && pair.offsetHeight<=innerHeight)
      pair.scrollIntoView({block:'nearest',behavior:'instant'});
    const start=performance.now(),duration=ticks.at(-1);
    el('play').setAttribute('aria-label','暂停动画');
    el('play').querySelector('path').setAttribute('d','M6 4h4v16H6zM14 4h4v16h-4z');
    el('score-a').textContent=el('score-b').textContent='播放中';
    function advance(now) {
      const ms=Math.max(0,Math.round(now-start));
      if(ms>=duration) {cursor(ticks.length-1);halt();return;}
      const index=ticks.findIndex(t=>t>=ms);
      const nearest=index>0 && ms-ticks[index-1]<ticks[index]-ms?index-1:index;
      if(nearest!==at) cursor(nearest);
      draw(ms);
      run=requestAnimationFrame(advance);
    }
    run=requestAnimationFrame(advance);
  }
  async function compare() {
    halt();drag=null;
    const job=++generation;
    updateLabels();
    ready(false);
    el('notice').textContent=fixed?'正在比较 912 种取景…':'正在比较 495 个落点…';
    const sample=papers[paper];
    wall=backdrop(sample.sheet,paper);
    for(const id of ['a','b']) el(id).getContext('2d').drawImage(wall,0,0);
    const samples=await gather(style);
    if(job!==generation) return;
    frames=samples;
    if(fixed) {
      const result=await C.search(sample.sheet,frames,target,()=>job===generation);
      if(job!==generation) return;
      base=evaluate(sample.map,frames,LightMeter.origin,target);
      best=result.best;
    } else ({base,best}=fit(sample.map,frames,target));
    current=best;
    ready(true);
    stats(true);
    show(base.low);
    el('notice').textContent=fixed?'图形固定。放大后可拖动右侧壁纸调整取景。':'右图可拖动。两图上方显示当前帧达标率。';
  }
  function adjust(p,plane=current.plane) {
    halt();
    if(plane) {
      const {dx,dy}=C.range(plane.z);
      const q={x:C.center.x+Math.min(dx,Math.max(-dx,Math.round(p.x))),
        y:C.center.y+Math.min(dy,Math.max(-dy,Math.round(p.y)))};
      current=C.measure(plane,q,frames,target);
    } else current=evaluate(papers[paper].map,frames,p,target);
    // Moving the crop changes neither the source image nor the icon.
    stats();right(held);cursor(at);
    el('score-b').textContent=pct(current.rows[at].rate);
  }
  function spotlight() {
    halt();
    const frame=frames[at],mark=el('mark').checked;
    el('lens-time').textContent=art.label(style)+'　'+time(ticks[at]);
    for(const [id,result,name] of [['a',base,'原位'],['b',current,label()]]) {
      crop(el('big-'+id),frame,result.plane?.map||papers[paper].map,el(id),
        result.plane?base.p:result.p,target,mark,result.p);
      const {pass,total,rate}=result.rows[at];
      el('counts-'+id).textContent=name+'　'+pass+' / '+total+' 点达标　'+pct(rate);
    }
    const data=inside(frame,target);
    el('interior').textContent=data.total
      ?'图案与深色底板之间有 '+data.total+' 条采样线，其中 '+data.pass+' 条达到 '+target+' ∶ 1。移动底板时两者一起移动。'
      :'这一帧只比较轮廓与壁纸。';
  }
  function showDialog(id) {
    const d=el(id);d.showModal();d.scrollTop=0;
  }

  async function loadFile(file) {
    if(!file) return;
    halt();
    const job=++upload;
    const img=new Image(),url=URL.createObjectURL(file);
    img.src=url;
    try {
      await img.decode();
      if(job!==upload) return;
      const sheet=board(),g=sheet.getContext('2d');
      g.fillStyle='#101722';g.fillRect(0,0,width,height);
      const z=Math.max(width/img.naturalWidth,height/img.naturalHeight);
      const w=img.naturalWidth*z,h=img.naturalHeight*z;
      g.drawImage(img,(width-w)/2,(height-h)/2,w,h);
      papers[3]={sheet,map:surface(g.getImageData(0,0,width,height).data)};
      paper=3;compare();
    } catch {
      if(job===upload) el('notice').textContent='图片读取失败，请选择 PNG、JPEG、WebP 或 AVIF 图片。';
    } finally { URL.revokeObjectURL(url); }
  }

  el('target').onchange=()=>{target=Number(el('target').value);compare();};
  el('play').onclick=play;
  el('scrub').oninput=e=>{const i=Number(e.target.value);halt();show(i);};
  el('weak').onclick=()=>{halt();show(current.low);};
  el('auto').onclick=()=>{halt();current=best;stats();show(at);};
  el('place').onclick=()=>{fixed=false;compare();};
  el('crop').onclick=()=>{fixed=true;compare();};
  el('scale').onchange=e=>{
    const plane=C.plane(papers[paper].sheet,Number(e.target.value));
    adjust(C.position(current.p),plane);
  };
  for(const axis of ['x','y']) el(axis).oninput=e=>
    adjust({...(fixed?C.position(current.p):current.p),[axis]:Number(e.target.value)});
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) halt(); });
  const move=el('move');
  function reposition(e) {
    const rect=move.getBoundingClientRect();
    const x=(e.clientX-rect.left)*width/rect.width;
    const y=(e.clientY-rect.top)*height/rect.height;
    if(fixed) adjust({x:drag.dx-x,y:drag.dy-y});
    else adjust(point(x-drag.dx,y-drag.dy));
  }
  // Only the preview accepts a pan. Consume the native touch move here so
  // the WebView does not treat the next button tap as a way to stop a fling.
  move.addEventListener('touchmove',event=>{
    if(drag && event.cancelable) event.preventDefault();
  },{passive:false});
  move.onpointerdown=e=>{
    if(el('x').disabled||e.button!==0||!e.isPrimary) return;
    move.setPointerCapture(e.pointerId);
    const rect=move.getBoundingClientRect();
    if(fixed) {
      const p=C.position(current.p);
      drag={id:e.pointerId,dx:(e.clientX-rect.left)*width/rect.width+p.x,
        dy:(e.clientY-rect.top)*height/rect.height+p.y};
      return;
    }
    const dx=(e.clientX-rect.left)*width/rect.width-current.p.x;
    const dy=(e.clientY-rect.top)*height/rect.height-current.p.y;
    const hold=Math.abs(dx)<120 && Math.abs(dy)<108;
    drag={id:e.pointerId,dx:hold?dx:0,dy:hold?dy:0};
    reposition(e);
  };
  move.onpointermove=e=>{if(drag?.id===e.pointerId) reposition(e);};
  move.onlostpointercapture=()=>{drag=null;};
  el('explain').onclick=()=>{halt();showDialog('method');};
  el('detail').onclick=()=>{spotlight();showDialog('lens');};
  el('mark').onchange=spotlight;
  el('credits').onclick=()=>{
    el('notices').hidden=!el('notices').hidden;
    el('credits').textContent=el('notices').hidden?'查看许可':'收起许可';
  };
  for(const b of document.querySelectorAll('.close')) b.onclick=()=>b.closest('dialog').close();
  el('wallpaper').onclick=()=>{
    const sheet=current.plane?C.sample(current.plane,current.p):papers[paper].sheet;
    LightPictures.savePaper(sheet,sceneName());
  };
  el('export').onclick=()=>{
    halt();
    report(el('a'),el('b'),art.label(style),sceneName(),target,base,current,at,label());
  };
  el('csv').onclick=()=>spreadsheet(frames,art.label(style),sceneName(),target,base,current);
  el('import').onclick=()=>el('file').click();
  el('file').onchange=e=>{loadFile(e.target.files[0]);e.target.value='';};
  document.addEventListener('dragover',e=>{
    if(e.dataTransfer.types.includes('Files'))e.preventDefault();
  });
  document.addEventListener('drop',e=>{
    if(!e.dataTransfer.files.length) return;
    e.preventDefault();
    if(!document.querySelector('dialog[open]')) loadFile(e.dataTransfer.files[0]);
  });
  async function init() {
    await document.fonts.load('500 17px StudioHint','上滑重试');
    for(let i=0;i<4;i++) {
      const button=document.createElement('button');
      button.textContent=art.label(i);
      button.onclick=()=>{style=i;compare();};
      el('styles').append(button);
      choices.push(button);
    }
    for(const [i,name] of names.entries()) {
      const button=document.createElement('button');
      button.setAttribute('aria-label',name);
      button.innerHTML='<svg class="tick" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';
      const sample=print(i);
      papers.push(sample);button.prepend(sample.sheet);
      button.onclick=()=>{upload++;paper=i;compare();};
      el('import').before(button);
      artwork.push(button);
    }
    await compare();
  }
  init();
})();
