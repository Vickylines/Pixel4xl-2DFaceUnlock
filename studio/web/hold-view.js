(()=>{
  const $=id=>document.getElementById(id);
  const set=(id,value)=>{$(id).textContent=value;};
  const source='<!doctype html>\n'+document.documentElement.outerHTML;
  const data=JSON.parse($('source').textContent);
  const preset=JSON.parse($('preset').textContent);
  const {scan,select,table,original}=MotionHold;
  const hold=$('hold'),start=$('start'),plot=$('plot');
  const units=t=>Number((t/1000).toFixed(3))+' ms';
  const version=browser=>data.browsers[browser][0]+' '+data.browsers[browser][1];
  const runName=r=>'第 '+r.tab+' 页，第 '+r.pass+' 轮';
  const outcome=r=>r.change>0?'gain':r.change<0?'loss':r.selected?'hit':'miss';
  const title=r=>['跨过','选中'][Number(r.selected)]+(r.change>0?'，新增':r.change<0?'，移出':'');
  const name=r=>version(r.browser)+'，'+runName(r);
  const clamp=(value,max)=>Math.max(0,Math.min(max,value));
  const groups=[],cells=[];
  let study,result,id=preset.id,changes;

  function choose(index) {
    id=index;
    for(const [i,b] of cells.entries()){
      b.setAttribute('aria-pressed',String(i===index));
      b.tabIndex=i===index?0:-1;
    }
    const row=result.rows[id],first=row.times[row.index];
    set('run',name(row));
    const verdict=row.selected?'有 '+row.count+' 次回调选中重试。':'回调跨过了重试。';
    const boundary=first===(study.startMs+result.duration)*1000?'这次回调恰好落在成功的起点。':'';
    set('explain',verdict+boundary+'重试至少要持续 '+row.min+' 毫秒才能赶上。');
    $('pair').replaceChildren(...[
      ['先前回调',row.times[row.index-1]],['起点后首次',first],['重试结束',(study.startMs+result.duration)*1000],
    ].map(([label,value],i)=>{
      const box=document.createElement('div');
      const key=document.createElement('span'),v=document.createElement('strong');
      key.textContent=label;
      v.textContent=units(value);
      if(i===1)box.dataset.hit=row.selected;
      box.append(key,v);
      return box;
    }));
  }
  function matrix() {
    data.browsers.forEach(([engine],i)=>{
      const group=document.createElement('div');
      const caption=document.createElement('strong'),count=document.createElement('small');
      group.className='group';
      caption.append(engine,count);
      groups.push(count);
      group.append(caption);
      data.series.forEach((s,id)=>{
        if(s.browser!==i)return;
        const button=document.createElement('button');
        button.onclick=()=>choose(id);
        button.dataset.run=id;
        cells[id]=button;
        group.append(button);
      });
      $('grid').append(group);
    });
    // Match the number of columns currently on screen. Left/right also
    // traverse the boundary between two browsers.
    $('grid').onkeydown=e=>{
      const first=cells[0].getBoundingClientRect();
      const width=cells.findIndex(b=>b.getBoundingClientRect().top>first.top+2);
      const move={ArrowLeft:id-1,ArrowRight:id+1,ArrowUp:id-width,ArrowDown:id+width,Home:0,End:cells.length-1}[e.key];
      if(move===undefined)return;
      e.preventDefault();
      choose(clamp(move,cells.length-1));
      cells[id].focus();
    };
  }

  const xStep=v=>Math.log1p(v)/Math.log(401);
  const left=29,right=18,top=15,base=32;
  function draw(target=plot) {
    const printing=target!==plot;
    const gradient=printing?'paper':'area';
    const w=printing?452:plot.clientWidth,h=printing?180:plot.clientHeight;
    if(w<50||h<50)return;
    const x=t=>left+(w-right-left)*xStep(t),y=n=>top+(h-base-top)*(1-n/result.rows.length);
    const shapes=[];
    for(const level of [0,9,18,27,36]){
      shapes.push('<path d="M'+left+' '+y(level)+'H'+(w-right)+'" stroke="var(--rule)"/>',
        '<text text-anchor="end" x="'+(left-9)+'" y="'+(y(level)+4)+'">'+level+'</text>');
    }
    for(const value of w>460?[1,2,4,8,16,32,64,128,256,400]:[1,4,8,16,64,400]){
      shapes.push('<text x="'+x(value)+'" y="'+(h-10)+'" text-anchor="middle">'+value+'</text>');
    }
    shapes.push('<text x="0" y="'+(h-10)+'">ms</text>');
    const path='M'+left+' '+y(0)+study.points.slice(1).map(p=>' H'+x(p.ms)+' V'+y(p.n)).join('')+'H'+x(400);
    shapes.push('<path d="'+path+'V'+y(0)+'H'+left+'Z" fill="url(#'+gradient+')"/>',
      '<path d="'+path+'" fill="none" stroke="var(--mint)" stroke-width="2" stroke-linejoin="round"/>');
    const a=x(result.duration),b=y(result.hits);
    shapes.push('<path stroke="var(--muted)" stroke-dasharray="3 4" d="M'+a+' '+b+' V'+y(0)+'"/>',
      '<circle cx="'+a+'" cy="'+b+'" r="5.2" stroke="var(--well)" fill="var(--mint)" stroke-width="2"/>');
    const dx=Math.min(w-49,Math.max(left+40,a));
    const dy=b<48?b+24:b-23;
    shapes.push('<rect x="'+(dx-44)+'" y="'+(dy-12)+'" width="88" height="24" rx="5" fill="var(--mint)"/>',
      '<text x="'+dx+'" y="'+(dy+4)+'" text-anchor="middle" fill="var(--bg)" font-weight="700">'+result.duration+' ms / '+result.hits+' 轮</text>');
    target.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'" font-size="12" fill="var(--muted)" aria-hidden="true">'+
      '<defs><linearGradient id="'+gradient+'" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--mint)" stop-opacity=".18"/><stop offset="1" stop-color="var(--mint)" stop-opacity=".01"/></linearGradient></defs>'+
      shapes.join('')+'</svg>';
  }

  function update() {
    const t=Number(start.value),d=Number(hold.value);
    if(study?.startMs!==t)study=scan(data,t);
    result=select(study,d);
    changes=result.rows.filter(r=>r.change);
    const all=study.thresholds.at(-1);
    set('number',result.hits);
    set('length',d+' ms');
    set('begin',t+' ms');
    set('all','全部 '+all+' ms');
    const next=study.thresholds[result.hits];
    set('near',next?'下一档 '+next+' ms':'全部选中');
    $('near').disabled=!next;
    const same=t===original.start&&d===original.duration;
    const delta=same?'延长至 9 毫秒，会多选中 1 轮。':'比原片新增 '+result.added+' 轮，移出 '+result.removed+' 轮。';
    set('finding',delta+'覆盖这 36 轮至少需要 '+all+' 毫秒。');
    plot.setAttribute('aria-label','起点为 '+t+' 毫秒，重试持续 '+d+' 毫秒。36 轮中有 '+result.hits+' 轮选中。'+$('finding').textContent);
    set('change',changes.length?'查看变化（'+changes.length+'）':'查看第一轮');
    for(const [key,atLimit] of [['less',d===1],['more',d===400],['earlier',t===1800],['later',t===2040]])
      $(key).disabled=atLimit;
    for(const [i,g] of groups.entries())g.textContent=result.rows.filter(r=>r.browser===i&&r.selected).length+' / 12';
    for(const r of result.rows){
      const cell=cells[r.id],v=Number((r.wait/1000).toFixed(3));
      cell.textContent=v;
      cell.dataset.outcome=outcome(r);
      const text=name(r)+'。等待 '+v+' 毫秒，'+title(r);
      cell.title=text;
      cell.setAttribute('aria-label',text);
    }
    choose(id);
    draw();
  }

  function time(startMs,duration){
    start.value=startMs;
    hold.value=duration;
    update();
  }
  $('more').onclick=()=>time(study.startMs,result.duration+1);
  $('near').onclick=()=>time(study.startMs,study.thresholds[result.hits]);
  $('less').onclick=()=>time(study.startMs,result.duration-1);
  $('earlier').onclick=()=>time(study.startMs-1,result.duration);
  $('later').onclick=()=>time(study.startMs+1,result.duration);
  $('all').onclick=()=>time(study.startMs,study.thresholds.at(-1));
  $('reset').onclick=()=>{id=0;time(original.start,original.duration);};
  $('change').onclick=()=>{
    const m=changes.findIndex(r=>r.id===id);
    choose(changes.length?changes[(m+1)%changes.length].id:0);
    cells[id].focus({preventScroll:true});
    cells[id].scrollIntoView({block:'center'});
  };
  function readPlot(e) {
    const rect=plot.getBoundingClientRect();
    const fraction=clamp((e.clientX-rect.left-left)/(rect.width-right-left),1);
    time(study.startMs,Math.max(1,Math.round(Math.pow(401,fraction)-1)));
  }
  plot.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return;
    plot.setPointerCapture(e.pointerId);
    readPlot(e);
  };
  plot.onpointermove=e=>{if(plot.hasPointerCapture(e.pointerId))readPlot(e);};
  hold.oninput=start.oninput=update;
  let notice;
  function download(file,type,content) {
    const link=document.createElement('a');
    link.download=file;
    const url=link.href=URL.createObjectURL(new Blob([content],{type}));
    document.body.append(link);
    link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    clearTimeout(notice);
    set('notice','已生成 '+file);
    notice=setTimeout(()=>set('notice',''),2500);
  }
  $('export').onclick=()=>download('回调对照-'+study.startMs+'-'+result.duration+'.csv','text/csv;charset=utf-8',table(data,study,result));
  $('raw').onclick=()=>download('试播时间戳.json','application/json',$('source').textContent);
  $('print').onclick=()=>window.print();
  $('save').onclick=()=>{
    const setting=JSON.stringify({start:study.startMs,duration:result.duration,id});
    const html=source
      .replace(/(<script type="application\/json" id="preset">)[^<]+/,(_,tag)=>tag+setting)
      .replace(/(<script type="application\/json" id="repeat-preset">)[^<]+/,(_,tag)=>tag+JSON.stringify(repeat()));
    download('回调对照-'+study.startMs+'-'+result.duration+'.html','text/html;charset=utf-8',html);
  };
  const repeat=mountRepeat({$,data,set,download,units,show:duration=>{
    time(original.start,duration);
    hold.focus({preventScroll:true});
    hold.scrollIntoView({block:'center'});
  }});
  matrix();
  time(preset.start,preset.duration);
  new ResizeObserver(()=>draw()).observe(plot);
  addEventListener('beforeprint',()=>draw($('print-plot')));
})();
