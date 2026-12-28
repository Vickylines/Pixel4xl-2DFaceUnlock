(async function explore() {
  const $=id=>document.getElementById(id);
  const runs=JSON.parse($('runs').textContent);
  const rounds=runs.map(items=>PulseStudy.series(items,art.readyAfter()));
  const summary=PulseStudy.repeatability(rounds);
  const {changes:differences,histogram}=summary;
  const labels=[0,1,2,3].map(i=>art.label(i)).concat(['等间隔','对齐事件','等间隔','对齐事件']);
  let round,groups,columns,matrix,combined=false;
  function switchRound(number,next=row,offset=index,all=false) {
    const rebuild=combined!==all || (!all && number!==round);
    round=number;
    combined=all;
    groups=runs[round];
    columns=rounds[round];
    $('round').value=all?'all':String(round);
    $('key').hidden=$('rate-picker').hidden=all;
    $('count-key').hidden=!all;
    $('right-note').textContent=all?'右侧为每款采到的总次数':'右侧为采到重试的组数';
    if(rebuild) matrix=new PulseMatrix($('matrix'),columns,labels,select,all?summary:null);
    select(all && next>=4?style:next,offset);
  }
  const picks=rounds.map((_,number)=>{
    const button=document.createElement('button');
    button.onclick=()=>switchRound(number,row,index,combined);
    const outcome=document.createElement('strong');
    const volume=document.createElement('small');
    button.append(outcome,volume);
    $('choices').append(button);
    return {button,outcome,volume};
  });
  const zoom=new PulseZoom($('zoom'),rounds,i=>{
    if(i<rounds.length) switchRound(i,style,index,combined);
    else switchRound(round,(fps===15?4:6)+i-rounds.length,index);
  });
  function compareClocks() {
    const {total,sampled,complete,gaps}=PulseStudy.clockGaps(rounds,fps);
    $('gaps').textContent='按 '+fps+' fps 等间隔取样能采到重试的起点，共有 '+total+
      ' 份 Android 记录，其中 '+sampled+' 份采到重试。'+(gaps.length?
        '另有 '+gaps.length+' 份跨过重试，相邻记录相隔 '+Math.min(...gaps)+' 至 '+Math.max(...gaps)+
        ' 毫秒。这些记录中有 '+complete+' 份每次绘制都配到了帧指标。':'');
  }
  const sheets=['区间前','重试','区间后'].map(name=>{
    const plate=document.createElement('figure');
    const canvas=document.createElement('canvas');
    canvas.width=362;
    canvas.height=248;
    const time=document.createElement('strong'),caption=document.createElement('small');
    plate.append(canvas,time,caption);
    $('plates').append(plate);
    const drawing=new StudioCanvas(canvas);
    return ({at,frame},scene,style)=>{
      sampleFrame(drawing,style,scene,at,0);
      plate.classList.toggle('missing',frame===null);
      time.textContent=at+' ms';
      caption.textContent=frame===null?'起点参考图':name+' 第 '+frame+' 帧';
    };
  });

  function draw() {
    const column=columns[index];
    const {scene,rows}=column;
    const {match,trace}=rows[row];
    const {before,during,after}=PulseStudy.detail(column,row);
    const source=trace?labels[style]+'实测':labels[style]+'动图 '+fps+' fps '+labels[row];
    const title=match.count?(match.delay?'晚了 '+match.delay+' 毫秒':'命中重试起点'):'跨过了重试';
    const action=trace?'绘制':'取样';
    $('span').textContent='第 '+(round+1)+' 轮　推迟 '+index+' ms　'+scene.retry+' 至 '+scene.success+' ms';
    $('selection').textContent=source+'，'+title;
    $('verdict').textContent=match.count?
      '第 '+during.frame+' 帧在 '+during.at+' ms '+action+'。本段共 '+match.count+' 帧。':
      (trace?'记录':'取样')+'从 '+before.at+' ms 直接到 '+after.at+' ms，相隔 '+(after.at-before.at)+' ms。中间是重试起点的参考画面。';
    const missing=trace?trace.drawings-trace.positions.length:0;
    $('matching').hidden=!missing;
    $('matching').textContent=missing?
      '整段绘制 '+trace.drawings+' 次，匹配到 '+trace.positions.length+' 条帧指标。本格按匹配记录统计。':'';
    $('choices').hidden=!trace;
    picks.forEach(({button,outcome,volume},i)=>{
      const {match,positions}=rounds[i][index].rows[style];
      const result=match.count?match.delay?'+'+match.delay+' ms':'起点命中':'跨过';
      outcome.textContent=result;
      volume.textContent='第 '+(i+1)+' 轮　'+positions.length+' 帧';
      button.setAttribute('aria-pressed',String(i===round));
    });
    zoom.update({style,name:labels[style],index,round,row,fps});
    for(const [i,p] of [before,during,after].entries()) sheets[i](p,scene,style);
  }

  function select(next,shift) {
    row=next;
    if(row<4) style=row;
    index=shift;
    $('shift').value=index;
    $('prev').disabled=!index;
    $('next').disabled=index===columns.length-1;
    matrix.update(row,index,fps);
    for(const [id,offset] of [['origin',0],['later',7]])
      $(id).setAttribute('aria-pressed',String(row===0 && round===0 && index===offset));
    if(combined) {
      $('tally').textContent='每格记录三次运行中采到重试的次数。'+histogram[3]+
        ' 格三次都采到，'+histogram[0]+' 格三次都跨过，'+differences.length+' 格结果有变化。';
    } else {
      const start=fps===15?4:6;
      const n=columns[index].rows.slice(0,4).filter(r=>r.match.count).length;
      const a=matrix.rows[start].hits,b=matrix.rows[start+1].hits;
      $('tally').textContent='本组 '+n+' 款动画采到重试。'+fps+' fps 动图在 17 个起点中，等间隔采到 '+a+' 组，对齐事件采到 '+b+' 组。';
    }
    draw();
  }

  const all=rounds.flatMap(cols=>cols.flatMap(c=>c.traces));
  const sum=read=>all.reduce((a,t)=>a+read(t),0).toLocaleString('zh-CN');
  $('quality').textContent='本页包含 '+all.length+' 份记录，'+sum(t=>t.drawings)+' 次绘制，'+
    sum(t=>t.positions.length)+' 条匹配帧数据。计数只使用配对成功的绘制时刻。系统报告丢弃回调 '+
    sum(t=>t.droppedReports)+' 条。'+
    '每轮每格对应一次运行。按钮显示所选动画整段记录的帧数，保存的 HTML 与 JSON 取自选中的轮次。';
  $('variation').textContent='同款动画、同一起点合计 68 种组合。有 '+differences.length+
    ' 种在三轮中既出现过采到重试，也出现过跨过重试。模拟器调度会影响采样时刻。';
  let row=0,style=0,index=0,fps=15;
  $('round').onchange=e=>{
    const all=e.target.value==='all';
    switchRound(all?round:Number(e.target.value),row,index,all);
  };
  $('origin').onclick=()=>switchRound(0,0,0);
  $('later').onclick=()=>switchRound(0,0,7);
  $('vary').hidden=!differences.length;
  $('vary').onclick=()=>{
    const at=differences.findIndex(d=>d.row===row && d.index===index);
    const next=differences[(at+1)%differences.length];
    select(next.row,next.index);
    $('vary').textContent='下一处差异';
  };
  $('prev').onclick=()=>select(row,index-1);
  $('next').onclick=()=>select(row,index+1);
  $('shift').oninput=e=>select(row,e.target.valueAsNumber);
  $('rate').onchange=e=>{
    fps=Number(e.target.value);
    compareClocks();
    select(row<4?row:(fps===15?4:6)+row%2,index);
  };
  const dialog=$('report');
  const name=()=> '第'+(round+1)+'轮-重试-'+columns[index].scene.retry+'ms';
  function documentForGroup() {
    // Embed just these four traces in the normal editor. A report remains
    // editable offline and requires neither the sweep nor a parent page.
    const template=JSON.parse($('studio').textContent);
    const settings=PulseStudy.report(columns[index],row,style,fps);
    const field=(tag,data)=>tag+JSON.stringify(data).replaceAll('<','\\u003c');
    return template
      .replace(/(<script id="samples"[^>]*>)[^<]*/,(_,tag)=>field(tag,groups[index].records))
      .replace(/(<script id="setting"[^>]*>)[^<]*/,(_,tag)=>field(tag,settings));
  }

  function save(data,mime,filename) {
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([data],{type:mime+';charset=utf-8'}));
    link.download=filename;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  $('csv').onclick=()=>save(PulseStudy.csv(rounds),'text/csv','重试采样-3轮.csv');
  $('save').onclick=()=>save(documentForGroup(),'text/html',name()+'.html');
  $('json').onclick=()=>save(JSON.stringify(groups[index])+'\n','application/json',name()+'.json');
  $('inspect').onclick=()=>{
    const frame=document.createElement('iframe');
    frame.title='动画实测逐帧报告';
    frame.srcdoc=documentForGroup();
    $('report-title').textContent='第 '+(round+1)+' 轮，重试 '+columns[index].scene.retry+' ms，成功 '+columns[index].scene.success+' ms';
    $('viewer').replaceChildren(frame);
    dialog.showModal();
  };
  $('back').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    $('viewer').replaceChildren();
    $('inspect').focus({preventScroll:true});
  };
  await document.fonts.load('500 17px StudioHint','上滑重试');
  compareClocks();
  switchRound(0);
  document.documentElement.dataset.ready='true';
})();
