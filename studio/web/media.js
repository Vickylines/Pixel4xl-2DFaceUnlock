function mediaExporter(gallery,save) {
  const dialog=document.querySelector('#output');
  const $=selector=>dialog.querySelector(selector);
  const fps=$('#fps');
  let frame,scene,at,rate,controller,download,onExit;
  function show(mode) {
    for(const name of ['prepare','rendering','rendered']) $('#'+name).hidden=mode!==name;
  }
  function clean() {
    controller?.abort();
    controller=null;
    if(download) URL.revokeObjectURL(download);
    download=null;
    $('#apng').removeAttribute('href');
    $('#proof').replaceChildren();
  }
  function describe() {
    const count=Math.round(scene.end*fps.value/1000);
    $('#spec').textContent=scene.success<0?'完成录制后可以生成循环动图。':
      '循环动图为 '+frame.width+' × '+frame.height+'，共 '+count+
      ' 帧，按 '+rate+' 倍速播放。当前画面用作静态封面。';
  }
  function prepare() {
    clean();
    show('prepare');
    $('#proof').append(frame.render(at));
    $('#encode').disabled=fps.disabled=scene.success<0;
    $('#print-info').textContent='截图为 '+(frame.width*2)+' × '+(frame.height*2)+
      '，截取于 '+(at/1000).toFixed(3)+' 秒。';
    describe();
  }
  function progress(value,total) {
    $('progress').max=total;
    $('progress').value=value;
    $('#count').textContent='正在生成第 '+value+' / '+total+' 帧';
  }
  async function animate() {
    controller=new AbortController();
    const {signal}=controller;
    const hz=Number(fps.value);
    progress(0,Math.round(scene.end*hz/1000));
    const poster=document.createElement('canvas');
    poster.width=frame.width; poster.height=frame.height;
    poster.getContext('2d').drawImage(frame.canvas,0,0);
    $('#proof').replaceChildren(poster);
    show('rendering');
    try {
      const file=await MotionPng.encode({
        width:frame.width,height:frame.height,frame:frame.frame,
        end:scene.end,fps:hz,at,rate,signal,progress
      });
      const image=new Image();
      download=URL.createObjectURL(file);
      image.src=download;
      image.alt='循环动图预览';
      await image.decode();
      if(signal.aborted) return;
      $('#proof').replaceChildren(image);
      $('#apng').href=download;
      $('#apng').download='锁屏动画-'+scene.success+'ms.png';
      $('#file-size').textContent='APNG 文件大小为 '+(file.size/1048576).toFixed(2)+' MB，支持循环播放。';
      show('rendered');
    } catch(error) {
      if (signal.aborted) return;
      prepare();
      $('#spec').textContent='生成中断，可以降低采样帧率重试。';
      console.error(error);
    }
  }
  fps.onchange=describe;
  $('#abort').onclick=$('#change').onclick=prepare;
  $('#encode').onclick=animate;
  $('#png').onclick=()=>{
    const image=gallery.sheet(scene).render(at);
    const name='锁屏动画-'+at+'ms.png';
    image.toBlob(file=>save(file,name));
  };
  $('#dismiss').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    clean();
    frame=null;
    onExit();
  };
  return (value,time,speed,exit)=>{
    scene=value;
    at=time;
    rate=speed;
    onExit=exit;
    frame=gallery.sheet(scene,.5);
    prepare();
    dialog.showModal();
    dialog.scrollTop=0;
  };
}
