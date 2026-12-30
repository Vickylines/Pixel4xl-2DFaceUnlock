// Android export and FrameTimeline occupy two clocks. Columns 0-5 are the
// original window export. Columns 9-12 share the same relative Perfetto clock.
globalThis.Presentation = (() => {
  'use strict';
  const names = ['面容光环','灵动岛','聚焦','轻锁'];
  const styles = [0,1,5,6];
  const columns = ['positionMs','offsetNs','totalNs','deadlineNs','drawNs','gpuNs',
    'status','surfaceToken','displayToken','appStartNs','appEndNs','displayStartNs','displayEndNs',
    'onTimeFinish','presentType','jankType','displayPresentType','displayJankType','predictionType'];
  const labels = [6,14,15,16,17,18];
  const statuses = {presented:'已呈现',dropped:'系统丢弃',unknown:'状态缺失',ambiguous:'多条对应',
    window:'窗口记录缺失',callback:'回调缺失',surface:'应用记录缺失',compositor:'合成记录缺失'};
  const stages = ['扫描','失败','重试','成功'];
  const int = Number.isSafeInteger;
  const eq = (a,b) => Array.isArray(a) && a.length===b.length && a.every((v,i)=>v===b[i]);
  const valid = value => { if(!value) throw Error('请选择由帧时间线工具导出的 presentation.json'); };
  const rank = (xs,p) => xs.length ? xs[Math.ceil(xs.length*p/100)-1] : null;
  const phase = (run,t) => t<run.failureMs?0:t<run.retryMs?1:t<run.successMs?2:3;
  const code = (run,row,column=6) => row[column]===null ? null : run.labels[row[column]];
  const shown = (run,row) => code(run,row)==='presented';

  function examine(run,entry){
    const rows=entry.rows, retry=[], shownRetry=[], times=[];
    let previous=-1,offset=-1,late=0,budget=0,over=0,dropped=0,slowest=-1,longest=-1;
    valid(Array.isArray(rows) && rows.length && rows.length<=5000 && int(entry.drawings) &&
      entry.drawings>=rows.length && int(entry.droppedReports) && entry.droppedReports>=0);
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      valid(Array.isArray(r) && r.length===columns.length && r.every(v=>v===null||int(v)) &&
        r.slice(0,6).every(int) && r[0]>=0 && r[0]>=previous && r[0]<=run.durationMs &&
        (!i?r[1]===0:r[1]>offset) && r[2]>=0 && r[3]>=-1 && r[4]>=-1 && r[5]>=-1 &&
        labels.every(k=>r[k]===null||(r[k]>=0&&r[k]<run.labels.length)) &&
        Object.hasOwn(statuses,code(run,r)));
      previous=r[0]; offset=r[1];
      const event=phase(run,previous)===2;
      if(event)retry.push(i);
      if(r[3]>0){budget++; if(r[2]>=r[3])over++;}
      if(code(run,r)==='dropped')dropped++;
      if(!shown(run,r))continue;
      valid(r.slice(7,13).every(int)&&r[10]>=r[9]&&r[12]>=r[11]&&r[12]>=r[9] &&
        [14,16].every(k=>['On-time Present','Early Present','Late Present'].includes(code(run,r,k))));
      const ns=r[12]-r[9];
      times.push(ns);
      if(ns>longest){slowest=i;longest=ns;}
      if(event)shownRetry.push(i);
      if(r[13]===1&&code(run,r,14)==='Late Present')late++;
    }
    times.sort((a,b)=>a-b);
    const after=rows.findIndex(r=>r[0]>=run.successMs);
    return {entry,run,rows,style:styles.indexOf(entry.style),retry,shownRetry,
      focus:shownRetry[0]??retry[0]??(after>=0?after:rows.length-1),
      presented:times.length,dropped,gaps:rows.length-times.length-dropped,late,budget,over,
      median:rank(times,50),p95:rank(times,95),slowest};
  }

  function study(raw){
    const runs=Array.isArray(raw)?raw:[raw];
    valid(runs.length && runs.length<=90);
    const sheets=[],rates=new Map();
    let frames=0,presented=0,dropped=0;
    for(const run of runs){
      valid(run?.format==='motion-presentation' && run.version===1 && eq(run.columns,columns) &&
        eq(run.textColumns,labels) && Array.isArray(run.labels) && run.labels.length<=300 &&
        run.labels.every(v=>typeof v==='string' && v.length<=240) &&
        [run.api,run.hz,run.mode,run.number,run.failureMs,run.retryMs,run.successMs,
          run.horizonMs,run.durationMs,run.selectedRecord,run.referenceRecord,run.referenceFrame].every(int) &&
        run.selectedRecord>=1 && run.selectedRecord<=4 && run.referenceRecord>=1 &&
        run.referenceRecord<=4 && run.referenceFrame>=1 &&
        run.api>=31 && run.hz>=1 && run.hz<=480 && run.mode>=1 && run.mode<=480 && run.number>0 &&
        run.failureMs>=0 && run.retryMs-run.failureMs>=650 && run.successMs-run.retryMs===8 &&
        run.horizonMs>=run.successMs && run.horizonMs<=37780 && run.durationMs===Math.max(run.horizonMs,run.successMs+1780) &&
        Array.isArray(run.windows) && run.windows.length===4 &&
        styles.every(style=>run.windows.some(w=>w?.style===style)));
      // Android comparisons number both records and frames starting at 1.
      valid(run.referenceFrame<=run.windows[run.referenceRecord-1].rows?.length);
      const key=run.hz+'/'+run.mode;
      if(!rates.has(key))rates.set(key,{key,hz:run.hz,mode:run.mode,groups:new Map()});
      const {groups}=rates.get(key);
      if(!groups.has(run.retryMs))groups.set(run.retryMs,[]);
      const group=groups.get(run.retryMs);
      valid(!group.some(x=>x.run.number===run.number));
      for(const id of styles){
        const item=examine(run,run.windows.find(w=>w.style===id));
        item.index=sheets.length;
        frames+=item.rows.length; presented+=item.presented; dropped+=item.dropped;
        group.push(item);
        sheets.push(item);
      }
    }
    const ordered=Array.from(rates.values()).sort((a,b)=>a.hz-b.hz||a.mode-b.mode);
    const starts=[...new Set(runs.map(x=>x.retryMs))].sort((a,b)=>a-b);
    for(const {groups} of ordered) for(const group of groups.values())
      group.sort((a,b)=>a.run.number-b.run.number||a.style-b.style);
    return {rates:ordered,starts,sheets,frames,presented,dropped,gaps:frames-presented-dropped};
  }

  function summary(group){
    let hits=0,absent=0,uncertain=0,dropped=0;
    for(const item of group){
      if(item.shownRetry.length)hits++;
      else if(!item.retry.length)absent++;
      else if(item.retry.every(i=>code(item.run,item.rows[i])==='dropped'))dropped++;
      else uncertain++;
    }
    return {hits,absent,uncertain,dropped,total:group.length};
  }

  // Marks in this inset share the actual millisecond axis. Keep at least one
  // adjacent frame on both sides of the retry interval whenever one exists.
  function aroundRetry(items){
    const {retryMs,successMs}=items[0].run;
    const tracks=items.map(item=>{
      const before=item.rows.findLastIndex(r=>r[0]<retryMs);
      const after=item.rows.findIndex(r=>r[0]>=successMs);
      const from=Math.max(0,before),to=after<0?item.rows.length-1:after;
      return {item,from,to,rows:item.rows.slice(from,to+1)};
    });
    const low=Math.min(retryMs-12,...tracks.map(t=>t.rows[0][0]))-3;
    const high=Math.max(successMs+12,...tracks.map(t=>t.rows.at(-1)[0]))+3;
    const x=time=>100*(time-low)/(high-low);
    return {tracks,x,low,high};
  }

  function comparison(run){
    // The original key order is part of the byte-for-byte Android round trip.
    const records=run.windows.map(({style,drawings,droppedReports,rows})=>({
      format:'motion-frames',version:2,failureMs:run.failureMs,retryMs:run.retryMs,
      successMs:run.successMs,horizonMs:run.horizonMs,style,api:run.api,durationMs:run.durationMs,
      drawings,droppedReports,columns:columns.slice(0,6),frames:rows.map(r=>r.slice(0,6))
    }));
    return {format:'motion-comparison',version:1,selectedRecord:run.selectedRecord,
      referenceRecord:run.referenceRecord,referenceFrame:run.referenceFrame,records};
  }

  // Built-in data only. Store differences between adjacent timestamps and
  // tokens so repeated frame intervals compress well. JSON exports stay absolute.
  function deltas(runs,decode){
    for(const run of runs)for(const {rows} of run.windows){
      for(const column of [0,1,7,8,9,10,11,12]){
        let last=0;
        for(const row of rows){
          const value=row[column];
          if(value===null)continue;
          row[column]=decode?last+value:value-last;
          last=decode?row[column]:value;
        }
      }
    }
    return runs;
  }

  function portable(data){
    // Keep the recording, discard unrelated fields from an imported document.
    const runs=Array.isArray(data)?data:[data];
    return runs.map(run=>{
      const fields=['format','version','columns','textColumns','labels','api','durationMs','horizonMs',
        'failureMs','retryMs','successMs','mode','hz','number','selectedRecord','referenceRecord','referenceFrame'];
      const record=Object.fromEntries(fields.map(key=>[key,run[key]]));
      if(typeof run.windowSha256==='string' && /^[0-9a-f]{64}$/.test(run.windowSha256))
        record.windowSha256=run.windowSha256;
      record.windows=run.windows.map(({style,drawings,droppedReports,rows})=>({style,drawings,droppedReports,rows}));
      return record;
    });
  }

  function csv(items){
    const header=['modeHz','renderHz','capture','style','retryMs','successMs','frame','phase',...columns,'latencyNs'];
    const lines=[header.join(',')];
    const field=v=>typeof v==='string'?'"'+v.replace(/^(?=\s*[=+@\-]|[\t\r\n])/,"'").replaceAll('"','""')+'"':v;
    for(const item of items){
      const {run,entry}=item;
      item.rows.forEach((r,i)=>{
        const values=r.slice();
        for(const k of labels)values[k]=code(run,r,k);
        const delay=shown(run,r)?r[12]-r[9]:null;
        lines.push([run.mode,run.hz,run.number,entry.style,run.retryMs,run.successMs,i+1,
          phase(run,r[0]),...values,delay].map(field).join(','));
      });
    }
    return '\ufeff'+lines.join('\r\n')+'\r\n';
  }
  return {names,styles,stages,columns,phase,code,shown,statuses,study,summary,aroundRetry,comparison,deltas,portable,csv};
})();
