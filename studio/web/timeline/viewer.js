(async () => {
  'use strict';
  const api=Presentation;
  const $=id=>document.getElementById(id);
  const put=(id,v)=>{$(id).textContent=v;};
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const label=(node,name)=>node.setAttribute('aria-label',name);
  const press=(node,yes)=>node.setAttribute('aria-pressed',String(yes));
  const fmt=n=>n.toLocaleString('en-US');
  const ms=n=>n===null||n<0?'—':(n/1e6).toFixed(2)+' ms';
  const atClock=t=>fmt(t)+' ms';
  const sample=node=>JSON.parse($(node).textContent);
  const base=document.documentElement.cloneNode(true);
  const seed=sample('selection');
  async function embedded(){
    const node=$('runs');
    if(node.type==='application/json')return sample('runs');
    const binary=atob(node.textContent),bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    const input=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return api.deltas(await new Response(input).json(),true);
  }
  const [initial]=await Promise.all([embedded(),document.fonts.load('500 17px StudioHint','上滑重试')]);
  const ink=['#83caff','#ffae81','#9df9dc','#b1a7ff'];
  const lens=createLens({clock:atClock,download});
  const parts=['left','centre','right'].map(id=>{
    const node=$(id),canvas=node.querySelector('canvas');
    return {node,canvas,caption:node.lastElementChild,drawing:new StudioCanvas(canvas)};
  });
  let data,study,item,at,group,rate,alternate,custom=false,issue;
  const frameAt=(item,i)=>item.rows[i][0];
  const cycle=run=>Math.floor((run.number-1)/3)+1;

  function start(raw,index,frame,user=false){
    const next=api.study(raw);
    data=raw;
    study=next;
    custom=user;
    $('restore').hidden=raw===initial;
    put('restore',seed.imported?'返回原记录':'返回样本');
    const {sheets,rates,frames,presented,dropped,gaps}=study;
    put('count',sheets.length+' 次播放');
    put('source-note',(user?'导入的记录':'Android 15 模拟器实测')+'。'+sheets.length+
      ' 次播放，共 '+fmt(frames)+' 条窗口记录。'+fmt(presented)+' 条有完整呈现记录，系统丢弃 '+dropped+' 条，另外 '+gaps+' 条单列。');
    put('all','导出全部 '+fmt(frames)+' 帧 CSV');
    put('sample',(custom?'本机文件':'锁屏动画实验室')+'　'+rates.length+' 组显示设置　'+fmt(frames)+' 帧');
    const example=sheets.find(x=>x.run.mode===90&&x.run.hz===45&&x.run.retryMs===1920&&x.style===2);
    const paired=sheets.find(x=>x.run.mode===90&&x.run.hz===90&&x.run.retryMs===1920&&x.style===2);
    $('compare').hidden=user||!example||!paired;
    $('compare').onclick=()=>{select(example); reveal('strips');};
    put('lead',!user&&example&&paired?
      '同一台模拟器，屏幕保持 90 Hz。把应用渲染从 45 Hz 切到 90 Hz，看看第 1,922 毫秒多出的那一帧。':
      '选择渲染频率和重试起点，再从四款动画中选一次播放，逐帧查看应用绘制和系统合成。');
    issue=undefined;
    for(const status of ['dropped','ambiguous','unknown','window','callback','surface','compositor']){
      const match=sheets.find(x=>x.rows.some(r=>api.code(x.run,r)===status));
      if(match){
        issue={match,index:match.rows.findIndex(r=>api.code(match.run,r)===status)};
        put('pick-gap',status==='dropped'?'看系统丢帧':status==='ambiguous'?'看配对歧义':'看记录缺口');
        break;
      }
    }
    $('pick-gap').hidden=!issue;
    matrix();
    select(sheets[index]||example||sheets[0],frame);
    lens.restore(raw===initial?seed.lens:null,item,at);
    $('raw').open=raw===initial&&!!seed.raw;
    put('error','');
  }

  function matrix(){
    const table=$('columns').closest('table');
    table.style.minWidth=study.starts.length>3?(6+6*study.starts.length)+'rem':'';
    const head=el('tr');
    for(const name of ['渲染/屏幕',...study.starts.map(t=>atClock(t))]){
      const th=el('th',name);th.scope='col';head.append(th);
    }
    $('columns').replaceChildren(head);
    const lines=study.rates.map(({groups,hz,mode,key})=>{
      const row=el('tr'),title=el('th',undefined,'rate');title.scope='row';
      title.append(el('strong',String(hz)),' / '+mode);
      label(title,'渲染 '+hz+' Hz，屏幕模式 '+mode+' Hz');
      row.append(title);
      for(const t of study.starts){
        const cell=el('td'),list=groups.get(t);row.append(cell);
        if(!list){cell.textContent='—';continue;}
        const {hits,total}=api.summary(list);
        const button=el('button',hits+' / '+total,'cell');
        button.style.setProperty('--part',100*hits/total+'%');
        button.dataset.group=key+'/'+t;
        label(button,button.textContent+'，渲染 '+hz+' Hz，屏幕 '+mode+' Hz，重试从 '+t+' 毫秒开始');
        button.onclick=()=>select(peer(list));
        cell.append(button);
      }
      return row;
    });
    $('matrix').replaceChildren(...lines);
  }

  function peer(list){
    return list.find(x=>x.style===item.style&&cycle(x.run)===cycle(item.run))
      ||list.find(x=>x.style===item.style)||list[0];
  }

  function select(which,index,focus=false){
    item=which;
    const {run}=item;
    rate=study.rates.find(x=>x.hz===run.hz&&x.mode===run.mode);
    group=rate.groups.get(run.retryMs);
    alternate=study.rates.filter(x=>x!==rate&&x.mode===run.mode)
      .flatMap(x=>x.groups.get(run.retryMs)||[])
      .find(x=>x.style===item.style&&cycle(x.run)===cycle(run)&&x.run.failureMs===run.failureMs);
    for(const b of $('matrix').querySelectorAll('button'))press(b,b.dataset.group===rate.key+'/'+run.retryMs);
    put('group-title',rate.hz+' / '+rate.mode+' Hz　'+atClock(run.retryMs));
    const sum=api.summary(group);
    put('ratio',sum.hits+' / '+sum.total+' 次');
    put('rate-note','左列单位为 Hz。当前屏幕模式 '+rate.mode+' Hz，应用按 '+rate.hz+' Hz 渲染。');
    const text=[sum.hits+' 次呈现','跨过重试 '+sum.absent+' 次'];
    if(sum.uncertain)text.push(sum.uncertain+' 次记录缺口');
    if(sum.dropped)text.push(sum.dropped+' 次系统丢帧');
    put('group-status',text.join('，')+'。');
    const grid=$('grid');
    grid.replaceChildren(el('span','轮次'),...api.names.map(x=>el('span',x)));
    const rounds=new Map();
    for(const candidate of group){
      if(!rounds.has(candidate.run))rounds.set(candidate.run,[]);
      rounds.get(candidate.run).push(candidate);
    }
    for(const [take,candidates] of rounds){
      grid.append(el('span','第 '+cycle(take)+' 轮','round'+(take===run?' active':'')));
      for(const c of candidates){
        const arrived=c.shownRetry.length;
        const state=arrived?'呈现':c.retry.length?'单列':'跳过';
        const btn=el('button');
        btn.append(el('i',undefined,'dot '+(arrived?'hit':c.retry.length?'other':'skip')),state);
        btn.dataset.index=c.index;
        label(btn,'第 '+cycle(take)+' 轮，'+api.names[c.style]+'，'+state);
        press(btn,c===item);
        btn.onclick=()=>select(c,undefined,true);
        grid.append(btn);
      }
    }
    if(focus)grid.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    put('swap',alternate?'对照 '+alternate.run.hz+' Hz':'查看重试');
    pairedStrips();
    put('name',api.names[item.style]+'　'+'第 '+cycle(run)+' 轮');
    $('seek').max=item.rows.length-1;
    $('lag').disabled=!item.late;
    $('long').disabled=item.slowest<0;
    put('end','第 '+item.rows.length+' 帧');
    put('ceiling',item.p95?'图中上限为 '+ms(item.p95*1.5)+'。':'');
    stats();
    seek(Number.isInteger(index)?index:item.focus);
  }

  function pairedStrips(){
    const box=$('strips');
    box.replaceChildren();
    $('comparison').hidden=!alternate;
    if(!alternate)return;
    const {mode,retryMs,successMs}=item.run;
    const {tracks,x}=api.aroundRetry([item,alternate].sort((a,b)=>a.run.hz-b.run.hz));
    put('paired-title',mode+' Hz 屏幕上的两次回放');
    put('duration',atClock(retryMs)+' 起，重试 8 ms');
    for(const {item:c,rows} of tracks){
      const button=el('button',undefined,'strip');
      const rail=el('span',undefined,'rail');
      rail.setAttribute('aria-hidden','true');
      const band=el('i',undefined,'band');
      band.style.left=x(retryMs)+'%';
      band.style.width=(x(successMs)-x(retryMs))+'%';
      rail.append(band);
      const names=[];
      for(const row of rows){
        const t=row[0],p=api.phase(c.run,t),arrived=api.shown(c.run,row);
        const mark=el('i',undefined,'mark'+(arrived?'':' empty'));
        mark.style.left=x(t)+'%';
        mark.dataset.phase=p;
        rail.append(mark);
        names.push(t+' 毫秒，'+api.stages[p]+'，'+api.statuses[api.code(c.run,row)]);
      }
      const group=el('span',undefined,'times');
      for(const row of rows){
        const clock=el('span',fmt(row[0]));
        if(api.phase(c.run,row[0])===2)clock.className='inside';
        group.append(clock);
      }
      const hz=c.run.hz+' Hz';
      const state=c.shownRetry.length?'呈现':c.retry.length?'单列':'跳过';
      button.append(el('b',hz),rail,group,el('span',state,'verdict'));
      button.setAttribute('aria-description',names.join('。'));
      press(button,c===item);
      button.onclick=()=>{select(c);box.querySelector('[aria-pressed="true"]').focus({preventScroll:true});};
      box.append(button);
    }
    put('strip-note','底色标出重试区间，圆点按动画时刻排列。实心点有呈现记录，空心点单列。数字单位为毫秒。');
  }

  function reveal(id){
    const node=$(id);
    (node.querySelector('[aria-pressed="true"]')||node).focus({preventScroll:true});
    node.closest('section').scrollIntoView({block:'start'});
  }

  function paint(part,i){
    const {node,canvas,drawing,caption}=part;
    const {style,run}=item;
    if(!item.rows[i]){
      if(node!==$('centre'))node.disabled=true;
      drawing.clear();
      caption.textContent=i<0?'起点':'终点';
      node.removeAttribute('aria-description');
      return;
    }
    if(node!==$('centre'))node.disabled=false;
    const time=frameAt(item,i),stage=api.stages[api.phase(run,time)];
    sampleFrame(drawing,style,{failure:run.failureMs,retry:run.retryMs,success:run.successMs},time,0);
    const ctx=canvas.getContext('2d');
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='destination-over';
    landscape(ctx,canvas.width,canvas.height);ctx.restore();
    caption.replaceChildren(document.createTextNode(atClock(time)),el('b',stage));
    node.setAttribute('aria-description',(i===at?'当前帧':i<at?'上一帧':'下一帧')+'，第 '+(i+1)+' 帧');
  }

  function track(){
    const c=$('track'),w=c.clientWidth,h=c.clientHeight;
    if(!w||!h)return;
    const scale=Math.min(window.devicePixelRatio||1,3);
    c.width=Math.round(w*scale); c.height=Math.round(h*scale);
    const ctx=c.getContext('2d');ctx.scale(scale,scale);
    const {rows,run}=item;
    const step=(w-16)/(rows.length-1||1);
    const x=i=>8+step*i;
    const max=Math.max(1,item.p95||1);
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      const latency=api.shown(run,r)?r[12]-r[9]:null;
      const bar=latency===null?2:Math.min(39,Math.max(3,26*latency/max));
      ctx.fillStyle=latency===null?'#ffc68d':ink[api.phase(run,r[0])];
      ctx.globalAlpha=i===at?1:.64;
      ctx.fillRect(x(i)-step*.37,49-bar,Math.max(1,step*.74),bar);
    }
    ctx.globalAlpha=1;
    ctx.fillStyle='#fff';ctx.fillRect(x(at)-1,4,2,53);
    ctx.beginPath();ctx.arc(x(at),7,4,0,2*Math.PI);ctx.fill();
  }

  function seek(index){
    const {rows,run,focus}=item;
    at=Math.max(0,Math.min(rows.length-1,index));
    const row=rows[at];
    $('seek').value=at;
    $('seek').setAttribute('aria-valuetext','第 '+(at+1)+' 帧，'+row[0]+' 毫秒，'+api.stages[api.phase(run,row[0])]);
    $('previous').disabled=!at;
    $('next').disabled=at===rows.length-1;
    put('position','第 '+(at+1)+' / '+rows.length+' 帧');
    put('paper-frame',run.hz+' Hz　'+atClock(row[0])+'　'+api.stages[api.phase(run,row[0])]);
    parts.forEach((part,i)=>paint(part,at+i-1));
    const range=fmt(run.retryMs)+' 至 '+fmt(run.successMs)+' 毫秒';
    if(at===focus&&!item.retry.length&&at>0&&row[0]>=run.successMs){
      put('story','重试区间为 '+range+'。窗口记录从 '+fmt(rows[at-1][0])+' 跳到 '+fmt(row[0])+' 毫秒，跨过了整个重试。');
    }else if(api.phase(run,row[0])===2){
      put('story','重试区间为 '+range+'。第 '+fmt(row[0])+' 毫秒落在其中。'+
        (api.shown(run,row)?'下方显示它对应的系统合成帧。':'此帧的系统记录为「'+api.statuses[api.code(run,row)]+'」。'));
    }else{
      put('story','第 '+(at+1)+' 帧处于'+api.stages[api.phase(run,row[0])]+'阶段。重试从 '+
        fmt(run.retryMs)+' 毫秒开始，到 '+fmt(run.successMs)+' 毫秒切换为成功。');
    }
    track();
    showPerformance(row);
    lens.show(item,at);
    if($('raw').open)rawRow();
  }
  function stats(){
    const stats=$('stats');
    stats.replaceChildren();
    for(const [title,value] of [
      ['本次呈现记录',item.presented+' / '+item.rows.length],
      ['窗口达到或超过预算',item.over+' / '+item.budget],
      ['绘制至合成中位数',ms(item.median)],
      ['绘制至合成 P95',ms(item.p95)]]){
      const card=el('div',title);
      card.append(el('strong',value));stats.append(card);
    }
    put('quality','这次播放中，应用按时完成、系统标记延迟呈现的有 '+item.late+
      ' 帧。系统丢弃 '+item.dropped+' 帧，另有 '+item.gaps+' 帧缺少完整对应。');
  }
  function showPerformance(r){
    const {run}=item;
    const complete=api.shown(run,r),state=api.code(run,r);
    const reason=api.code(run,r,15);
    put('latency',complete?ms(r[12]-r[9]):api.statuses[state]);
    const word={'Late Present':'延迟呈现','Early Present':'提前呈现','On-time Present':'按时呈现','Dropped Frame':'系统丢弃'};
    put('destination',complete?word[api.code(run,r,14)]:'单列记录');
    put('total',ms(r[2])); put('budget',ms(r[3]));
    put('app-token',r[7]??'—');put('display-token',r[8]??'—');
    put('cause',reason==='None'?'正常':reason||'—');
    const lanes=$('journey');
    lanes.replaceChildren();
    if(complete){
      const begin=Math.min(r[9],r[11]),end=Math.max(r[10],r[12]);
      const extent=end-begin||1;
      for(const [name,start,stop] of [
        ['应用',r[9],r[10]],['系统合成',r[11],r[12]],['总间隔',r[9],r[12]]
      ]){
        const lane=el('div',undefined,'lane');
        const rail=el('div'),bar=el('i');
        bar.style.left=100*(start-begin)/extent+'%';
        bar.style.width=100*(stop-start)/extent+'%';
        rail.append(bar);
        lane.append(el('span',name),rail,el('b',ms(stop-start)));lanes.append(lane);
      }
      const deadline=r[13]===1?'应用按时完成':r[13]===0?'应用超过时限':'应用完成状态缺失';
      const presentation=word[api.code(run,r,14)];
      const delta=r[11]-r[10];
      const space=delta>=0?'两段记录之间相隔 '+ms(delta):'两段记录重叠 '+ms(-delta);
      put('description',deadline+'，系统对应用帧的判定是'+presentation+'。'+space+'。');
    }else{
      const reason={dropped:'系统标记丢弃。即使存在显示帧编号，也可能呈现了另一层内容。',
        ambiguous:'同一时刻有多条对应记录，保留窗口原始数值。',
        unknown:'系统帧状态或结束时间缺失，保留可读的原始记录。'};
      put('description',(reason[state]||'窗口与系统记录之间存在缺口。')+'耗时统计采用完整呈现记录。');
    }
  }
  function rawRow(){
    const row=item.rows[at];
    $('row').replaceChildren(...api.columns.map((name,i)=>{
      const tr=el('tr'),th=el('th',name);th.scope='row';
      const v=item.run.textColumns.includes(i)?api.code(item.run,row,i):row[i];
      tr.append(th,el('td',v??'—'));return tr;
    }));
  }
  function download(name,contents,type){
    const a=el('a');
    a.href=URL.createObjectURL(new Blob([contents],{type}));
    a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function save(){
    const dom=base.cloneNode(true);
    if(custom&&data!==initial){
      const source=dom.querySelector('#runs');
      source.type='application/json';
      source.textContent=JSON.stringify(api.portable(data)).replaceAll('<','\\u003c');
    }
    const selected={index:item.index,frame:at,imported:custom,lens:lens.state(),raw:$('raw').open};
    dom.querySelector('#selection').textContent=JSON.stringify(selected);
    download('motion-'+item.run.hz+'hz-'+item.run.retryMs+'.html','<!doctype html>\n'+dom.outerHTML,'text/html;charset=utf-8');
  }
  function moveGrid(id,key,step){
    const list=Array.from($(id).querySelectorAll('button'));
    const i=list.indexOf(key.target);
    if(i<0)return;
    const d={ArrowLeft:-1,ArrowRight:1,ArrowDown:step,ArrowUp:-step}[key.key];
    if(!d)return;
    key.preventDefault();
    const next=list[i+d];
    if(next){next.focus();next.click();}
  }
  $('grid').onkeydown=e=>moveGrid('grid',e,4);
  $('matrix').onkeydown=e=>moveGrid('matrix',e,study.starts.length);
  $('previous').onclick=$('left').onclick=()=>seek(at-1);
  $('next').onclick=$('right').onclick=()=>seek(at+1);
  $('retry').onclick=()=>seek(item.focus);
  $('seek').oninput=()=>seek($('seek').valueAsNumber);
  $('swap').onclick=()=>{select(alternate||item);reveal(alternate?'strips':'seek');};
  $('long').onclick=()=>seek(item.slowest);
  $('pick-gap').onclick=()=>{select(issue.match,issue.index);reveal('seek');};
  $('lag').onclick=()=>{
    for(let i=1;i<=item.rows.length;i++){
      const n=(i+at)%item.rows.length,r=item.rows[n];
      if(api.shown(item.run,r)&&r[13]===1&&api.code(item.run,r,14)==='Late Present')return seek(n);
    }
  };
  $('detail').ontoggle=()=>lens.show(item,at);
  $('raw').ontoggle=()=>{if($('raw').open)rawRow();};
  $('group-json').onclick=()=>download('comparison-'+item.run.mode+'-'+item.run.hz+'-'+item.run.number+'.json',
      JSON.stringify(api.comparison(item.run)),'application/json');
  $('csv').onclick=()=>download('motion-'+item.run.hz+'hz-'+item.run.number+'-'+item.entry.style+'.csv',
      api.csv([item]),'text/csv;charset=utf-8');
  $('all').onclick=()=>download('motion-frames.csv',api.csv(study.sheets),'text/csv;charset=utf-8');
  $('print').onclick=()=>window.print();
  $('copy').onclick=save;
  $('open').onclick=()=>$('source').click();
  $('source').onchange=async()=>{
    const file=$('source').files[0];
    if(!file)return;
    $('source').value='';
    try{
      if(file.size>32*1024*1024)throw Error('请选择一批 32 MB 以内的记录');
      start(JSON.parse(await file.text()),0,undefined,true);
    }catch(e){put('error',e instanceof SyntaxError?'请打开 JSON 格式的帧时间线记录。':e.message);}
  };
  $('restore').onclick=()=>start(initial,seed.index,seed.frame,!!seed.imported);
  document.querySelector('main').hidden=false;
  start(initial,seed.index,seed.frame,!!seed.imported);
  $('loading').hidden=true;
  window.addEventListener('beforeprint',track);
  window.addEventListener('afterprint',track);
  new ResizeObserver(()=>track()).observe($('track'));
})().catch(error=>{
  document.getElementById('loading').textContent='读取失败。请用支持 gzip 解压的浏览器打开完整的离线网页。';
  console.error(error);
});
