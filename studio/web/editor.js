(async function editMotion() {
  const $=selector=>document.querySelector(selector);
  const initial=JSON.parse($('#setting').textContent);
  const embedded=initial.review||initial.refresh?MotionFilmArchive.take():null;
  const template='<!doctype html>\n'+document.documentElement.outerHTML;
  function documentCopy(config) {
    const data=JSON.stringify(config).replaceAll('<','\\u003c');
    return template.replace(/(<script id="setting"[^>]*>)[^<]*/,(_,tag)=>tag+data);
  }
  const {first,repeat,origin,move,step,clamp,caption,record,actions,capture}=MotionStory;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const ready=art.readyAfter();
  let scene=initial.scene || repeat(), time=initial.time??(reduced.matches?1100:0);
  let loop=initial.loop??true,index=initial.view??-1;
  let draft=null,playing=false,frame,lastTime,offset,pull=0,drag,toastTimer;
  const speed=$('#rate select');
  speed.value=initial.speed??1;
  await document.fonts.load('500 17px StudioHint','上滑重试');

  const status=$('#status'),digits=$('#counter b'),length=$('#counter output');
  const play=$('#play'),again=$('#again'),direct=$('#direct'),custom=$('#custom');
  const gallery=new Gallery($('#artworks'),$('#skyscape'));
  const plot=new Durations($('#analysis'));
  const timeline=new Timeline($('#timeline'),ready,adjust);
  const triggers=[...document.querySelectorAll('[data-send]')];
  const pressed=(button,on)=>button.setAttribute('aria-pressed',on);
  const seconds=t=>(t/1000).toFixed(3);
  const hideNotice=()=>$('#toast').hidden=true;
  window.addEventListener('resize',hideNotice);
  document.addEventListener('pointerdown',hideNotice);
  function toast(text) {
    clearTimeout(toastTimer);
    $('#toast').textContent=text;
    $('#toast').hidden=false;
    toastTimer=setTimeout(hideNotice,2600);
  }
  function save(blob,name) {
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }

  const inspectFilm=filmInspector(ready,save,documentCopy);
  const media=mediaExporter(gallery,save,ready,inspectFilm);
  if(initial.output) media.restore(initial.output);
  const device=new DeviceLab({
    ready,toast,save,saveReport,pause,position,paint,
    inspectOriginal(file,other) {
      const resume=playing;
      pause();
      inspectFilm(file,()=>{if(resume) start();},other);
    },
    canOpen:()=>!draft && !$('dialog[open]'),
    capture:()=>({scene,time,view:index,playing,speed:Number(speed.value),output:media.settings()}),
    show(value,ms,style) {
      setView(style);
      load(value,ms,false);
    },
    restore(previous) {
      if(previous.output) media.restore(previous.output);
      if(previous.speed) speed.value=previous.speed;
      setView(previous.view);
      load(previous.scene,previous.time,previous.playing && !reduced.matches);
    }
  });

  function setView(which) {
    index=which;
    gallery.setView(which,device.active);
    $('#format').hidden=index>=0;
    $('#all').hidden=index<0;
    paint();
  }
  function position(ms) {
    time=clamp(Math.round(ms),0,scene.end);
    if(device.active) $('#device-stamp').textContent=seconds(time)+' s';
    else {
      digits.textContent=seconds(time);
      timeline.playhead(time);
    }
    const name=caption(scene,time,ready);
    if(status.textContent!==name) {
      status.textContent=name;
      status.style.setProperty('--lit',name==='识别失败'?'#ffb3a9':
        name==='上滑重试'?'#cac5ff':name.includes('扫描')?'#b6dcff':'#92f2ce');
    }
    if(draft) recordingUI();
    paint();
  }
  function paint() {
    if(!device.pair.mode) gallery.draw(scene,time,pull);
  }
  function layout() {
    gallery.annotate(scene);
    if(device.active) return;
    pressed(again,!draft && scene.failure>=0);
    pressed(direct,!draft && scene.failure<0);
    pressed(custom,!!draft);
    pressed($('#repeat'),loop);
    length.textContent=seconds(scene.end)+' s';
    $('#take').hidden=!draft;
    $('#reset').hidden=!!draft;
    $('.instruction').hidden=!!draft;
    for(const control of [$('#save'),$('#open-files'),$('#device'),$('#recover-edit'),$('#film-original'),$('#repeat'),$('#prevFrame'),$('#nextFrame'),direct,again,custom]) {
      control.disabled=!!draft;
    }
    timeline.layout(scene);
    plot.update(scene,ready);
  }

  // Anchor the clock at each seek or speed change. Accumulating elapsed
  // floating-point time keeps 0.25× playback independent of display Hz.
  function tick(now) {
    // A click may arrive between the refresh timestamp and its callback.
    const elapsed=offset+Math.max(0,now-lastTime)*Number(speed.value);
    if (elapsed>=scene.end) {
      if(draft || !loop) {
        position(scene.end);
        pause();
        return;
      }
      offset=elapsed%scene.end;
      lastTime=now;
      position(offset);
    } else position(elapsed);
    frame=requestAnimationFrame(tick);
  }
  function sync() {
    offset=time;
    lastTime=performance.now();
    const label=playing?'暂停':'播放';
    play.title=label;
    play.setAttribute('aria-label',label);
    play.querySelector('use').setAttribute('href',playing?'#stop':'#start');
    play.disabled=!!draft && time===scene.end;
  }
  function pause() {
    cancelAnimationFrame(frame);
    playing=false;
    sync();
  }
  function start() {
    cancelAnimationFrame(frame);
    if(time>=scene.end && !draft) position(0);
    playing=true;
    sync();
    frame=requestAnimationFrame(tick);
  }
  function toggle() { if(playing) pause(); else if(!play.disabled) start(); }
  function seek(ms) {
    pause();
    position(ms);
  }
  function load(value,ms,run) {
    pause();
    scene=value;
    pull=0;
    layout();
    position(ms);
    if(run) start(); else sync();
  }
  function adjust(key,ms) {
    scene=move(scene,key,ms,ready);
    layout();
    seek(scene[key]);
  }
  function preset(value) { load(value,0,!reduced.matches); }
  function reset() { preset(scene.failure<0?first():repeat()); }
  direct.onclick=()=>preset(first());
  again.onclick=()=>preset(repeat());
  $('#reset').onclick=reset;
  $('#repeat').onclick=e=>pressed(e.currentTarget,loop=!loop);
  play.onclick=toggle;
  $('#prevFrame').onclick=()=>seek(step(time,-1,scene.end));
  $('#nextFrame').onclick=()=>seek(step(time,1,scene.end));
  speed.onchange=sync;
  timeline.seek.oninput=()=>seek(Number(timeline.seek.value));
  plot.input.oninput=()=>adjust('success',origin(scene)+Number(plot.input.value));
  plot.panel.ontoggle=()=>plot.update(scene,ready);
  $('#all').onclick=()=>setView(-1);

  function recordingUI() {
    const available=actions(scene,time,ready);
    const retry=available.includes('retry');
    const waiting=scene.failure>=0 && scene.retry<0;
    const tip=time===scene.end?'本段已录满，请选择下一步':
      retry?'在画面上向上滑动，或点「重试」':waiting?'等待重试提示出现':
      scene.retry>=0?'再次扫描中，点「成功」完成录制':'点「失败」或「成功」发送模拟事件';
    if($('#tip').textContent!==tip) $('#tip').textContent=tip;
    for (const button of triggers) {
      const key=button.dataset.send;
      button.hidden=key==='retry'?!waiting:key==='failure'?scene.failure>=0:waiting;
      button.disabled=!available.includes(key);
    }
    gallery.root.classList.toggle('swipe',retry);
    $('#pull').hidden=!retry;
  }
  function finishTake() {
    draft=null;
    gallery.root.classList.remove('swipe');
    $('#pull').hidden=true;
    $('#pull').style.removeProperty('--travel');
    drag=null;
  }
  function sendEvent(key) {
    const next=capture(scene,key,time,ready);
    if(next===scene) return;
    if(next.success>=0) {
      finishTake();
      toast('录制完成，可以拖动标记微调');
    }
    load(next,time,true);
  }
  custom.onclick=()=>{
    draft={scene,time,playing};
    load(record(),0,true);
  };
  $('#cancel').onclick=()=>{
    const previous=draft;
    finishTake();
    load(previous.scene,previous.time,previous.playing);
  };
  for(const button of triggers) button.onclick=()=>sendEvent(button.dataset.send);
  for(const [i,{button}] of gallery.styles.entries()) {
    button.onclick=()=>{ if(!draft) setView(index===i?-1:i); };
  }
  const stage=gallery.root;
  stage.onpointerdown=e=>{
    if (!e.isPrimary || !stage.classList.contains('swipe')) return;
    drag={start:e.clientY,id:e.pointerId};
    stage.setPointerCapture(e.pointerId);
  };
  stage.onpointermove=e=>{
    if (drag?.id!==e.pointerId) return;
    pull=clamp((drag.start-e.clientY)/72,0,1);
    $('#pull').style.setProperty('--travel',pull*100+'%');
    if (!playing) paint();
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    if (drag?.id!==e.pointerId) return;
    const retry=e.type==='pointerup' && drag.start-e.clientY>=48;
    drag=null;
    pull=0;
    $('#pull').style.removeProperty('--travel');
    if (retry) sendEvent('retry'); else paint();
  };

  $('#save').onclick=saveReport;
  function saveReport() {
    const report=device.saved();
    const config={scene,time,view:index,loop,speed:Number(speed.value),playing,output:media.settings()};
    if(report) config.report=report;
    const copy=documentCopy(config);
    const name=report?'动画实测-'+art.label(index):'锁屏动画';
    save(new Blob([copy],{type:'text/html;charset=utf-8'}),name+'-'+scene.success+'ms.html');
    toast(report?'已保存可离线查看的帧报告':'演示已生成，可以离线打开');
  }
  $('#media').onclick=()=>{
    const resume=playing,deviceResume=device.playing;
    pause();
    device.pause();
    media.open(scene,time,Number(speed.value),()=>{
      if(resume) start();
      if(deviceResume) device.toggle();
    });
  };
  const modal=$('#modal');
  let resume=false,deviceResume=false;
  function openGuide(about) {
    resume=playing;
    deviceResume=device.playing;
    pause();
    device.pause();
    $('#instructions').hidden=about;
    $('#license').hidden=!about;
    $('#heading').textContent=about?'项目与许可':'操作说明';
    modal.showModal();
    modal.scrollTop=0;
  }
  $('#guide').onclick=()=>openGuide(false);
  $('#about').onclick=()=>openGuide(true);
  $('#modal button').onclick=()=>modal.close();
  modal.onclose=()=>{
    if(resume) start();
    if(deviceResume) device.toggle();
  };
  document.addEventListener('keydown',e=>{
    if($('dialog[open]') || e.altKey || e.metaKey || e.ctrlKey ||
      e.target.matches('input,select,[role="slider"]')) return;
    if(device.active) return device.keydown(e);
    if(e.code==='Space' && !e.target.closest('button,summary')) {
      e.preventDefault();
      toggle();
    } else if (e.key==='Escape' && draft) {
      e.preventDefault();
      $('#cancel').click();
    } else if(!draft) {
      if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
        e.preventDefault();
        seek(step(time,e.key==='ArrowLeft'?-1:1,scene.end));
      } else if(/^[0-4]$/.test(e.key)) setView(Number(e.key)-1);
      else if(e.key==='Escape' && index>=0) {
        e.preventDefault();
        setView(-1);
      }
    }
  });
  reduced.onchange=e=>{
    if(e.matches) { pause(); device.pause(); }
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) { pause(); device.pause(); }
  });
  const observer=new ResizeObserver(()=>{
    gallery.resize();
    if(!gallery.visible) {
      if(playing) pause();
      if(device.playing) device.pause();
      return;
    }
    if(!device.active) {
      timeline.layout(scene);
      plot.update(scene,ready);
    }
    paint();
  });
  observer.observe($('.preview'));
  observer.observe($('.desk'));
  layout();
  setView(index);
  position(time);
  if(embedded) {
    pause();
    void inspectFilm(embedded[0],undefined,initial.review?embedded[1]:null,initial.review,initial.refresh);
  } else if(initial.report) device.restore(initial.report);
  else if(!reduced.matches && (initial.playing??true)) start(); else pause();
  document.documentElement.dataset.ready='true';
})();
