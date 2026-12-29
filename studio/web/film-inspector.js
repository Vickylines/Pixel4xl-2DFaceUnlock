function filmInspector(ready,save,documentCopy) {
  const dialog=document.getElementById('film');
  const compare=filmComparison(ready,save,documentCopy);
  let active;
  const $=key=>document.getElementById('film-'+key);
  const screen=$('screen'),bars=$('bars'),seek=$('seek');
  const set=(key,value)=>$(key).textContent=value;
  const pressed=(element,on)=>element.setAttribute('aria-pressed',String(on));
  const shown=n=>n.toLocaleString('en-US');
  const clock=ms=>ms+' ms';
  const clip=(n,max)=>Math.max(0,Math.min(max,n));
  $('exit').onclick=()=>dialog.close();

  function watch(film,signal,other,review,refresh) {
    const {poster,frames,width,height,events,elapsed,speed,fps,aligned,difference}=film;
    const paint=filmPainter(film,signal);
    screen.width=width;
    screen.height=height;
    seek.max=frames.length;
    const largest=frames.reduce((best,frame,i)=>i>0&&frame.length>frames[best].length?i:best,1);
    let index=0,delta=false,drawing=false,request,selection;
    const style=aligned?'对齐事件':'等间隔';
    set('format',width+' × '+height+'　'+frames.length+' 帧　'+fps+' fps　'+style+'　'+speed+' 倍速');
    set('result',difference<0?'文件中的每一帧都与采样计划一致。动画时钟 '+clock(elapsed)+'，播放 '+clock(elapsed/speed)+'。':
      '第 '+(difference+1)+' 帧起，文件时长与采样计划出现差异。此处显示文件中的时长。');
    $('result').toggleAttribute('data-change',difference>=0);
    let pair=other?{other,review,origin:review?'已打开报告中的两份原图。':undefined}:null;
    $('compare').textContent='对照另一种采样';
    $('compare').onclick=()=>{
      const at=selection?.at??(index<0?poster:frames[index]).at;
      if(pair && (pair.index!==index||selection)) pair.review={...pair.review,time:at};
      openPair(at);
    };
    $('csv').onclick=()=>save(new Blob([MotionFilm.csv(film)],{type:'text/csv;charset=utf-8'}),'动图帧表-'+fps+'fps.csv');

    // A new seek supersedes the one still decoding. Only a single painter
    // owns the rolling canvas, even when a pointer crosses many frames.
    async function draw() {
      request={index,delta};
      if(drawing) return;
      drawing=true;
      screen.setAttribute('aria-busy','true');
      $('save').disabled=true;
      $('area').hidden=true;
      try {
        while(request) {
          const item=request;
          await paint(screen,item.index,item.delta,()=>request===item);
          signal.throwIfAborted();
          if(request===item) request=null;
        }
        const item=index<0?poster:frames[index];
        screen.parentElement.toggleAttribute('data-delta',delta);
        screen.setAttribute('aria-label',(index<0?'动图封面':'第 '+(index+1)+' 帧')+(delta?'的更新内容':'的完整画面'));
        if(delta) {
          Object.assign($('area').style,{left:item.x/width*100+'%',top:item.y/height*100+'%',
            width:item.w/width*100+'%',height:item.h/height*100+'%'});
          $('area').hidden=false;
        }
        screen.dataset.frame=String(index+1);
        $('save').disabled=false;
      } catch(error) {
        if(!signal.aborted) {
          $('state').hidden=false;
          set('state','无法读取所选帧的压缩图像，请检查原文件。');
        }
      } finally {
        drawing=false;
        if(!signal.aborted) screen.setAttribute('aria-busy','false');
      }
    }

    const span=frames.reduce((n,f)=>Math.max(n,f.length),0);
    bars.width=Math.max(840,frames.length*2);
    bars.height=102;
    const path=bars.getContext('2d'),unit=bars.width/frames.length;
    function chart() {
      path.clearRect(0,0,bars.width,bars.height);
      for(const [i,frame] of frames.entries()) {
        const column=Math.round(Math.sqrt(frame.length/span)*94);
        path.fillStyle=i===index?'#91e8d0':'#6386aa';
        path.fillRect(i*unit,102-column,unit-1,column);
      }
      if(index>=0) {
        path.fillStyle='#91e8d0';
        path.fillRect((index+.5)*unit-2,0,4,bars.height);
      }
    }

    const jump=event=>event.match.count?event.match.index:Math.max(0,event.match.before);
    const points=events.map(event=>{
      const button=document.createElement('button');
      button.textContent=event.label;
      button.dataset.cueName=event.key;
      button.onclick=()=>choose(jump(event),event);
      return button;
    });
    $('events').replaceChildren(...points);

    function choose(next,event) {
      index=next;
      if(index===-1) delta=false;
      const frame=index<0?poster:frames[index];
      const {x,y,w,h,ms,at,length}=frame;
      selection=event;
      for(const [i,button] of points.entries()) pressed(button,events[i]===event);
      let note;
      if(index===-1) note='封面单独存放。它取自动画的 '+clock(at)+'，播放从第 1 帧开始。';
      else if(event) {
        const {label,at,match}=event;
        const first=label+'从 '+clock(at)+' 开始。';
        if(match.count) note=first+(match.delay?'首帧晚 '+clock(match.delay):'起点命中')+'，共 '+match.count+' 帧。';
        else note=first+'取样跨过了这段。'+(match.after>=0?
          '前后帧为 '+clock(frame.at)+' 和 '+clock(frames[match.after].at)+'。':'文件已到末帧。');
      } else {
        note='柱高按压缩图像字节数的平方根显示。'+(index===largest?'这是第 1 帧之后数据量最大的一帧。':'用方向键逐帧查看。');
      }
      set('event',note);
      set('current',index<0?'独立封面':'第 '+(index+1)+' / '+frames.length+' 帧');
      set('hold',index<0?clock(at):at+' 至 '+clock(at+ms)+'，共 '+clock(ms));
      set('duration',index<0?'单张静态图':speed+' 倍速，'+clock(ms/speed));
      set('box','('+x+', '+y+')　'+w+' × '+h);
      set('bytes',shown(length)+' 字节');
      seek.value=Math.max(0,index)+1;
      seek.setAttribute('aria-valuetext',$('current').textContent+'，'+clock(at));
      $('earlier').disabled=index<=0;
      $('later').disabled=index===frames.length-1;
      $('patch').disabled=index<0;
      pressed($('cover'),index===-1);
      pressed($('full'),!delta);
      pressed($('patch'),delta);
      chart();
      draw();
    }
    const move=to=>choose(clip(to,frames.length-1));
    const openRefresh=refreshViewer(film,signal,save,documentCopy,move);
    $('refresh').onclick=()=>openRefresh(index,selection);
    $('cover').onclick=()=>choose(-1);
    $('earlier').onclick=()=>move(index-1);
    $('later').onclick=()=>move(index+1);
    $('peak').onclick=()=>choose(largest);
    $('full').onclick=()=>{delta=false;choose(index,selection);};
    $('patch').onclick=()=>{delta=true;choose(index,selection);};
    seek.oninput=()=>move(Number(seek.value)-1);
    dialog.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey) return;
      const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:frames.length-1}[e.key];
      if(target!==undefined) {
        e.preventDefault();
        move(target);
      }
    };
    $('save').onclick=()=>{
      const label=index<0?'封面':'第'+(index+1)+'帧'+(delta?'-更新区域':'');
      screen.toBlob(image=>save(image,'动图-'+label+'.png'));
    };
    const start=events.find(e=>e.keys.includes('retry'))??events[0];
    function openPair(at) {
      compare(film,at,pair,current=>{
        if(signal.aborted) return;
        if(current) {
          pair=current;
          $('compare').textContent='继续对照';
          choose(pair.index);
        } else if(!screen.dataset.frame) {
          pair=null;
          choose(jump(start),start);
        }
      });
    }
    // A shared review opens straight into the two-file view. Decode the
    // large sheet only if the reader returns to the single-file inspector.
    if(other) openPair(start.at);
    else if(refresh) {
      const event=events[refresh.subject];
      choose(event?jump(event):refresh.frame,event);
      openRefresh(index,selection,refresh);
    } else choose(jump(start),start);
  }

  return async function inspect(file,done=()=>{},other,review,refresh) {
    active?.abort();
    const session=active=new AbortController();
    const {signal}=session;
    $('state').hidden=false;
    $('bench').hidden=true;
    set('format','');
    set('state','正在读取帧时长和更新区域');
    dialog.onclose=()=>{
      if(dialog.open) return;
      session.abort();
      active=null;
      dialog.onclose=dialog.onkeydown=seek.oninput=null;
      for(const key of ['cover','earlier','later','peak','full','patch','save','csv','compare','refresh']) $(key).onclick=null;
      $('events').replaceChildren();
      screen.width=bars.width=0;
      delete screen.dataset.frame;
      done();
    };
    dialog.showModal();
    dialog.scrollTop=0;
    try {
      const film=await MotionFilm.open(file,ready,signal);
      signal.throwIfAborted();
      $('state').hidden=true;
      $('bench').hidden=false;
      watch(film,signal,other,review,refresh);
    } catch(error) {
      if(!signal.aborted) set('state',error.message);
    }
  };
}
