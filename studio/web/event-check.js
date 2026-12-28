class EventCheck {
  constructor({ready,save,saveReport,jump,edit}) {
    this.ready=ready;
    this.jump=jump;
    this.edit=edit;
    const $=id=>document.getElementById('event-'+id);
    this.$=$;
    $('close').onclick=()=>$('check').close();
    $('fps').onchange=()=>this.update();
    $('save').onclick=saveReport;
    $('csv').onclick=()=>{
      const content=MotionCoverage.csv(this.report);
      save(new Blob([content],{type:'text/csv;charset=utf-8'}),'事件采样-'+this.report.fps+'fps.csv');
    };
    $('check').addEventListener('close',()=>{
      if($('check').open) return;
      this.records=this.report=null;
      $('rows').replaceChildren();
      $('jumps').replaceChildren();
    });
  }

  open(records,trace,view={}) {
    const $=this.$;
    this.records=records;
    this.row=view.row??records.indexOf(trace);
    this.key=view.key??(trace.scene.retry>=0?'retry':'success');
    $('fps').value=String(view.fps??15);
    $('options').replaceChildren();
    for(const event of MotionCoverage.intervals(trace.scene,this.ready)) {
      const option=document.createElement('button');
      option.textContent=event.label;
      option.dataset.event=event.key;
      option.onclick=()=>{this.key=event.key;this.render();};
      $('options').append(option);
    }
    this.update();
    $('check').showModal();
    $('check').querySelector('.event-body').scrollTop=0;
  }

  saved() {
    if(this.$('check').open) return {key:this.key,row:this.row,fps:this.report.fps};
  }

  update() {
    this.report=MotionCoverage.compare(this.records,this.ready,Number(this.$('fps').value));
    this.render();
  }

  name(row) {
    return row.trace?row.record+'  '+art.label(row.trace.style):row.kind==='uniform'?'等间隔':'对齐事件';
  }

  render() {
    const $=this.$,{scene,windows,rows}=this.report;
    this.event=windows.find(e=>e.keys.includes(this.key));
    const {key,at,until,matches}=this.event;
    for(const b of $('options').children) b.setAttribute('aria-pressed',String(b.dataset.event===key));
    const seconds=ms=>(ms/1000).toFixed(3)+' s';
    $('window').textContent=seconds(at)+' 至 '+seconds(until)+'，共 '+(until-at)+' ms';
    const total=this.records.length;
    const count=matches.slice(0,total).filter(m=>m.count).length;
    $('coverage').textContent=total+' 份记录中有 '+count+' 份采到这一段';
    const radius=until-at<=40?60:300;
    const left=Math.max(0,at-radius),right=Math.min(scene.end,at+radius);
    const x=t=>(t-left)*100/(right-left)+'%';
    $('left').textContent=seconds(left);
    $('right').textContent=seconds(right);
    const body=$('rows');
    body.style.setProperty('--from',x(at));
    body.style.setProperty('--to',x(Math.min(right,until)));
    body.replaceChildren();
    rows.forEach((row,i)=>{
      const button=document.createElement('button'), match=matches[i];
      button.dataset.source=row.kind;
      const name=document.createElement('span');
      name.textContent=this.name(row);
      const track=document.createElement('span');
      track.className='event-track';
      track.setAttribute('aria-hidden','true');
      let last=-1;
      for(const [j,t] of row.positions.entries()) {
        if(t<left || t===last) continue;
        if(t>right) break;
        last=t;
        const dot=document.createElement('i');
        dot.style.left=x(t);
        if(j===match.index) dot.className='hit';
        else if(t>=at && (t<until || key==='success')) dot.className='during';
        track.append(dot);
      }
      const status=document.createElement('strong');
      status.textContent=match.count?match.delay?'+'+match.delay+' ms':'起点命中':
        match.status==='skipped'?'跨过区间':'区间外';
      const detail=document.createElement('small');
      detail.textContent=match.count+' 帧';
      status.append(detail);
      status.classList.toggle('miss',!match.count);
      button.append(name,track,status);
      button.onclick=()=>{this.row=i;this.describe();};
      body.append(button);
    });
    this.describe();
  }

  describe() {
    const $=this.$,event=this.event,m=event.matches[this.row];
    const {fps,rows}=this.report,row=rows[this.row],{positions}=row;
    for(const [i,button] of Array.from($('rows').children).entries())
      button.setAttribute('aria-pressed',String(i===this.row));
    const stamp=i=>'第 '+(i+1)+' 帧（'+positions[i]+' ms）';
    let note;
    if(m.count) note=stamp(m.index)+'采到了'+event.label+'，'+
      (m.delay?'距起点 '+m.delay+' ms。':'正好落在起点。');
    else if(m.status==='skipped') note=stamp(m.before)+'和'+stamp(m.after)+'之间跨过了'+event.label+'。';
    else note=m.before<0?'首帧在这段区间之后。':'末帧早于事件起点。';
    $('description').textContent=this.name(row)+'　'+note;
    const jumps=$('jumps');
    jumps.replaceChildren();
    const add=(label,activate)=>{
      const button=document.createElement('button');
      button.textContent=label;
      button.onclick=()=>{ $('check').close(); activate(); };
      jumps.append(button);
    };
    if(row.trace) {
      const visit=(label,i)=>{
        if(i>=0) add(label+' '+positions[i]+' ms',()=>this.jump(row.trace,i));
      };
      visit('区间前',m.before);
      visit('首帧',m.index);
      visit('区间后',m.after);
    } else {
      add('按此方式导出动图',()=>this.edit(event.at,fps,row.kind==='aligned'));
    }
  }
}
