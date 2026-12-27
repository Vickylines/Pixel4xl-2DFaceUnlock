class SampleTiming {
  constructor(groups,select) {
    const $=id=>document.getElementById(id);
    this.$=$;
    this.traces=groups.map(group=>MotionData.traceFrom(group.trace,650));
    this.stats=this.traces.map(trace=>MotionData.analyze(trace));
    this.chart=new FrameChart($('frame-chart'),$('zoom-axis'),select);
    this.active=false;
    $('metric').onclick=()=>this.toggle(false);
    $('cost').onclick=()=>this.toggle(true);
    $('skip').onclick=()=>{
      const list=this.stats[this.style].late;
      select(list.find(n=>n>this.index)??list[0]);
    };
    $('download').onclick=()=>this.download();
  }

  toggle(active) {
    const $=this.$;
    this.active=active;
    $('graphs').children[0].setAttribute('aria-pressed',!active);
    $('graphs').children[1].setAttribute('aria-pressed',active);
    $('plot').hidden=$('keys').hidden=active;
    $('timing').hidden=$('zoom-axis').hidden=!active;
    if(active) this.show(this.style,this.index);
  }

  show(style,index,point=this.point) {
    this.point=point;
    this.style=style;
    this.index=index;
    if(!this.active) return;
    const $=this.$;
    const trace=this.traces[style],stats=this.stats[style],row=trace.frames[index];
    if(this.chart.trace===trace) this.chart.select(index);
    else this.chart.load(trace,stats,index);
    $('system').hidden=$('late').hidden=$('skip').hidden=!stats.compared;
    $('skip').disabled=!stats.late.length || (stats.late.length===1 && stats.late[0]===index);
    $('skip').textContent=stats.late.length?'下一个超时帧':'预算内';
    const labels=['window','draw','gpu','limit','offset'];
    for(const [i,n] of [2,4,5,3,1].entries())
      $(labels[i]+'-ms').textContent=row[n]<0?'—':MotionData.milliseconds(row[n])+' ms';
    $('window-ms').classList.toggle('over',MotionData.missed(row,0));
    $('source-run').textContent='Android API '+trace.api+' 模拟器，'+trace.drawings+
      ' 次绘制匹配 '+trace.frames.length+' 帧。实测报告保留这组记录和当前帧。';
  }

  // Use the same standalone Studio document as the editor. Only numeric
  // captures are embedded. The much larger comparison layers stay here.
  download() {
    const {style,index,traces,chart}=this,trace=traces[style];
    const report={items:traces.map(t=>t.style),selection:style,cursor:index,hz:0,zoom:chart.zoom,
      ...MotionData.referenceOf(traces,this.point),comparison:0,divider:50,anchor:chart.anchor};
    const time=trace.frames[index][0];
    const config={scene:trace.scene,time,view:trace.style,loop:false,speed:1,playing:false,report};
    const template=JSON.parse(this.$('studio').textContent);
    const html=template.replace(/(<script id="setting"[^>]*>)[^<]*/,(_,tag)=>tag+JSON.stringify(config));
    const link=document.createElement('a');
    link.download='动画实测-'+(trace.style+1)+'-'+time+'ms.html';
    link.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
}
