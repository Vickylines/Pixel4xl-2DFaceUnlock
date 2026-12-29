function filmComparison(ready,save,documentCopy) {
  const dialog=document.getElementById('film-diff');
  const $=key=>document.getElementById('diff-'+key);
  let primary,start,working,shown,selection,finish;
  function busy(value) {
    $('busy').hidden=!value;
    $('report').hidden=value || !shown;
    $('sources').hidden=value || !shown;
  }

  function release() {
    working?.abort();
    shown?.abort();
    primary=working=shown=selection=finish=null;
    $('original').onclick=$('download').onclick=null;
    $('sources').hidden=true;
    $('file').value='';
    delete dialog.querySelector('.diff-gallery').dataset.pair;
    $('events').replaceChildren();
    $('panel').replaceChildren();
    dialog.querySelectorAll('canvas:not(#diff-bars)').forEach(canvas=>canvas.width=0);
  }
  $('exit').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if(dialog.open) return;
    const back=finish,current=selection?.();
    release();
    back?.(current);
  };
  $('stop').onclick=()=>{
    if(!shown) {dialog.close();return;}
    working.abort();
    working=null;
    busy(false);
    $('choose').focus();
  };
  $('choose').onclick=()=>$('file').click();
  $('file').onchange=()=>{
    const candidate=$('file').files[0];
    $('file').value='';
    if(candidate) void load(candidate,selection?.().review);
  };

  const progress=label=>(n,total)=>{
    $('status').textContent=label+'　'+n+' / '+total;
    $('progress').max=total;
    $('progress').value=n;
  };

  async function load(file,review,source) {
    working?.abort();
    const session=working=new AbortController();
    const {signal}=session;
    $('error').hidden=true;
    busy(true);
    $('stop').focus();
    try {
      let other=file;
      if(!other) {
        const update=progress('生成另一种采样');
        update(0,primary.frames.length);
        other=await alternateMovie(primary,ready,signal,update);
      }
      signal.throwIfAborted();
      $('status').textContent='正在读取动图 B';
      const secondary=await MotionFilm.open(other,ready,signal);
      const scan=await scanFilms(primary,secondary,signal,progress('对照动画区域'));
      signal.throwIfAborted();
      shown?.abort();
      shown=session;
      const read=bindFilmReview(dialog,scan,signal,save,start,documentCopy,review);
      const origin=source??(file?'B 来自本地文件。':'B 由本页重新采样。');
      selection=()=>({...read(),other,origin});
      $('origin').textContent=origin;
      const download=(film,key)=>save(film.file,'动图'+key+'-'+(film.aligned?'对齐事件':'等间隔')+'-'+film.fps+'fps.png');
      $('original').onclick=()=>download(primary,'A');
      $('download').onclick=()=>download(secondary,'B');
      busy(false);
      $('seek').focus({preventScroll:true});
      dialog.scrollTop=0;
    } catch(error) {
      if(signal.aborted) return;
      session.abort();
      busy(false);
      $('error').textContent=error.message;
      $('error').hidden=false;
      $('choose').focus();
    } finally {
      if(working===session) working=null;
    }
  }

  return (film,at,pair,back)=>{
    release();
    const {other,review,origin}=pair??{};
    finish=back;
    primary=film;
    start=at;
    $('subtitle').textContent='对齐文件中实际写入的帧';
    $('origin').textContent=other?'A 和 B 按文件选择顺序排列。':'保留时序、样式、帧率和倍速，只调整采样时刻。';
    busy(true);
    dialog.showModal();
    dialog.scrollTop=0;
    void load(other,review,origin);
  };
}
