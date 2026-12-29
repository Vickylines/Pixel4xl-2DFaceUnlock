function bindFilmReview(dialog,scan,signal,save,start,documentCopy,review) {
  const $=id=>document.getElementById('diff-'+id);
  const listen=(el,type,fn)=>el.addEventListener(type,fn,{signal});
  const set=(key,value)=>$(key).textContent=value;
  const text=id=>$(id).textContent;
  const {report,show}=scan;
  const {spans,points,stop,a,b,cells}=report;
  const {locate,counts,summarize}=MotionFilmDiff;
  const canvases=[$('a'),$('b'),$('map')];
  const gallery=dialog.querySelector('.diff-gallery');
  const panel=$('panel'),seek=$('seek');
  const number=n=>n.toLocaleString('en-US');
  const mode=film=>film.aligned?'对齐事件':'等间隔';
  const name=film=>mode(film)+' '+film.fps+' fps';
  const stamp=(film,n)=>{
    const f=film.frames[n];
    return '第 '+(n+1)+' 帧\n'+f.at+'–'+(f.at+f.ms)+' ms';
  };

  set('a-name','A　'+name(a));
  set('b-name','B　'+name(b));
  const rates=a.speed===b.speed?a.speed+' 倍速':'A '+a.speed+' 倍速，B '+b.speed+' 倍速';
  set('subtitle','动画时钟 '+stop+' ms　'+rates);
  if(a.difference>=0||b.difference>=0) set('subtitle',text('subtitle')+'。按文件中的时长比较共同区间。');

  let cell=review?.cell??(a.style<0?-1:0),position=0,time=0,summary,chart;
  let pending,running=false,last;
  const viewName=()=>cell<0?'四款同屏':art.label(a.style<0?cell:a.style);
  const options=a.style<0?[new Option('四款同屏','-1'),...cells.map((_,i)=>new Option(art.label(i),String(i)))]:[];
  panel.replaceChildren(...options);
  panel.hidden=a.style>=0;
  if(!panel.hidden) panel.value=cell;
  let magnify=review?.center!=null,from=0,until=stop;
  function updateZoom() {
    $('zoom').toggleAttribute('data-local',magnify);
    set('zoom',magnify?'查看全段':'放大时间轴');
  }
  updateZoom();

  function scale(center=time) {
    const width=magnify?Math.min(240,stop):stop;
    from=Math.min(Math.max(0,center-Math.floor(width/2)),stop-width);
    until=from+width;
    seek.min=from;
    seek.max=until-1;
    set('begin',from+' ms');
    set('end',until+' ms');
    chart=differenceChart($('bars'),report,cell,from,until);
  }

  // Only the last requested pair is allowed to update the visible surfaces.
  // Do not let rapid scrubs queue independent walks through the same movie.
  async function render(span) {
    if(last?.cell===cell && last.i===span.i && last.j===span.j && !running) return;
    pending={cell,i:span.i,j:span.j,span};
    if(running) return;
    running=true;
    $('png').disabled=true;
    gallery.setAttribute('aria-busy','true');
    try {
      while(!signal.aborted && pending) {
        const job=pending;
        await show(canvases,job.span,job.cell,()=>!signal.aborted&&pending===job);
        signal.throwIfAborted();
        if(job===pending) {
          last=job;
          pending=null;
        }
      }
      gallery.dataset.pair=[last.i+1,last.j+1,last.cell].join('/');
      $('png').disabled=false;
    } catch(error) {
      if(!signal.aborted) {
        set('error','所选画面解码失败，请重新打开动图。');
        $('error').hidden=false;
      }
    } finally {
      running=false;
      if(!signal.aborted) gallery.setAttribute('aria-busy','false');
    }
  }

  const events=points.map(point=>{
    const button=document.createElement('button');
    button.textContent=point.label;
    button.type='button';
    button.dataset.cue=point.key;
    listen(button,'click',()=>jump(point.at,true));
    return button;
  });
  $('events').replaceChildren(...events);

  function jump(ms,center=false) {
    time=ms;
    if(time<from||time>=until||(center&&magnify)) scale();
    position=locate(spans,ms);
    const span=spans[position];
    const {i,j,at,until:end,event}=span;
    const delta=counts(span,cell);
    const area=cells[0].w*cells[0].h*(cell<0?cells.length:1);
    const percent=(100*delta.changed/area).toFixed(2)+'%';
    set('time',ms+' ms');
    set('a-time',stamp(a,i));
    set('b-time',stamp(b,j));
    set('changed','差异 '+number(delta.changed)+' 像素\n'+percent);
    set('strong','≥ 16 级　'+number(delta.strong)+' 个');
    const point=points[event];
    const lead=point?point.label:'起始';
    const earlier=(name,frame)=>{
      if(!point||frame.at>=point.at) return '';
      const source=points[spans[locate(spans,frame.at)].event]?.label??'起始';
      return name+' 取自「'+source+'」。';
    };
    set('note',lead+'　'+at+'–'+end+' ms，共 '+(end-at)+' ms。'+
      earlier('A',a.frames[i])+earlier('B',b.frames[j]));
    for(const [k,button] of events.entries()) button.setAttribute('aria-pressed',String(k===event));
    $('prev').disabled=position===0;
    $('next').disabled=position===spans.length-1;
    seek.value=ms;
    seek.setAttribute('aria-valuetext',ms+' 毫秒，'+lead+'，A 第 '+(i+1)+' 帧，B 第 '+(j+1)+' 帧，'+delta.changed+' 像素不同');
    chart(ms,span);
    void render(span);
  }

  function refresh(center) {
    summary=summarize(spans,cell);
    const {shared,different}=MotionFilmDiff.common(report,cell);
    $('baseline').hidden=different===0;
    set('baseline',different?shared+' 个同时采样的时刻中，有 '+different+' 个画面也有差异。比较采样方式时，建议用同一浏览器导出两份动图。':'');
    scale(center);
    $('peak').disabled=summary.active===0;
    set('aggregate',viewName()+'　全段差异 '+number(summary.active)+' ms');
    jump(time);
  }

  listen(panel,'change',()=>{cell=Number(panel.value);refresh();});
  listen(seek,'input',()=>jump(Number(seek.value)));
  // Native range tracks reserve space for the thumb at both ends. Use
  // the full chart for pointer coordinates and the native control for
  // keyboard and assistive input. The last millisecond is inside the span.
  function point(event) {
    const box=seek.getBoundingClientRect();
    const fraction=(event.clientX-box.left)/box.width;
    jump(Math.max(from,Math.min(until-1,from+Math.floor(fraction*(until-from)))));
  }
  listen(seek,'pointerdown',event=>{
    if(!event.isPrimary||event.button!==0) return;
    event.preventDefault();
    seek.focus({preventScroll:true});
    seek.setPointerCapture(event.pointerId);
    point(event);
  });
  listen(seek,'pointermove',event=>{
    if(seek.hasPointerCapture(event.pointerId)) point(event);
  });
  const step=offset=>jump(spans[Math.max(0,Math.min(spans.length-1,position+offset))].at);
  listen($('prev'),'click',()=>step(-1));
  listen($('next'),'click',()=>step(1));
  listen($('peak'),'click',()=>jump(spans[summary.peak].at,true));
  listen($('zoom'),'click',()=>{
    magnify=!magnify;
    updateZoom();
    scale();
    jump(time);
  });
  listen(dialog,'keydown',event=>{
    if($('report').hidden||event.altKey||event.ctrlKey||event.metaKey||event.target===panel||event.target===seek) return;
    const action={ArrowLeft:()=>step(-1),ArrowRight:()=>step(1),Home:()=>jump(0),End:()=>jump(stop-1)}[event.key];
    if(action){event.preventDefault();action();}
  });
  listen($('csv'),'click',()=>{
    const data=MotionFilmDiff.csv(report,cell);
    save(new Blob([data],{type:'text/csv;charset=utf-8'}),'动图对照-'+viewName()+'.csv');
  });
  listen($('png'),'click',()=>{
    const mark=time;
    const card=comparisonCard(canvases,{
      heading:'动图采样对照　'+viewName(),time:text('time'),
      labels:['a-name','b-name','changed'].map(id=>text(id).replace('\n','　')),
      captions:['a-time','b-time','strong'].map(id=>text(id).replace('\n','　')),
      detail:text('note')+($('baseline').hidden?'':'同刻采样的画面也有差异。')+
        '　按动画时钟比较。青色为轻微变化，橙色为颜色通道相差至少 16 级。',
    });
    card.toBlob(blob=>save(blob,'动图对照-'+mark+'ms.png'));
  });
  const location=()=>({time,cell,center:magnify?Math.floor((from+until)/2):null});
  $('archive').disabled=false;
  set('archive','保存交互报告');
  listen($('archive'),'click',async ()=>{
    const selected=location();
    const html=documentCopy({
      scene:a.scene,time,view:a.style,playing:false,speed:a.speed,
      output:{fps:a.fps,aligned:a.aligned,columns:a.columns},review:selected,
    });
    $('archive').disabled=true;
    set('archive','正在打包');
    try {
      const blob=await MotionFilmArchive.pack(html,[a.file,b.file],signal);
      signal.throwIfAborted();
      save(blob,'采样对照-'+selected.time+'ms.html');
    } catch(error) {
      if(!signal.aborted) {
        set('error','打包中断，请重新打开两份原图。');
        $('error').hidden=false;
      }
    } finally {
      if(!signal.aborted) {
        $('archive').disabled=false;
        set('archive','保存交互报告');
      }
    }
  });
  time=Math.min(stop-1,review?.time??start);
  refresh(review?.center??time);
  return ()=>({review:location(),index:spans[position].i});
}
