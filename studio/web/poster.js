// Each button represents the first exported frame that actually shows the
// event. Keep the editor playhead independent from the chosen cover.
function coverPicker(dialog,ready,show) {
  const $=selector=>dialog.querySelector(selector);
  const row=$('#cue-samples'),fps=$('#fps');
  const seconds=ms=>(ms/1000).toFixed(3)+' s';
  let scene,original,plan,key,align=true;

  function select(cue) {
    key=cue?.key;
    for(const button of row.children) button.setAttribute('aria-pressed',button.dataset.cue===key);
    $('#poster-reset').disabled=!key;
    show(cue?cue.sample:original,plan);
  }

  function buttonFor(cue) {
    const {label,index,at,sample,shared}=cue;
    const button=document.createElement('button');
    button.type='button';
    button.dataset.cue=cue.key;
    const title=document.createElement('span');
    title.textContent=label;
    const time=document.createElement('b');
    time.textContent=seconds(at);
    const info=document.createElement('small');
    info.textContent=index<0?'跳过':shared?'同帧':sample===at?'第 '+(index+1)+' 帧':'晚 '+(sample-at)+' ms';
    button.append(title,time,info);
    button.disabled=index<0;
    const desc=index<0?'等间隔采样跳过此事件':'第 '+(index+1)+' 帧，'+seconds(sample)+'，用作封面';
    button.setAttribute('aria-label',label+' '+seconds(at)+'，'+desc);
    button.onclick=()=>select(cue);
    return button;
  }

  function refresh() {
    plan=MotionSamples.plan(scene,Number(fps.value),ready,align);
    $('#aligned').setAttribute('aria-pressed',align);
    $('#uniform').setAttribute('aria-pressed',!align);
    const skipped=plan.cues.filter(cue=>cue.index<0);
    let hint='点选事件，将该帧设为封面。';
    if(skipped.length) hint=skipped.map(c=>c.label).join('和')+'已跳过。选「对齐事件」可保留。';
    else if(!align) hint='点选事件，用它出现的第一帧作封面。';
    else if(plan.cues.some(c=>c.shared)) hint='同时发生的事件共用一帧。点选事件可更换封面。';
    $('#cue-hint').textContent=hint;
    row.replaceChildren(...plan.cues.map(buttonFor));
    select(plan.cues.find(cue=>cue.key===key && cue.index>=0));
  }
  fps.onchange=refresh;
  $('#aligned').onclick=()=>{align=true;refresh();};
  $('#uniform').onclick=()=>{align=false;refresh();};
  $('#poster-reset').onclick=()=>select();
  function open(value,time) {
    scene=value;
    original=time;
    key=plan=undefined;
    const draft=scene.success<0;
    $('#sampling').hidden=$('#poster-reset').hidden=draft;
    if(draft) show(time);
    else refresh();
  }
  const settings=()=>({fps:Number(fps.value),aligned:align});
  function restore(value) {
    align=value.aligned;
    fps.value=value.fps;
  }
  return {open,settings,restore};
}
