// Keep viewing a measurement separate from editing a clip. Reporting never
// rewrites measured samples, even when a hypothetical refresh rate is selected.
class DeviceLab {
  constructor(editor) {
    this.editor=editor;
    this.$=id=>document.getElementById(id);
    this.traces=[];
    this.selection=0;
    this.cursor=0;
    this.hz=0;
    this.examples=JSON.parse(this.$('samples').textContent);
    const $=this.$;
    this.events=new EventCheck({
      ready:editor.ready,save:editor.save,saveReport:editor.saveReport,
      jump:(trace,index)=>{
        this.present(this.traces.indexOf(trace),new MotionTrace.FramePoint(trace,index),true);
        this.reveal();
        $('frame-chart').focus({preventScroll:true});
      },
      edit:(at,fps,aligned)=>{
        this.edit(this.trace.scene,this.trace.style,at,{speed:1,output:{fps,aligned,columns:1}});
        $('media').click();
      }
    });
    $('event-open').onclick=()=>{
      this.pause();
      this.events.open(this.records,this.trace);
    };
    this.plates=new FrameAlignment(editor);
    this.pair=new FramePair(()=>this.pause(),editor.save,editor.paint);
    this.graph=new FrameChart($('frame-chart'),$('zoom-axis'),at=>this.jump(at));
    for(let i=0;i<4;i++) $('send-style').add(new Option(art.label(i),i));
    $('device').onclick=()=>this.active?this.leave():this.enter();
    $('recover-edit').onclick=()=>this.undo();
    $('send-style').onchange=()=>this.showStill();
    $('send-scene').onclick=()=>this.send(this.previous.scene,Number($('send-style').value));
    $('save-clip').onclick=()=>this.send(this.trace.scene,this.trace.style);
    $('trace-files').onchange=e=>{
      const files=Array.from(e.target.files);
      e.target.value='';
      if(files.length) this.read(files);
    };
    $('open-files').onclick=$('read-files').onclick=$('attach').onclick=()=>{
      this.pause();
      $('trace-files').click();
    };
    $('back-to-results').onclick=()=>this.present(this.selection,this.point);
    $('back-to-reference').onclick=$('go-reference').onclick=()=>{
      this.change(this.traces.indexOf(this.point.source));
      this.reveal();
      $('frame-chart').focus({preventScroll:true});
    };
    $('max-gap').onclick=()=>{
      this.present(this.traces.indexOf(this.gap.other),this.gap.point);
      this.plates.reveal();
    };
    $('save-comparison').onclick=()=>{
      this.pause();
      const group=MotionData.comparisonOf(this.records,this.trace,this.point);
      editor.save(new Blob([JSON.stringify(group)],{type:'application/json'}),
        '帧对照-'+this.records.length+'份-'+this.trace.scene.end+'ms.json');
    };
    $('read-examples').onclick=()=>{
      try { this.append(this.examples.map(v=>this.sample(v))); }
      catch(error) { editor.toast(error.message); }
    };

    $('pick-trace').onchange=e=>this.change(Number(e.target.value));
    $('pick-budget').onchange=e=>{
      this.hz=Number(e.target.value);
      this.present(this.selection,this.point,this.graph.zoom,this.graph.anchor);
    };
    $('edit-clip').onclick=()=>this.edit(this.trace.scene,this.trace.style,this.time);
    $('download-csv').onclick=()=>{
      const content=MotionData.csv(this.trace,this.hz);
      editor.save(new Blob([content],{type:'text/csv;charset=utf-8'}),
        '实测-'+art.label(this.trace.style)+'-'+(this.hz?'模拟'+this.hz+'Hz':'系统预算')+'.csv');
    };
    $('clear-traces').onclick=()=>this.remove(true);
    $('remove-trace').onclick=()=>this.remove(false);
    $('older').onclick=()=>this.jump(this.cursor-1);
    $('newer').onclick=()=>this.jump(this.cursor+1);
    $('jump-peak').onclick=()=>this.jump(this.stats.peak);
    $('jump-late').onclick=()=>{
      const {late}=this.stats;
      this.jump(late.find(i=>i>this.cursor)??late[0]);
    };
    $('run-trace').onclick=()=>this.toggle();
    this.drop();
  }

  get active() { return !!this.previous; }
  get inspecting() { return this.active && !this.$('profile').hidden; }
  get trace() { return this.traces[this.selection]; }
  get time() { return this.trace.frames[this.cursor][0]; }

  sample(value) {
    return {...MotionData.traceFrom(value,this.editor.ready),sample:true};
  }

  send(scene,style) {
    const bytes=JSON.stringify(MotionData.documentFor(scene,style))+'\n';
    this.editor.save(new Blob([bytes],{type:'application/json'}),
      '时序-'+art.label(style)+'-'+scene.success+'ms.json');
    this.editor.toast('在 Android 演示的「切换时序」中打开这份文件');
  }

  drop() {
    const notice=this.$('drop-notice');
    let level=0;
    const allowed=e=>e.dataTransfer.types.includes('Files');
    document.addEventListener('dragenter',e=>{
      if(!allowed(e)) return;
      level++;
      notice.hidden=false;
    });
    document.addEventListener('dragover',e=>{
      if(allowed(e)) e.preventDefault();
    });
    document.addEventListener('dragleave',()=>{
      level=Math.max(0,level-1);
      if(!level) notice.hidden=true;
    });
    document.addEventListener('drop',e=>{
      if(!allowed(e)) return;
      e.preventDefault();
      level=0;
      notice.hidden=true;
      this.read(Array.from(e.dataTransfer.files));
    });
  }

  async read(files) {
    if(!this.editor.canOpen()) return this.editor.toast('请先结束录制或关闭对话框');
    this.pause();
    const request=this.pending={};
    try {
      const data=await MotionData.open(files,this.editor.ready);
      if(this.pending!==request || !this.editor.canOpen()) return;
      if(data.movies) this.editor.inspectOriginal(...data.movies);
      else if(data.traces) this.append(data.traces,data.selection,data.point);
      else this.edit(data.scene,data.style,data.time??data.scene.success,data,data.output?files[0]:null);
    } catch(error) {
      if(this.pending===request) this.editor.toast(error.message);
    }
  }

  snapshot() {
    if(!this.active) {
      this.previous=this.editor.capture();
      this.editor.pause();
    }
  }

  enter() {
    this.snapshot();
    if(this.trace && MotionData.key(this.trace.scene)===MotionData.key(this.previous.scene))
      this.present(this.selection,this.point);
    else this.handoff();
  }

  handoff() {
    this.pause();
    this.mode(true,false);
    const {scene,view}=this.previous;
    this.$('send-style').value=Math.max(0,view);
    this.$('send-duration').textContent=(scene.end/1000).toFixed(3)+' s';
    this.$('back-to-results').hidden=!this.traces.length;
    this.showStill();
  }

  showStill() {
    const {scene,time}=this.previous;
    this.editor.show(scene,time,Number(this.$('send-style').value));
  }

  mode(open,inspect) {
    const $=this.$;
    document.querySelector('main').classList.toggle('device-open',open);
    document.querySelector('.desk').hidden=open;
    $('analysis').hidden=open;
    $('device-panel').hidden=!open;
    $('handoff').hidden=!open || inspect;
    $('device-stamp').hidden=!open;
    $('profile').hidden=$('frame-details').hidden=!inspect;
    this.pair.attach(inspect);
    if(!inspect) this.plates.clear();
    $('device').setAttribute('aria-expanded',open);
    $('device').querySelector('use').setAttribute('href',open?'#back':'#handset');
    $('device').querySelector('span').textContent=open?'返回编辑':'手机实测';
    $('save').querySelector('span').textContent=inspect?'保存报告':'保存演示';
    $('save').title=inspect?'保存含实测数据的离线 HTML':'保存可编辑的离线 HTML';
  }

  leave(target=this.previous) {
    this.pause();
    this.pending=null;
    this.previous=null;
    this.mode(false,false);
    this.editor.restore(target);
    this.$('device').focus({preventScroll:true});
  }

  reveal() {
    const stage=document.querySelector('.preview').getBoundingClientRect();
    if(stage.top>=-16 || stage.height===0) return;
    document.querySelector('.workbench').scrollIntoView({block:'start',behavior:'instant'});
    if(this.inspecting) this.$('frame-chart').focus({preventScroll:true});
  }

  edit(scene,view,time,{speed,output}={},original) {
    this.snapshot();
    this.backup=this.previous;
    this.$('previous-edit').hidden=false;
    this.$('film-original').hidden=!original;
    this.$('film-original').onclick=original?()=>this.editor.inspectOriginal(original):null;
    this.$('previous-edit').querySelector('span').textContent=output?'正在编辑动图的原始时序':'正在编辑导入的时序';
    this.leave({scene,view,time,speed,output,playing:false});
    this.reveal();
  }

  undo() {
    this.$('previous-edit').hidden=true;
    this.$('film-original').onclick=null;
    this.editor.restore(this.backup);
    this.backup=null;
  }

  append(incoming,selection=0,point) {
    const list=this.traces.slice();
    const bytes=list.map(t=>JSON.stringify(MotionData.documentOf(t)));
    const indices=[];
    for(const trace of incoming) {
      const id=JSON.stringify(MotionData.documentOf(trace));
      let index=bytes.indexOf(id);
      if(index<0) {
        index=list.length;
        list.push(trace);
        bytes.push(id);
      }
      indices.push(index);
    }
    if(list.length>MotionTrace.maxFiles) throw Error('最多保留八份记录，请先移除其他记录');
    this.snapshot();
    this.traces=list;
    const mapped=point && new MotionTrace.FramePoint(list[indices[incoming.indexOf(point.source)]],point.index);
    this.present(indices[selection],mapped);
    this.reveal();
  }

  remove(all) {
    this.pause();
    if(all) this.traces.length=0;
    else this.traces.splice(this.selection,1);
    if(this.traces.length) {
      this.present(Math.min(this.traces.length-1,this.selection));
      this.reveal();
    }
    else {
      this.selection=0;
      this.cursor=0;
      this.point=this.records=this.gap=this.gapSource=null;
      this.plates.clear();
      this.graph.trace=null;
      this.graph.data=this.graph.axis=this.graph.y=this.stats=this.currentPhase=null;
      this.$('pick-trace').replaceChildren();
      this.$('phases').tBodies[0].replaceChildren();
      this.$('traces').tBodies[0].replaceChildren();
      this.handoff();
      this.reveal();
    }
  }

  change(next) {
    const trace=this.traces[next];
    const aligned=MotionData.key(this.trace.scene)===MotionData.key(trace.scene);
    this.present(next,aligned?this.point:null);
  }

  present(index,point,zoom,anchor) {
    this.pause();
    this.mode(true,true);
    this.selection=index;
    const trace=this.trace;
    const key=MotionData.key(trace.scene);
    this.cursor=point?point.match(trace):trace.peak;
    this.stats=MotionData.analyze(trace,this.hz);
    this.group=[];
    const choices=this.$('pick-trace');
    choices.replaceChildren();
    this.traces.forEach((other,i)=>{
      const label=other.sample?'模拟器样本':'本地记录';
      choices.add(new Option((i+1)+'　'+art.label(other.style)+'　'+label+'　'+
        (other.scene.end/1000).toFixed(3)+' s',i));
      if(MotionData.key(other.scene)===key) this.group.push(i);
    });
    this.records=this.group.map(i=>this.traces[i]);
    this.gapSource=this.gap=null;
    this.$('alignment').hidden=this.$('save-comparison').hidden=this.records.length<2;
    choices.value=index;
    this.$('pick-budget').value=this.hz;
    this.overview();
    this.tables();
    if(trace.frames.length===1) this.pair.choose(0);
    this.editor.show(trace.scene,this.time,trace.style);
    this.graph.load(trace,this.stats,this.cursor,zoom,anchor);
    this.select(this.cursor,point);
  }

  // Only a validated source record, never file names or computed results,
  // crosses the boundary when the user saves a report and reopens it.
  saved() {
    if(!this.inspecting) return null;
    return {
      items:this.traces.map(t=>t.sample?t.style:MotionData.documentOf(t)),
      selection:this.selection,cursor:this.cursor,hz:this.hz,zoom:this.graph.zoom,
      ...MotionData.referenceOf(this.traces,this.point),events:this.events.saved(),
      comparison:this.pair.mode,divider:this.pair.split.valueAsNumber,anchor:this.graph.anchor
    };
  }

  restore(report) {
    // A shared report can carry a single style instead of the entire gallery.
    const example=style=>this.examples.find(value=>value.style===MotionTrace.ids[style]);
    const traces=report.items.map(item=>typeof item==='number'?this.sample(example(item)):
      MotionData.traceFrom(item,this.editor.ready));
    this.snapshot();
    this.traces=traces;
    this.hz=report.hz;
    this.pair.choose(report.comparison??0);
    this.pair.divide(report.divider??50);
    const point=report.referenceRecord===undefined?
      new MotionTrace.FramePoint(traces[report.selection],report.cursor):MotionData.referenceFrom(traces,report);
    this.present(report.selection,point,report.zoom,report.anchor);
    if(report.events) this.events.open(this.records,this.trace,report.events);
    else if(this.trace!==point.source) this.plates.lead();
  }

  value(id,ns,unit='ms') {
    const cell=this.$(id);
    if(!cell.firstChild) {
      const small=document.createElement('small');
      small.textContent=' '+unit;
      cell.append(document.createTextNode(''),small);
    }
    cell.firstChild.data=MotionData.milliseconds(ns);
    cell.lastChild.hidden=ns<0;
  }

  overview() {
    const $=this.$,trace=this.trace,d=this.stats;
    $('matched').textContent=d.count;
    this.value('median',d.median);
    this.value('percentile',d.p95);
    $('count-late').textContent=d.compared?d.late.length+' / '+d.compared:'—';
    $('count-late').classList.toggle('over',d.late.length>0);
    $('limit-name').textContent=this.hz?'模拟超时':'实测超时';
    const legend=$('chart-key').children;
    legend[1].textContent=this.hz?'模拟预算':'系统预算';
    legend[1].hidden=legend[2].hidden=!d.compared;
    $('jump-late').hidden=!d.compared;
    $('jump-late').disabled=!d.late.length;
    $('jump-late').textContent=d.late.length?'下一个超时帧':'预算内';
    const note=[
      (trace.sample?'Android API '+trace.api+' 模拟器样本。':''),
      '窗口绘制 '+trace.drawings+' 次，匹配 '+d.count+' 帧。',
      trace.drawings>d.count?'另有 '+(trace.drawings-d.count)+' 次绘制缺少对应记录。':'',
      trace.droppedReports?'系统回调丢弃 '+trace.droppedReports+' 份报告。':'',
      'P95 指耗时从低到高排序后的第 95 百分位。',
      this.hz?'模拟预算为每帧 '+(1000/this.hz).toFixed(2)+' ms，原始记录保留系统预算。':
        d.compared?'超时统计窗口总耗时达到或超过系统预算的帧。':'此记录可选用模拟刷新率比较帧耗时。',
      '采样偏移从首个实测帧起算。窗口总耗时、绘制与 GPU 分别读数。'
    ];
    $('measurement-note').textContent=note.join('');
  }

  tables() {
    const $=this.$,t=this.trace;
    const ms=MotionData.milliseconds;
    const over=data=>data.compared?data.late.length:'—';
    const reveal=()=>this.reveal();
    function add(table,label,items,select,tone) {
      const row=table.insertRow();
      const head=document.createElement('th');
      head.scope='row';
      row.append(head);
      const button=document.createElement('button');
      button.textContent=label;
      if(tone) button.style.setProperty('--tone',tone);
      head.append(button);
      if(select) row.onclick=()=>{ select(); reveal(); };
      else button.disabled=true;
      for(const value of items) row.insertCell().textContent=value;
      return row;
    }
    const phases=$('phases').tBodies[0],styles=$('traces').tBodies[0];
    phases.replaceChildren();
    styles.replaceChildren();
    this.currentPhase=null;
    for(const p of this.stats.segments) {
      const link=p.count?()=>this.jump(p.peak):null;
      p.row=add(phases,p.title,[(p.start/1000).toFixed(3)+' s',p.count,ms(p.p95),over(p)],link,p.color);
    }
    const data=this.group.map(i=>i===this.selection?this.stats:MotionData.analyze(this.traces[i],this.hz));
    const max=Math.max(...data.map(d=>d.p95));
    const label=this.group.length<this.traces.length?'同组 '+this.group.length+' / '+this.traces.length+' 份':
      '共 '+this.group.length+' 份';
    $('group-meta').textContent=label+'，时长 '+(t.scene.end/1000).toFixed(3)+' s';
    this.group.forEach((i,n)=>{
      const other=this.traces[i],d=data[n];
      const row=add(styles,(i+1)+' '+art.label(other.style),['API '+other.api,d.count,ms(d.p95),over(d)],()=>{
        if(i===this.selection) this.jump(d.peak);
        else {
          this.change(i);
          styles.rows[n].querySelector('button').focus({preventScroll:true});
        }
      });
      row.classList.toggle('current',i===this.selection);
      row.querySelector('button').setAttribute('aria-pressed',i===this.selection);
      row.cells[3].classList.add('meter');
      row.cells[3].style.setProperty('--ratio',(max?d.p95/max*94:0)+'%');
    });
  }

  alignment() {
    if(this.records.length<2) return;
    const $=this.$,{source,index,time}=this.point;
    if(source!==this.gapSource) {
      this.gapSource=source;
      this.gap=MotionData.widestGap(this.records,source);
      $('max-gap').textContent=this.gap?'最大偏差 '+this.gap.distance+' ms':'采样时刻一致';
    }
    const own=source===this.trace;
    $('reference-name').textContent='基准　'+(this.traces.indexOf(source)+1)+' '+art.label(source.style)+
      ' 第 '+(index+1)+' 帧　'+(time/1000).toFixed(3)+' s';
    $('sample-skew').textContent=own?'':this.point.offset(this.time);
    $('sample-skew').classList.toggle('over',time!==this.time);
    $('back-to-reference').hidden=own;
    $('max-gap').disabled=!this.gap || (this.gap.other===this.trace && this.gap.point.index===index);
  }

  select(i,point) {
    this.cursor=i;
    this.point=point||new MotionTrace.FramePoint(this.trace,i);
    this.alignment();
    this.plates.show(this.point,this.trace,i);
    const $=this.$;
    const {frames}=this.trace;
    const row=frames[i];
    this.editor.position(row[0]);
    this.graph.select(i);
    this.pair.update(this.trace,i);
    $('older').disabled=i===0;
    $('newer').disabled=i===frames.length-1;
    $('run-trace').disabled=frames.length<2;
    $('jump-peak').disabled=i===this.stats.peak;
    $('jump-late').disabled=this.stats.late.length===0 ||
      (this.stats.late.length===1 && this.stats.late[0]===i);
    $('frame-count').textContent=(i+1)+' / '+frames.length;
    this.value('total-ms',row[2]);
    this.value('draw-ms',row[4]);
    this.value('gpu-ms',row[5]);
    this.value('deadline-ms',row[3]);
    this.value('offset-ms',row[1]);
    $('total-ms').classList.toggle('over',MotionData.missed(row,this.hz));
    const phase=this.stats.segments.find(p=>i>=p.first && i<p.stop);
    if(phase!==this.currentPhase) {
      this.currentPhase?.row.classList.remove('current');
      this.currentPhase=phase;
      phase.row.classList.add('current');
    }
  }

  jump(index) {
    this.pause();
    this.select(MotionStory.clamp(index,0,this.trace.frames.length-1));
  }

  pause() {
    cancelAnimationFrame(this.frame);
    this.playing=false;
    const btn=this.$('run-trace');
    btn.querySelector('use').setAttribute('href','#start');
    btn.setAttribute('aria-label','播放记录');
  }

  // Pace the replay by measured VSYNC offsets. The renderer always receives
  // the logical animation time attached to the selected frame.
  toggle() {
    if(this.playing) return this.pause();
    const {frames}=this.trace;
    if(frames.length<2) return;
    if(this.cursor===frames.length-1) this.select(0);
    const origin=performance.now(),start=frames[this.cursor][1];
    this.playing=true;
    const btn=this.$('run-trace');
    btn.querySelector('use').setAttribute('href','#stop');
    btn.setAttribute('aria-label','暂停记录');
    const tick=now=>{
      const offset=start+(now-origin)*1e6;
      let next=this.cursor;
      while(next+1<frames.length && frames[next+1][1]<=offset) next++;
      if(next!==this.cursor) this.select(next);
      if(next===frames.length-1) this.pause();
      else this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }

  keydown(e) {
    if(!this.inspecting || e.target.closest('select,input,[role="slider"]')) return;
    if(e.code==='Space' && !e.target.closest('button')) {
      e.preventDefault();
      this.toggle();
    } else if(e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault();
      this.jump(this.cursor+(e.key==='ArrowLeft'?-1:1));
    } else if(e.key==='Escape') this.leave();
  }
}
