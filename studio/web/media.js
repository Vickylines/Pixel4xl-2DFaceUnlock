function mediaExporter(gallery,save,ready,inspectFilm) {
  const dialog=document.querySelector('#output');
  const $=selector=>dialog.querySelector(selector);
  let frame,scene,at,times,rate,columns,controller,download,onExit;
  function show(mode) {
    for(const name of ['prepare','rendering','rendered']) $('#'+name).hidden=mode!==name;
  }
  function clean() {
    controller?.abort();
    controller=null;
    if(download) URL.revokeObjectURL(download);
    download=null;
    $('#apng').removeAttribute('href');
    $('#film-check').onclick=null;
    $('#proof').replaceChildren();
  }
  function cover(t,plan) {
    at=t;
    times=plan?.times;
    $('#proof').replaceChildren(frame.render(at));
    $('#print-info').textContent='截图 '+(frame.width*2)+' × '+(frame.height*2)+'，'+
      (plan?'封面 ':'')+(at/1000).toFixed(3)+' 秒';
    $('#spec').textContent=plan?'动图 '+frame.width+' × '+frame.height+'，'+(times.length-1)+
      ' 帧，'+rate+' 倍速，'+(scene.end/1000/rate)+' 秒。':'完成录制后可以生成循环动图。';
  }
  const picker=coverPicker(dialog,ready,cover);
  function prepare() {
    clean();
    show('prepare');
    $('#proof').replaceChildren(frame.render(at));
    $('#encode').focus();
  }
  function progress(value,total) {
    $('progress').max=total;
    $('progress').value=value;
    $('#count').textContent='正在生成第 '+value+' / '+total+' 帧';
  }
  async function animate() {
    controller=new AbortController();
    const {signal}=controller;
    progress(0,times.length-1);
    const poster=document.createElement('canvas');
    poster.width=frame.width; poster.height=frame.height;
    poster.getContext('2d').drawImage(frame.canvas,0,0);
    $('#proof').replaceChildren(poster);
    show('rendering');
    $('#abort').focus();
    try {
      const file=await MotionPng.encode({
        width:frame.width,height:frame.height,frame:frame.frame,
        times,at,rate,signal,progress,
        background:MotionPng.canOverlap(navigator),
        document:MotionData.loopDocument(scene,gallery.index,frame.cols,at,{...picker.settings(),rate})
      });
      const image=new Image();
      download=URL.createObjectURL(file);
      image.src=download;
      image.alt='循环动图预览';
      await image.decode();
      if(signal.aborted) return;
      $('#proof').replaceChildren(image);
      $('#film-check').onclick=()=>inspectFilm(file);
      $('#apng').href=download;
      $('#apng').download='锁屏动画-'+scene.success+'ms.png';
      $('#file-size').textContent='APNG 动图 '+(file.size/1e6).toFixed(2)+' MB。保存后拖回实验室，即可继续编辑。';
      show('rendered');
      $('#apng').focus();
    } catch(error) {
      if (signal.aborted) return;
      prepare();
      $('#spec').textContent='生成中断，可以降低采样帧率重试。';
      console.error(error);
    }
  }
  $('#abort').onclick=$('#change').onclick=prepare;
  $('#encode').onclick=animate;
  $('#png').onclick=()=>{
    const image=gallery.sheet(scene,1,frame.cols).render(at);
    const name='锁屏动画-'+at+'ms.png';
    image.toBlob(file=>save(file,name));
  };
  $('#dismiss').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    clean();
    frame=null;
    onExit();
  };
  function open(value,time,speed,exit) {
    scene=value;
    rate=speed;
    onExit=exit;
    frame=gallery.sheet(scene,.5,columns);
    show('prepare');
    $('#encode').disabled=scene.success<0;
    picker.open(scene,time);
    dialog.showModal();
    dialog.scrollTop=0;
  }
  const settings=()=>({...picker.settings(),columns});
  function restore(value) {
    columns=value.columns;
    picker.restore(value);
  }
  return {open,settings,restore};
}
