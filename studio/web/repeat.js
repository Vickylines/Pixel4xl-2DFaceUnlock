function mountRepeat({$,data,set,download,units,show}) {
  const measured=JSON.parse($('measured').textContent);
  const preset=JSON.parse($('repeat-preset').textContent);
  const groups=MotionHold.compare(data,measured);
  const names={webkit:'WebKit',firefox:'Firefox',chromium:'Chrome'};
  const select=$('record'),buttons=[];
  let group,current;

  function inspect(row) {
    current=row;
    select.value=row.key;
    const index=group.misses.indexOf(row);
    const place=index<0?'有 '+row.count+' 次回调选中重试':'跨过重试'+(index===0?'，间隔最长':'');
    set('repeat-hit',row.duration+' ms，'+place);
    const interval=units(row.previous)+' 到 '+units(row.first)+' 相隔 '+units(row.gap)+'。';
    const target='重试从 '+units(row.start)+' 持续到 '+units(row.end)+'。';
    set('repeat-detail',interval+target);
    const last=Math.max(row.first,row.end);
    const pct=t=>(100*(t-row.previous)/(last-row.previous))+'%';
    $('retry-span').style.left=pct(row.start);
    $('retry-span').style.right=100*(last-row.end)/(last-row.previous)+'%';
    $('first-tick').style.left=pct(row.first);
    $('first-tick').dataset.hit=Boolean(row.count);
    const misses=group.misses.length;
    $('gap-next').disabled=misses===0;
    set('gap-next',index<0?'看跨过的轮次':'下次跨过（'+(index+1)+'/'+misses+'）');
  }

  function choose(next,key) {
    group=next;
    for(const b of buttons)b.setAttribute('aria-pressed',String(Number(b.dataset.measured)===group.duration));
    select.replaceChildren(...group.rows.map(r=>{
      const label=names[r.engine]+' '+r.batch+' 组 '+r.pass+' 轮　'+(r.count?'选中':'跨过');
      return new Option(label,r.key);
    }));
    inspect(group.rows.find(r=>r.key===key)??group.misses[0]??group.rows[0]);
    set('to-study','用 '+group.duration+' ms 试算第一批');
    set('repeat-finding','重试持续 '+group.duration+' 毫秒，第一批试算选中 '+group.estimate+
      ' 轮，第二批实测选中 '+group.measured+' 轮。两批分别计时，每轮的回调间隔会变。');
  }

  for(const g of groups) {
    const tr=document.createElement('tr');
    const th=document.createElement('th'),b=document.createElement('button');
    th.scope='row';
    b.textContent=g.duration+' ms';
    b.dataset.measured=g.duration;
    b.setAttribute('aria-controls','record repeat-hit repeat-detail');
    b.onclick=()=>choose(g);
    buttons.push(b);
    th.append(b);
    tr.append(th);
    for(const value of [g.estimate,g.measured,...g.counts]) {
      const cell=document.createElement('td');
      cell.textContent=value;
      tr.append(cell);
    }
    $('compare-rows').append(tr);
  }
  select.onchange=()=>inspect(group.rows.find(r=>r.key===select.value));
  $('gap-next').onclick=()=>{
    const list=group.misses;
    inspect(list[(list.indexOf(current)+1)%list.length]);
  };
  $('to-study').onclick=()=>show(group.duration);
  $('save-measured').onclick=()=>download('实测回调-144.csv','text/csv;charset=utf-8',MotionHold.measuredTable(groups));
  $('raw-measured').onclick=()=>download('实测时间戳-144.json','application/json',$('measured').textContent);
  choose(groups.find(g=>g.duration===preset.duration),preset.key);
  return ()=>({duration:group.duration,key:current.key});
}
