// One set of cached frames serves all runs in a dialog. A saved report
// contains the original APNG and callback times, never the decoded atlas.
function playbackView(film,part,hz,save,archive,parent,history) {
  const dialog=document.getElementById('playback');
  const $=id=>document.getElementById('pb-'+id);
  const screen=$('image'),button=$('run'),range=$('scrubber');
  const put=(key,value)=>{$(key).textContent=value;};
  const ms=t=>Number((t/1000).toFixed(3))+' ms';
  const label=part.name;
  const session=new AbortController();
  const {signal}=session;
  const listen=(el,event,fn)=>el.addEventListener(event,fn,{signal});
  const click=(key,fn)=>listen($(key),'click',fn);
  const report=times=>MotionPlayback.inspect(part,times);
  const runs=history.runs.map(report);
  const length=part.end-part.start;
  let active=history.active,position=history.position,atlas,task;
  const display=screen.getContext('2d');
  const chart=playbackChart($('chart'),signal,select);

  function close() {
    task?.abort();
    session.abort();
    atlas?.release();
    screen.width=screen.height=0;
    delete screen.dataset.frame;
    if(dialog.open)dialog.close();
  }
  listen(parent,'abort',close);
  listen(dialog,'close',()=>{if(!dialog.open)close();});
  listen(dialog,'keydown',leaveFilmLayer);
  click('close',close);
  function showError(message) {
    put('error',message);
    $('error').hidden=false;
  }
  function state(title,description,tone) {
    $('heading').parentElement.dataset.tone=tone;
    put('heading',title);
    put('summary',description);
  }
  function draw(index) {
    atlas.draw(display,index);
  }
  function showFrame(index) {
    draw(index);
    const event=film.events.find(e=>index>=e.match.index&&index<e.match.index+e.match.count);
    const text='第 '+(index+1)+' 帧'+(event?'，'+event.label:'');
    screen.dataset.frame=index+1;
    screen.setAttribute('aria-label',text);
    put('position',text);
  }
  function select(i,skipped) {
    const run=runs[active];
    const preview=run.skipped[skipped];
    history.preview=skipped;
    position=history.position=preview?preview.before:i;
    const row=run.rows[position],index=preview?preview.index:row.index;
    showFrame(index);
    const step=preview?skipped:position;
    const total=preview?run.skipped.length:run.rows.length;
    const title=preview?'跨过的第 '+(step+1)+' / '+total+' 帧':'第 '+(step+1)+' / '+total+' 次回调';
    put('current',title);
    put('time',preview?'起点 '+ms(Math.max(part.start,preview.from)):'播放 '+ms(row.time));
    put('interval',preview?'第 '+(position+1)+' 次回调后，间隔 '+ms(row.gap):
      '下次间隔 '+ms(row.gap)+(row.crossed?'　跨过 '+row.crossed+' 帧':''));
    const mode=preview?'跨过的帧':'回调';
    range.max=total-1;
    range.value=step;
    range.setAttribute('aria-label','选择'+mode);
    range.setAttribute('aria-valuetext',title+'，文件第 '+(index+1)+' 帧，'+$('time').textContent);
    $('before').disabled=step===0;
    $('after').disabled=step===total-1;
    $('before').setAttribute('aria-label',preview?'上一张跨过的帧':'上一次回调');
    $('after').setAttribute('aria-label',preview?'下一张跨过的帧':'下一次回调');
    $('crossed').hidden=!run.skipped.length;
    $('crossed').setAttribute('aria-pressed',String(!!preview));
    put('crossed',preview?'回到该次回调':'看跳过的 '+run.skipped.length+' 帧');
    chart(part,run,position,preview);
  }
  function seek(value) {
    if(history.preview===undefined)select(value);
    else select(position,value);
  }

  function controls(review) {
    for(const key of ['stats','inspect','exports','cue','gap'])$(key).hidden=!review;
    $('runs').hidden=!review||runs.length<2;
  }
  function summary(choice,at,preview) {
    const run=runs[choice];
    put('name',choice<history.received?(choice<history.example?'WebKit 26.6 试播回放':'试播回放'):'本机试播');
    active=history.active=choice;
    button.dataset.busy='false';
    put('run',runs.length?'再播一次':'开始试播');
    controls(!!run);
    const number=part.first===part.last?'第 '+(part.first+1)+' 帧':'第 '+(part.first+1)+' 至 '+(part.last+1)+' 帧';
    const scope=ms(part.from)+' 至 '+ms(Math.min(part.to,part.end));
    let hint=part.first<0?'文件跳过了「'+label+'」。':number+'，'+scope+'。';
    if(!run) {
      state('试播已停止',hint,'busy');
      showFrame(part.first<0?part.frames[0].index:part.first);
      put('time','');
      return;
    }
    const title=part.first<0?'文件里缺少「'+label+'」':run.hits?
      run.hits+' 次回调选中「'+label+'」':'回调跨过了「'+label+'」';
    if(part.first<0)hint='事件发生时，文件里仍是上一张画面。可在导出时选择「对齐事件」。';
    state(title,hint,run.hits?'hit':'miss');
    const labels=['first','last'];
    if(runs.length===2)runs.forEach((item,i)=>{
      put(labels[i],(i?'最近':'上次')+'选中 '+item.hits+' 次');
      $(labels[i]).setAttribute('aria-pressed',String(i===choice));
    });
    put('count',(part.frames.length-run.skipped.length)+' / '+part.frames.length);
    put('p95',ms(run.p95));
    put('max',ms(run.rows[run.peak].gap));
    put('cue',part.first<0?'事件附近':'找'+(part.subject<0?'目标帧':label));
    select(at??run.target,preview);
  }

  async function begin(replay=false) {
    const run=task=new AbortController();
    put('name',!replay&&runs.length?'试播回放':'本机试播');
    $('error').hidden=true;
    controls(false);
    button.dataset.busy='true';
    put('run','停止');
    if(!atlas) {
      screen.width=film.width;
      screen.height=film.height;
      state('正在还原动图','先准备试播片段，再开始计时。','busy');
      put('position','准备画面');
      put('time','');
      try {
        const cache=await MotionPlayRun.prepare(film,part,run.signal,(n,total)=>put('time',n+' / '+total));
        if(run.signal.aborted){cache.release();return;}
        atlas=cache;
        screen.width=cache.w;
        screen.height=cache.h;
      } catch(error) {
        if(!run.signal.aborted) {
          task=null;
          button.dataset.busy='false';
          put('run','再试一次');
          state('读取中断','请重新打开动图。','miss');
        }
        return;
      }
    }
    if(runs.length&&!replay) {
      task=null;
      summary(active,position,history.preview);
      return;
    }
    state('正在试播','让画面保持在前台，试播结束后可逐次查看。','busy');
    put('position',label);
    put('time',Number((length/1000000).toFixed(3))+' s');
    screen.setAttribute('aria-label','正在试播「'+label+'」');
    delete screen.dataset.frame;
    try {
      const times=await MotionPlayRun.record(part,draw,run.signal);
      if(run.signal.aborted)return;
      runs.push(report(times));
      if(runs.length>2) {
        runs.shift();
        history.received=Math.max(0,history.received-1);
        history.example=Math.max(0,history.example-1);
      }
      history.runs=runs.map(r=>r.times);
      task=null;
      summary(runs.length-1);
    } catch(error) {
      if(!run.signal.aborted) {
        stop();
        showError('试播中断，请重新播放。');
      }
    }
  }
  function stop(reason) {
    task.abort();
    task=null;
    if(!atlas) {
      close();
      return;
    }
    summary(active,position,history.preview);
    if(reason)showError(reason);
  }
  click('run',()=>{
    if(task){stop();return;}
    dialog.scrollTop=0;
    void begin(true);
  });
  listen(document,'visibilitychange',()=>{
    if(document.hidden&&task)stop('试播时页面切到了后台。回到前台后可重新播放。');
  });
  click('first',()=>summary(0));
  click('last',()=>summary(1));
  click('cue',()=>select(runs[active].target));
  click('gap',()=>select(runs[active].peak));
  click('crossed',()=>{
    if(history.preview!==undefined)select(position);
    else{
      const skipped=runs[active].skipped;
      const i=skipped.findIndex(f=>f.before>=position);
      select(position,i<0?skipped.length-1:i);
    }
  });
  click('before',()=>seek(+range.value-1));
  click('after',()=>seek(+range.value+1));
  listen(range,'input',()=>seek(+range.value));
  click('csv',()=>save(new Blob([MotionPlayback.csv(part,runs[active])],{type:'text/csv;charset=utf-8'}),'浏览器试播-'+part.speed+'x.csv'));
  click('save',async()=>{
    $('save').disabled=true;
    put('save','正在打包');
    const selected=runs[active].skipped[history.preview]??runs[active].rows[position];
    try {
      const file=await archive({runs:history.runs,active,position,preview:history.preview,example:history.example},selected.index,signal);
      signal.throwIfAborted();
      save(file,'浏览器试播-'+part.speed+'x.html');
    } catch(error) {
      if(!signal.aborted)showError('打包中断，请再保存一次。');
    } finally {
      if(!signal.aborted){
        $('save').disabled=false;
        put('save','保存试播记录');
      }
    }
  });

  $('save').disabled=false;
  $('notes').open=false;
  $('error').hidden=true;
  put('save','保存试播记录');
  put('info',label+'　'+part.speed+'×　'+part.start/1000000+'–'+part.end/1000000+' s');
  const ideal=MotionPlayback.ideal(part,hz);
  put('benchmark',hz+' Hz 从片段起点匀速刷新可选中 '+ideal+' 次。');
  dialog.showModal();
  dialog.scrollTop=0;
  void begin();
}
