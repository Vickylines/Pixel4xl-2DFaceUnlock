function installInspection(player) {
  const $ = selector => document.querySelector(selector);
  const {data, styles} = player;
  const {times, nearest} = MotionTrace;
  const panel = $('#inspection'), toggle = $('#inspect'), trackList = $('#tracks');
  const paintDifference = differenceLayer(player);
  const totalPixels = player.cards[0].context.canvas.width * player.cards[0].context.canvas.height;
  const pixelTracks = styles.map((title,style) => {
    const counts = data.change.map(row => row[style]);
    return {title,style,counts,positions:times,peak:counts.indexOf(Math.max(...counts))};
  });
  const samples = JSON.parse($('#reports').textContent).map(value => MotionTrace.read(value,'Android 15 模拟器'));
  let runs = samples, tracks = [], plots = [];
  let timing = false, highlighting = false, selected = 0, cursor = null, position = 27, playing = false;
  let importID = 0;
  const number = new Intl.NumberFormat('zh-CN');
  const seconds = ms => (ms / 1000).toFixed(3) + ' s';
  const millis = ns => ns < 0 ? '—' : (ns / 1e6).toFixed(2) + ' ms';
  const percent = value => (value * 100 / totalPixels).toFixed(2) + '%';
  const pixels = value => number.format(value) + ' 像素';
  const t = text => document.createTextNode(text);
  const readings = ['中位数','P95','最慢一帧','绘制','GPU','预算'].map(name => {
    const block = document.createElement('div');
    const label = document.createElement('dt'), figure = document.createElement('dd');
    label.append(t(name));
    block.append(label,figure);
    $('#stats').append(block);
    return figure;
  });

  function currentIndex(i) {
    if (!timing) return position;
    return cursor ? cursor.point.match(tracks[i]) : nearest(tracks[i].positions,times[position]);
  }

  function render() {
    if (panel.hidden) return;
    const visible = player.selection();
    if (!visible.includes(tracks[selected].style)) {
      const next = tracks.findIndex(track => visible.includes(track.style));
      if (next !== -1) selected = next;
    }
    plots.forEach((plot,i) => {
      const index = currentIndex(i), track = tracks[i];
      plot.update(index, i === selected, timing ? millis(track.frames[index][2]) : percent(track.counts[index]));
    });
    const track = tracks[selected], index = currentIndex(selected);
    $('#earlier').disabled = index === 0;
    $('#later').disabled = index === track.positions.length - 1;
    $('#peak').disabled = index === track.peak;
    const picture = '画面 ' + seconds(times[position]);
    if (timing) {
      const [ms,,total,budget,draw,gpu] = track.frames[index];
      $('#metric').textContent = track.title + '　' + millis(total);
      $('#metric').classList.toggle('late',budget > 0 && total >= budget);
      $('#coordinate').textContent = '采样 ' + seconds(ms) + '　' + picture;
      const point = cursor?.point;
      const origin = point && point.source !== track ?
        '。基准为' + point.source.title + '第 ' + (point.index+1) + ' 帧，' + point.offset(ms) : '';
      $('#run-detail').textContent = track.name + '，API ' + track.api + '，第 ' + (index+1) + ' 帧' + origin;
      [track.median,track.p95,track.frames[track.peak][2],draw,gpu,budget].forEach((ns,n) => {
        const label = millis(ns);
        if (readings[n].textContent !== label) readings[n].textContent = label;
      });
      const lines = [track.frames.length === track.drawings ? '匹配 ' + track.frames.length + ' 帧' :
        track.drawings + ' 次绘制中匹配 ' + track.frames.length + ' 帧'];
      if (track.compared) lines.push(track.late.length ?
        track.compared + ' 帧中有 ' + track.late.length + ' 帧达到或超过预算' :
        track.compared + ' 帧均在预算内');
      if (track.droppedReports) lines.push('系统丢弃 ' + track.droppedReports + ' 份报告');
      $('#dataset').textContent = lines.join('，') + '。';
      $('#explanation').textContent = (track.compared ? '白线为系统预算' + (track.late.length ? '，橙色标出达到或超过预算的帧。' : '。') : '')
        + '统计覆盖演示窗口。采样保留原始时间，画面取最近的 30 fps 录制帧。';
    } else {
      const count = track.counts[position];
      $('#metric').classList.remove('late');
      $('#metric').textContent = track.title + '　' + percent(count);
      $('#coordinate').textContent = picture + '　' + (position === 0 ? '比较起点' : '变化 ' + pixels(count));
      $('#explanation').textContent = '与前一帧相比，任一 RGB 通道相差至少 ' + data.threshold +
        ' 级的像素占比。每幅图为 680 × 488 像素。' + (highlighting ? '暂停时以金色标出变化。' : '');
    }
    paintDifference(position, !timing && highlighting && !playing);
  }

  function sync(frame, active) {
    position = frame;
    playing = active;
    if (cursor && (playing || cursor.picture !== position)) cursor = null;
    render();
  }

  function choose(i, index, point) {
    const track = tracks[i];
    const n = Math.max(0,Math.min(track.positions.length-1,index));
    selected = i;
    const picture = timing ? nearest(times,track.positions[n]) : n;
    player.reveal(track.style);
    cursor = timing ? {point:point || new MotionTrace.FramePoint(track,n),picture} : null;
    player.seek(picture);
  }

  function move(i,key) {
    if (key === 'Home') choose(i,0);
    else if (key === 'End') choose(i,tracks[i].positions.length - 1);
    else choose(i,currentIndex(i) + (key === 'ArrowLeft' || key === 'ArrowDown' ? -1 : 1));
  }

  function setup(useTiming, activeStyle, first = false) {
    timing = useTiming;
    cursor = null;
    const repeated = [0,0,0,0];
    tracks = timing ? runs.map(run => {
      const count = ++repeated[run.style];
      const title = styles[run.style] + (count > 1 ? ' ' + count : '');
      return {...run,title};
    }) : pixelTracks;
    selected = first ? 0 : Math.max(0,tracks.findIndex(track => track.style === activeStyle));
    player.reveal(tracks[selected].style);
    let ceiling = 1;
    for (const track of tracks) {
      if (timing) {
        for (const row of track.frames) ceiling = Math.max(ceiling,row[2],row[3]);
      } else ceiling = Math.max(ceiling,track.counts[track.peak]);
    }
    ceiling = timing ? Math.ceil(ceiling/5e6) * 5e6 : Math.ceil(ceiling/totalPixels * 100) / 100 * totalPixels;
    $('#scale').textContent = '0 – ' + (timing ? millis(ceiling) : percent(ceiling));
    $('#legend').textContent = timing ? (runs === samples ? 'Android 15 模拟器样本' : runs.length + ' 份本地记录') : '相邻帧的变化面积';
    $('#pixels-tab').setAttribute('aria-pressed',String(!timing));
    $('#timing-tab').setAttribute('aria-pressed',String(timing));
    $('#peak').textContent = timing ? '最慢帧' : '最大变化';
    $('#readings').hidden = !timing;
    $('#run-detail').hidden = !timing;
    $('#highlight').hidden = timing;
    $('#restore').hidden = runs === samples;
    $('#drag-tip').hidden = runs !== samples;
    $('#upload').textContent = runs === samples ? '导入帧记录' : '重新导入';
    plots = tracks.map((track,i) => framePlot(track,ceiling,timing,
      ms => ms === null ? choose(i,currentIndex(i),cursor?.point) : choose(i,nearest(track.positions,ms)),
      key => move(i,key)));
    trackList.replaceChildren(...plots.map(plot => plot.root));
    render();
  }

  function setPanel(open, useTiming = timing, reset = false) {
    player.stop();
    $('main').classList.toggle('inspecting',open);
    toggle.setAttribute('aria-expanded',String(open));
    panel.hidden = !open;
    if (open) setup(useTiming,player.selection()[0],reset);
    else {
      paintDifference(position,false);
      toggle.focus({preventScroll:true});
      if (toggle.getBoundingClientRect().top < 0) toggle.scrollIntoView({block:'start'});
    }
  }

  function switchMode(next) {
    if (next === timing) return;
    player.stop();
    setup(next,tracks[selected].style);
  }

  async function load(files) {
    if (!files.length) return;
    const id = ++importID;
    try {
      const loaded = await MotionTrace.files(files);
      if (id !== importID) return;
      runs = loaded.traces;
      setPanel(true,true,true);
      if (loaded.point) {
        const {point,selection} = loaded;
        const origin = new MotionTrace.FramePoint(tracks[runs.indexOf(point.source)],point.index);
        choose(selection,origin.match(tracks[selection]),origin);
      }
      $('#drop-status').textContent = '';
    } catch (error) {
      if (id !== importID) return;
      if (panel.hidden) setPanel(true,true);
      $('#drop-status').textContent = error.message;
    }
  }

  function download() {
    const trace = tracks[selected];
    const text = timing ? MotionTrace.csv(trace,data.change)
      : ['captureMs,facePixels,islandPixels,focusPixels,padlockPixels',
        ...data.change.map((row,i) => [times[i],...row].join(','))].join('\r\n') + '\r\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
    a.download = timing ? trace.title + '-窗口耗时.csv' : '四款动画-变化像素.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href),30000);
  }

  toggle.onclick = () => setPanel(panel.hidden);
  $('#close-inspection').onclick = () => setPanel(false);
  $('#pixels-tab').onclick = () => switchMode(false);
  $('#timing-tab').onclick = () => switchMode(true);
  $('#earlier').onclick = () => move(selected,'ArrowLeft');
  $('#later').onclick = () => move(selected,'ArrowRight');
  $('#peak').onclick = () => choose(selected,tracks[selected].peak);
  $('#highlight').onclick = () => {
    highlighting = !highlighting;
    $('#highlight').setAttribute('aria-pressed',String(highlighting));
    player.stop();
    render();
  };
  $('#save-csv').onclick = download;
  $('#restore').onclick = () => {
    ++importID;
    runs = samples;
    $('#drop-status').textContent = '';
    player.stop();
    setup(true,tracks[selected].style);
  };
  $('#upload').onclick = () => $('#files').click();
  $('#files').onchange = event => {
    load(Array.from(event.target.files));
    event.target.value = '';
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) setPanel(false);
  });
  document.addEventListener('dragover', event => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    document.body.classList.add('receiving');
  });
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) document.body.classList.remove('receiving');
  });
  document.addEventListener('drop', event => {
    document.body.classList.remove('receiving');
    if (event.dataTransfer.files.length) {
      event.preventDefault();
      load(Array.from(event.dataTransfer.files));
    }
  });
  return {sync};
}
