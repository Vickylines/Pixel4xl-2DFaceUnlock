// Small numeric documents shared with the Android player. Keep file names and
// unrecognized metadata out of saved HTML and tabular exports.
globalThis.MotionData=(()=>{
  const {ids,columns,maxFiles,maxFileBytes}=MotionTrace;
  const {repeat,postroll,maxHorizon,phases}=MotionStory;
  const sceneSize=4096;
  const rates=[0,60,90,120];
  const key=s=>[s.failure,s.retry,s.success,s.horizon].join('/');
  const milliseconds=ns=>ns<0?'—':(Math.round(ns/10000)/100).toFixed(2);
  const decodeCues=(v,ready)=>{
    const {failureMs:failure,retryMs:retry,successMs:success,horizonMs:horizon,durationMs:end}=v;
    if(![failure,retry,success,horizon,end].every(Number.isSafeInteger) ||
        horizon<3000 || horizon>maxHorizon || success<0 || success>horizon ||
        end!==Math.max(horizon,success+postroll)) throw Error('请检查成功时刻和播放长度');
    if(!(failure===-1 && retry===-1) && !(failure>=0 && retry-failure>=ready && retry<=success))
      throw Error('请检查失败、重试和成功的时间顺序');
    return {failure,retry,success,horizon,end};
  };
  const cues=s=>({failureMs:s.failure,retryMs:s.retry,successMs:s.success,horizonMs:s.horizon,durationMs:s.end});
  const documentFor=(scene,style)=>({format:'motion-scene',version:1,style:ids[style],...cues(scene)});
  function sceneFrom(v,ready) {
    if(v?.format!=='motion-scene' || v.version!==1 || !ids.includes(v.style) || Object.keys(v).length!==8)
      throw Error('请选择动画实验室导出的时序 JSON');
    return {scene:decodeCues(v,ready),style:ids.indexOf(v.style)};
  }
  function loopDocument(scene,style,columns,coverMs,{fps,aligned,rate}) {
    return {format:'motion-loop',version:1,...cues(scene),style:style===-1?-1:ids[style],
      columns,coverMs,fps,aligned,rate};
  }
  function loopFrom(v,ready) {
    if(v?.format!=='motion-loop' || v.version!==1) throw Error('请选择动画实验室导出的原始动图');
    const {style,columns,coverMs:time,fps,aligned,rate}=v;
    const scene=decodeCues(v,ready);
    const layout=style===-1?columns===2 || columns===4:columns===1 && ids.includes(style);
    if(!layout || ![15,30].includes(fps) || typeof aligned!=='boolean' || ![.25,.5,1,2].includes(rate)
        || !Number.isSafeInteger(time) || time<0 || time>scene.end) throw Error('请检查动图的画面和采样设置');
    return {scene,style:ids.indexOf(style),time,speed:rate,output:{fps,aligned,columns}};
  }
  const traceFrom=(v,ready)=>MotionTrace.read(v,'',row=>row.version===1?repeat():decodeCues(row,ready));
  function documentOf(trace) {
    const {api,style,frames,drawings,droppedReports,scene}=trace;
    const timing=key(scene)===key(repeat())?{version:1,durationMs:scene.end}:{version:2,...cues(scene)};
    return {format:'motion-frames',...timing,style:ids[style],api,drawings,droppedReports,columns,frames};
  }
  const {referenceOf,referenceFrom}=MotionTrace;
  // Largest distance from any sample in the chosen run to its closest
  // counterpart in another run. Prefer the earlier sample in a tie.
  function widestGap(traces,source) {
    let gap=null;
    for(const other of traces) {
      if(other===source) continue;
      for(let i=0;i<source.positions.length;i++) {
        const ms=source.positions[i],j=MotionTrace.nearest(other.positions,ms);
        const distance=Math.abs(ms-other.positions[j]);
        if(distance && (!gap || distance>gap.distance))
          gap={distance,other,point:new MotionTrace.FramePoint(source,i)};
      }
    }
    return gap;
  }
  function comparisonOf(traces,current,point) {
    return {format:'motion-comparison',version:1,selectedRecord:traces.indexOf(current)+1,
      ...referenceOf(traces,point),records:traces.map(documentOf)};
  }
  function comparisonFrom(value,ready) {
    const group=MotionTrace.comparisonFrom(value,row=>traceFrom(row,ready));
    const scene=key(group.traces[0].scene);
    if(group.traces.some(t=>key(t.scene)!==scene)) throw Error('同组记录应使用相同的时序');
    return group;
  }
  async function open(files,ready) {
    if(!files.length || files.length>maxFiles) throw Error('一次可以打开一份时序或最多八份帧记录');
    const movies=files.filter(file=>/\.(?:a?png)$/i.test(file.name) || /^image\/a?png$/.test(file.type));
    if(movies.length) {
      if(files.length===2 && movies.length===2) return {movies};
      if(files.length!==1) throw Error('请单独打开一份动图，或同时选择两份动图进行对照');
      return loopFrom(await MotionPng.readSettings(movies[0]),ready);
    }
    const traces=[];
    for(const file of files) {
      if(file.size>maxFiles*maxFileBytes) throw Error('整组记录最多 16 MB');
      if(files.length>1 && file.size>maxFileBytes) throw Error('每份帧记录最多 2 MB');
      let value,source;
      try {
        source=await file.text();
        value=JSON.parse(source);
      } catch { throw Error('请选择完整的 JSON 文件'); }
      if(value?.format==='motion-comparison') {
        if(files.length!==1) throw Error('请单独打开整组记录');
        return comparisonFrom(value,ready);
      }
      if(file.size>maxFileBytes) throw Error('每份帧记录最多 2 MB');
      if(value?.format==='motion-scene') {
        if(files.length!==1) throw Error('时序文件请单独打开。比较性能时请选择帧记录');
        // The scene schema is flat and its sole string is the format tag.
        if(file.size>sceneSize || source.split(':').length!==9) throw Error('请检查时序文件的大小和字段');
        return sceneFrom(value,ready);
      }
      traces.push(traceFrom(value,ready));
    }
    return {traces};
  }

  // Android supplies deadlineNs per frame starting with API 31. A selected
  // refresh rate changes the comparison only, never the source samples.
  const budget=(row,hz)=>hz?1e9/hz:row[3];
  const missed=(row,hz)=>budget(row,hz)>0 && row[2]>=budget(row,hz);
  const rank=(sorted,p)=>sorted.length?sorted[Math.ceil(sorted.length*p/100)-1]:-1;

  function stats(frames,first,stop,hz) {
    let peak=-1,compared=0;
    const totals=[],draws=[],gpus=[],late=[];
    for(let i=first;i<stop;i++) {
      const row=frames[i];
      totals.push(row[2]);
      if(row[4]>=0) draws.push(row[4]);
      if(row[5]>=0) gpus.push(row[5]);
      if(peak<0 || row[2]>frames[peak][2]) peak=i;
      if(budget(row,hz)>0) {
        compared++;
        if(missed(row,hz)) late.push(i);
      }
    }
    for(const list of [totals,draws,gpus]) list.sort((a,b)=>a-b);
    return {first,stop,count:stop-first,peak,compared,late,median:rank(totals,50),p95:rank(totals,95),
      draw95:rank(draws,95),gpu95:rank(gpus,95)};
  }

  function analyze(trace,hz=0) {
    if(!rates.includes(hz)) throw Error('请选择系统预算或模拟刷新率');
    const {scene,frames}=trace;
    const segments=phases(scene);
    let cursor=0;
    for(const [i,phase] of segments.entries()) {
      const from=cursor;
      if(i===segments.length-1) cursor=frames.length;
      else while(cursor<frames.length && frames[cursor][0]<phase.end) cursor++;
      Object.assign(phase,stats(frames,from,cursor,hz));
    }
    return {hz,segments,...stats(frames,0,frames.length,hz)};
  }

  function csv(trace,hz=0) {
    const rows=[[...columns,'phase','atOrAboveDeadline',...(hz?['simulatedHz','atOrAboveSimulatedBudget']:[])]];
    for(const {key,first,stop} of analyze(trace,hz).segments) {
      for(let i=first;i<stop;i++) {
        const frame=trace.frames[i];
        rows.push([...frame,key,frame[3]>0?Number(missed(frame,0)):'',
          ...(hz?[hz,Number(missed(frame,hz))]:[])]);
      }
    }
    return rows.map(row=>row.join(',')).join('\r\n')+'\r\n';
  }

  return {rates,key,milliseconds,documentFor,sceneFrom,loopDocument,loopFrom,traceFrom,documentOf,referenceOf,referenceFrom,
    comparisonOf,comparisonFrom,widestGap,open,budget,missed,analyze,csv};
})();
