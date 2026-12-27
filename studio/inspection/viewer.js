function openInspection({sets,layers},redraw) {
  const $=id=>document.getElementById(id);
  const labels=['面容光环','灵动岛','聚焦','轻锁'];
  const styles=sets[0].results.map(group=>labels[MotionTrace.ids.indexOf(group.id)]);
  const names={chromium:'Chromium',webkit:'WebKit',local:'本机浏览器'};
  const caption=t=>[names[t.engine],t.version].filter(Boolean).join(' ');
  const percent=v=>(v*100).toFixed(2)+'%';
  const seconds=t=>(t/1000).toFixed(3)+' s';
  const hasBaseline=!!sets[0].previous;
  const panels=new ComparedImages(hasBaseline);
  const chart=new ParityTrend(select);
  const timing=new SampleTiming(sets[0].results,select);
  const {iou,mae}=MotionParity;
  let report=sets[0],style=0,index=0,mode=1,serial=0,phase;
  const current=()=>report.results[style];
  const previous=()=>report.previous?.[style];
  const entry=()=>current().rows[index];
  const group=(el,active)=>Array.from(el.children).forEach((button,i)=>button.setAttribute('aria-pressed',i===active));
  const metric=row=>mode===2?mae(row):1-iou(row);
  const gain=(i,j)=>metric(report.previous[i].rows[j])-metric(report.results[i].rows[j]);
  const worst=group=>mode===2?group.maximumError:group.minimum;

  function greatest(styles) {
    let best=-Infinity,winner;
    for(const i of styles) for(const row of report.results[i].rows) {
      const value=hasBaseline?gain(i,row.index):metric(row);
      if(value>best) {
        best=value;
        winner={style:i,index:row.index,gain:value};
      }
    }
    return winner;
  }
  function summary() {
    $('engine').title=caption(report);
    $('totals').textContent=report.layout.samples+' 帧　'+seconds(report.scene.end);
    $('prev-title').hidden=!hasBaseline;
    const table=document.querySelector('tbody');
    table.replaceChildren();
    function jump(cell,name,action) {
      const link=document.createElement('button');
      link.textContent=name;
      link.onclick=()=>{
        action();
        $(timing.active?'frame-chart':'rail').focus({preventScroll:true});
        $('workspace').scrollIntoView({block:'nearest'});
      };
      cell.append(link);
    }
    for(const [i,item] of report.results.entries()) {
      const row=table.insertRow();
      jump(row.insertCell(),styles[i],()=>switchStyle(i));
      row.insertCell().textContent=item.count;
      if(hasBaseline) row.insertCell().textContent=percent(report.previous[i].iou);
      row.insertCell().textContent=percent(item.iou);
      row.insertCell().textContent=item.mae.toFixed(3);
      const frame=worst(item);
      jump(row.insertCell(),seconds(frame.ms),()=>{ timing.toggle(false); show(i,frame.index); });
    }
    $('source').textContent=caption(report)+'，Android API '+current().api+'，画布 372 × 258 像素。'+
      (hasBaseline?'两版浏览器绘制使用相同的 Java 时间轴和同一批 Android 参考图。':'')+
      (redraw?'浏览器在打开文件时绘制两版画面。原版直接应用阴影色，当前版按 Android 规则处理透明度。':
        '图片与数据保存在本页。'+(sets.length>1?'切换浏览器可查看对应的采集结果。':''));
  }

  function switchStyle(next) {
    const point=timing.point;
    show(next,point.match(timing.traces[next]),point);
  }
  function show(next,position,point) {
    style=next;
    group($('styles'),style);
    group($('modes'),mode);
    const rows=document.querySelector('tbody').rows;
    Array.from(rows).forEach((row,i)=>row.setAttribute('aria-current',i===style));
    const series=[{rows:current().rows,tone:'#9bf0d6',label:'当前'}];
    if(hasBaseline) series.unshift({rows:previous().rows,tone:'#ffbf77',label:'原版'});
    $('keys').innerHTML=series.map(g=>'<span class="dot" style="--tone:'+g.tone+'">'+g.label+'</span>').join('');
    $('metric').textContent=mode===2?'颜色偏差':'轮廓偏差';
    $('gain').hidden=!hasBaseline;
    if(hasBaseline) $('gain').disabled=greatest([style]).gain<=0;
    chart.record(series,MotionStory.phases(report.scene),mode===2);
    select(position,point);
  }

  // Decompression can finish out of order during a long drag. Commit a whole
  // comparison together and keep the export button tied to that exact row.
  async function select(position,reference) {
    const job=++serial;
    index=MotionStory.clamp(position,0,current().count-1);
    const row=entry(),stamp=seconds(row.ms);
    const list=hasBaseline?[previous().rows[index],row]:[row];
    phase=MotionStory.phases(report.scene).findLast(p=>p.start<=row.ms);
    const trace=timing.traces[style],point=reference||new MotionTrace.FramePoint(trace,index);
    timing.show(style,index,point);
    const origin=$('reference');
    origin.hidden=trace===point.source;
    if(!origin.hidden) {
      const from=timing.traces.indexOf(point.source);
      origin.firstElementChild.textContent='基准　'+styles[from]+'第 '+(point.index+1)+' 帧　'+
        seconds(point.time)+'　'+point.offset(row.ms);
      origin.lastElementChild.onclick=()=>{
        switchStyle(from);
        $('styles').children[from].focus({preventScroll:true});
      };
    }
    $('prev').disabled=index===0;
    $('next').disabled=index===current().count-1;
    $('position').textContent=(index+1)+' / '+current().count;
    $('elapsed').textContent=stamp;
    $('total').textContent='窗口 '+(row.ns/1e6).toFixed(2)+' ms';
    $('phase').textContent=phase.title;
    $('phase').style.color=phase.color;
    chart.show(index,'第 '+(index+1)+' 帧，'+stamp+'，'+phase.title);
    $('save').disabled=true;
    try {
      const ids=redraw?[row.android]:[row.android,...list.map(r=>r.delta)];
      const [native,...deltas]=await Promise.all(ids.map(n=>inspectPixels.load(layers[n])));
      if(job!==serial) return;
      if(redraw) deltas.push(...redraw(index,native));
      panels.present(native,list.map((row,i)=>({row,delta:deltas[i]})),mode);
      $('save').disabled=false;
      document.documentElement.dataset.frame=[report.engine,style,index,mode].join('/');
    } catch(error) {
      if(job===serial) $('error').textContent='请使用支持解压数据流的浏览器打开此报告。';
      throw error;
    }
  }

  for(const [i,name] of styles.entries()) {
    const button=document.createElement('button');
    button.textContent=name;
    button.onclick=()=>switchStyle(i);
    $('styles').append(button);
  }
  for(const [i,t] of sets.entries()) $('engine').add(new Option(t.version?
    names[t.engine]+' '+t.version.split('.')[0]:names[t.engine],i));
  $('engine').hidden=!!redraw;
  $('styles').hidden=styles.length===1;
  $('engine').disabled=sets.length===1;
  $('engine').onchange=e=>{
    report=sets[Number(e.target.value)];
    summary();
    show(style,index,timing.point);
  };
  Array.from($('modes').children).forEach((button,i)=>button.onclick=()=>{
    mode=i;
    summary();
    show(style,index,timing.point);
  });
  $('prev').onclick=()=>select(index-1);
  $('next').onclick=()=>select(index+1);
  $('peak').onclick=()=>{ timing.toggle(true); select(current().slowest.index); };
  $('worst').onclick=()=>{ timing.toggle(false); select(worst(current()).index); };
  $('gain').onclick=()=>{ timing.toggle(false); select(greatest([style]).index); };
  $('metrics-csv').onclick=()=>saveMeasurements(report);
  $('save').onclick=()=>saveComparison(panels,caption(report),styles[style],current(),phase.title,entry(),mode);
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.target.tagName==='SELECT') return;
    if(e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault();
      select(index+(e.key==='ArrowLeft'?-1:1));
    }
  });
  summary();
  const start=greatest(styles.keys());
  show(start.style,start.index);
  return {select};
}
