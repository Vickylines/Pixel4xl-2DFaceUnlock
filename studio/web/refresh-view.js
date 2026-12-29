// Opening a saved file can put several dialogs in a single browser close
// group. Escape should return to the preceding screen, one key at a time.
function onFilmExit(dialog,listen,finish) {
  // Free the drawing surfaces before a new dialog can reuse them.
  listen(dialog,'keydown',event=>{
    if(event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;
    event.preventDefault();
    if(!event.repeat)finish();
  });
  listen(dialog,'cancel',event=>{
    event.preventDefault();
    finish();
  });
  listen(dialog,'close',()=>{if(!dialog.open)finish();});
}

function refreshViewer(film,parent,save,documentCopy,back) {
  const dialog=document.getElementById('refresh');
  const $=id=>document.getElementById('refresh-'+id);
  const {period,frequencies,fastest,schedule,bounds,nearby,phaseAt,cycleHits,count,exposure,csv}=MotionRefresh;
  // Identical text writes are still announcements in the live region.
  // Moving between two refresh instants often keeps every result intact.
  function put(node,value) {
    if(node.textContent!==value) node.textContent=value;
  }
  const text=(key,value)=>put($(key),value);
  const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on));
  const label=(el,value)=>el.setAttribute('aria-label',value);
  const ms=value=>Number(value.toFixed(3))+' ms';
  const percent=value=>Number((value*100/period).toFixed(2))+'%';
  const screen=$('frame'),strip=$('strip'),chart=$('chart');
  const rate=$('rate'),subject=$('subject'),phase=$('phase');
  const frameName=i=>'第 '+(i+1)+' 帧';

  let finishPrevious;
  return function open(at,selected,original={}) {
    finishPrevious?.();
    const session=new AbortController();
    const {signal}=session;
    const listen=(el,key,fn)=>el.addEventListener(key,fn,{signal});
    const paint=filmPainter(film,signal);
    let plan,row,title,regions,items,position,rendering=false,requested;
    let initial=original.initial??0,loop=original.loop??0,hz=original.hz??60;
    const pinned=original.frame??Math.max(at,0);
    rate.value=original.speed??film.speed;
    phase.value=initial;
    subject.replaceChildren(...film.events.map(({label},i)=>new Option(label,i)),new Option(frameName(pinned),-1));
    subject.value=original.subject??film.events.indexOf(selected);
    screen.width=film.width;
    screen.height=film.height;
    strip.replaceChildren();
    chart.replaceChildren();
    $('error').hidden=true;
    $('notes').open=false;
    $('share').disabled=false;
    text('share','保存模拟');
    text('info','固定刷新模拟，原文件 '+film.fps+' fps，'+film.speed+' 倍速');
    const finish=()=>{
      finishPrevious=undefined;
      session.abort();
      screen.width=screen.height=0;
      delete screen.dataset.frame;
      if(dialog.open) dialog.close();
    };
    finishPrevious=finish;
    parent.addEventListener('abort',finish,{once:true,signal});
    onFilmExit(dialog,listen,finish);
    listen($('exit'),'click',finish);
    listen($('back'),'click',()=>{
      const index=items[position].index;
      finish();
      back(index);
    });

    // One decoder owns the rolling canvas. Scrubbing can skip intermediate
    // requests, including several refreshes of the very same frame.
    async function picture(index) {
      requested=index;
      if(rendering||+screen.dataset.frame===index+1)return;
      rendering=true;
      screen.setAttribute('aria-busy','true');
      try {
        while(+screen.dataset.frame!==requested+1) {
          const current=requested;
          await paint(screen,current,false,()=>current===requested);
          signal.throwIfAborted();
          if(current===requested) screen.dataset.frame=current+1;
        }
      } catch(error) {
        if(!signal.aborted) {
          text('error','读取画面时出错，请重新打开这份动图。');
          $('error').hidden=false;
        }
      } finally {
        if(!signal.aborted) screen.setAttribute('aria-busy','false');
        rendering=false;
      }
    }

    function describe(index) {
      const state=plan.events.find(e=>e.first>=0&&e.first<=index&&e.last>=index);
      return frameName(index)+'，'+(state?.label??'开始');
    }
    function select(i) {
      position=i;
      const current=items[i];
      for(const [j,button] of [...strip.children].entries()) pressed(button,i===j);
      const name=describe(current.index),time='本轮第 '+(current.slot+1)+' 次刷新，'+ms(current.ms);
      text('picture',name);
      text('time',time);
      label(screen,name+'。'+time);
      void picture(current.index);
    }
    function slot(i) {
      const button=document.createElement('button');
      button.append(document.createElement('span'),document.createElement('b'));
      listen(button,'click',()=>select(i));
      return button;
    }
    function update(selectedSlot) {
      const current=phaseAt(plan,initial,loop);
      const hits=count(row,current);
      const seen=cycleHits(plan,row,initial);
      items=nearby(plan,row,current);
      let focus=items.findIndex(item=>item.slot===selectedSlot);
      if(focus<0) focus=items.findIndex(item=>item.tick>=row.from);
      if(focus<0) focus=items.length-1;
      const wait=ms(initial/(2*hz));
      text('shift',wait);
      phase.setAttribute('aria-valuetext',wait+'，占刷新周期的 '+percent(initial));
      text('loop','第 '+(loop+1)+' / '+plan.loops+' 轮');
      text('cycle',plan.loops===1?'每轮刷新位置相同':plan.loops+' 轮里有 '+seen+' 轮看到目标');
      $('before').disabled=$('after').disabled=plan.loops===1;
      if(strip.children.length!==items.length) strip.replaceChildren(...items.map((_,i)=>slot(i)));
      for(const [i,item] of items.entries()) {
        const button=strip.children[i];
        put(button.firstChild,'#'+(item.slot+1));
        put(button.lastChild,frameName(item.index));
        button.toggleAttribute('data-hit',item.hit);
        label(button,'#'+(item.slot+1)+' '+describe(item.index)+'，本轮刷新时刻 '+ms(item.ms));
      }
      text('status',row.first<0?'动图缺帧，采样跨过了「'+title+'」'
        :hits?'本轮有 '+hits+' 次刷新取到「'+title+'」':'本轮错过了「'+title+'」');
      $('status').toggleAttribute('data-gap',!hits);
      text('tally','本轮显示 '+plan.visible.values[current]+' / '+film.frames.length+' 帧。'+
         (row.first<0?'回到导出设置，试用「对齐事件」。':'点上面的刷新编号查看对应画面。'));
      text('jump',hits?'查看错过的情况':'看一次命中');
      if(items.length) select(focus);
      $('back').disabled=!items.length;
    }
    function cycle(value,selectedSlot) {
      loop=(value+plan.loops)%plan.loops;
      // The slider always describes the first playback. Move the track
      // beneath it as successive loops shift the file against the display.
      const shift=loop*plan.length;
      regions=exposure({from:row.from+shift,to:row.to+shift});
      const gaps=regions.filter(s=>!s.hit).map(({from,to})=>{
        const part=document.createElement('span');
        part.style.left=percent(from);
        part.style.width=percent(to-from);
        return part;
      });
      $('track').replaceChildren(...gaps);
      $('jump').hidden=regions.length===1;
      update(selectedSlot);
    }
    function choose(selectedSlot) {
      const speed=+rate.value;
      for(const [i,frequency] of frequencies.entries()) {
        const model=schedule(film,frequency,speed);
        const target=+subject.value<0?model.frames[pinned]:model.events[+subject.value];
        const {min,max,covered}=bounds(target);
        const ratio=percent(covered);
        const range=min===max?min+' 次':min+'–'+max+' 次';
        const button=chart.children[i];
        button.firstChild.textContent=ratio;
        button.lastChild.textContent=range;
        button.style.setProperty('--seen',ratio);
        button.toggleAttribute('data-empty',target.first<0);
        pressed(button,frequency===hz);
        if(frequency===hz) {
          plan=model;
          row=target;
        }
      }
      title=row.label??frameName(pinned);
      const start=film.frames[row.first];
      const originalMs=(row.to-row.from)/plan.scale;
      const which=row.first===row.last?frameName(row.first):'第 '+(row.first+1)+'–'+(row.last+1)+' 帧';
      text('window',start?which+'，原长 '+ms(originalMs):'原动图跳过此段');
      text('duration','试播 '+ms(originalMs/speed));
      const best=fastest(originalMs,hz);
      $('advice').hidden=!originalMs;
      $('adjust').hidden=!best||speed<=best;
      $('adjust').value=best;
      text('tip',best?hz+' Hz 下，各起点都能看到的最快档为 '+best+'×。':
        hz+' Hz 下，最慢档也可能错过这段画面。');
      if(best) text('adjust','用 '+best+'×');
      text('export','另存 '+speed+'× 动图');
      cycle(loop,selectedSlot);
    }

    for(const frequency of frequencies) {
      const button=document.createElement('button');
      const heading=document.createElement('span');
      heading.textContent=frequency+' Hz';
      button.append(document.createElement('strong'),' ',heading,' ',document.createElement('small'));
      button.setAttribute('aria-describedby','refresh-legend');
      listen(button,'click',()=>{hz=frequency;loop=0;choose();});
      chart.append(button);
    }
    listen(rate,'change',()=>{loop=0;choose();});
    listen(subject,'change',()=>choose());
    listen($('adjust'),'click',()=>{
      rate.value=$('adjust').value;
      rate.focus({preventScroll:true});
      loop=0;
      choose();
    });
    listen($('export'),'click',()=>save(film.atRate(plan.speed),'屏幕取帧-'+plan.speed+'x.png'));
    listen(phase,'input',()=>{initial=+phase.value;update();});
    listen($('jump'),'click',()=>{
      const seen=count(row,phaseAt(plan,initial,loop))>0;
      initial=regions.find(s=>s.hit!==seen).from;
      phase.value=initial;
      update();
    });
    listen($('before'),'click',()=>cycle(loop-1));
    listen($('after'),'click',()=>cycle(loop+1));
    listen($('csv'),'click',()=>save(new Blob([csv(plan,initial,loop)],{type:'text/csv;charset=utf-8'}),'屏幕取帧-'+hz+'Hz.csv'));
    function archive(playback,index,lifetime){
      const {scene,speed,style,fps,aligned,columns}=film;
      const refresh={initial,loop,hz,speed:plan.speed,frame:pinned,subject:+subject.value,slot:items[position].slot,playback};
      const time=Math.min(scene.end,film.frames[index].at);
      const html=documentCopy({scene,time,view:style,speed,playing:false,output:{fps,aligned,columns},refresh});
      return MotionFilmArchive.pack(html,[film.file],lifetime);
    }

    const historyByCue=new Map();
    function play() {
      const key=plan.speed+'/'+subject.value;
      if(!historyByCue.has(key))historyByCue.set(key,{runs:[],active:0,received:0,example:0});
      const part=MotionPlayback.segment(film,plan.speed,+subject.value,pinned);
      playbackView(film,part,hz,save,archive,signal,historyByCue.get(key));
    }
    listen($('run'),'click',play);
    listen($('share'),'click',async()=>{
      const frequency=hz;
      $('share').disabled=true;
      text('share','正在打包');
      try {
        const file=await archive(undefined,items[position].index,signal);
        signal.throwIfAborted();
        save(file,'屏幕取帧-'+frequency+'Hz.html');
      } catch(error) {
        if(!signal.aborted) {
          text('error','打包中断，请重新打开原图。');
          $('error').hidden=false;
        }
      } finally {
        if(!signal.aborted) {
          $('share').disabled=false;
          text('share','保存模拟');
        }
      }
    });
    dialog.showModal();
    dialog.scrollTop=0;
    choose(original.slot);
    if(original.playback) {
      historyByCue.set(plan.speed+'/'+subject.value,{...original.playback,received:original.playback.runs.length});
      play();
    }
  };
}
