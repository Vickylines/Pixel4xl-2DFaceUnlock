// Draw each track once and move a CSS cursor while the recording plays.
// Android draw positions are irregular. The x coordinate uses time, never sample index.
function framePlot(track, maxValue, timing, select, navigate) {
  const root = document.createElement('div');
  root.className = 'track';
  const label = document.createElement('button');
  label.className = 'identity';
  label.type = 'button';
  const title = document.createElement('strong'), value = document.createElement('span');
  title.textContent = track.title;
  label.append(title,value);
  label.title = track.name || track.title;
  label.addEventListener('click', () => select(null));
  const box = document.createElement('div');
  box.className = 'plot';
  const canvas = document.createElement('canvas');
  canvas.width = 950;
  canvas.height = 152;
  canvas.setAttribute('aria-hidden','true');
  const cursor = document.createElement('i');
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = 0;
  slider.max = 7100;
  slider.step = 1;
  slider.setAttribute('aria-label',track.title + (timing ? '的采样时间' : '的画面时间'));
  slider.addEventListener('input', () => select(Number(slider.value)));
  slider.addEventListener('pointerdown', event => {
    if (event.button === 0) {
      const rect = slider.getBoundingClientRect();
      select(Math.round(Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width))*7100));
    }
  });
  slider.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    event.preventDefault();
    navigate(event.key);
  });
  box.append(canvas,cursor,slider);
  root.append(label,box);

  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const x = ms => 2 + (w-4) * ms / 7100;
  const y = amount => h-3 - (h-10) * amount / maxValue;
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#334156';
  ctx.beginPath();
  for (const ms of [1800,3520,5320]) {ctx.moveTo(x(ms),0);ctx.lineTo(x(ms),h);}
  ctx.moveTo(0,h-2);
  ctx.lineTo(w,h-2);
  ctx.stroke();
  ctx.lineWidth = timing ? 3 : 4;
  ctx.strokeStyle = '#8cbcf8';
  ctx.beginPath();
  track.positions.forEach((ms,i) => {
    const amount = timing ? track.frames[i][2] : track.counts[i];
    ctx.moveTo(x(ms),y(0));
    ctx.lineTo(x(ms),y(amount));
  });
  ctx.stroke();
  if (timing) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#e3ecfc';
    ctx.beginPath();
    let join = false;
    for (const [ms,,,budget] of track.frames) {
      if (budget > 0) {
        if (join) ctx.lineTo(x(ms),y(budget));
        else ctx.moveTo(x(ms),y(budget));
      }
      join = budget > 0;
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = '#ffbd72';
    ctx.lineWidth = 6;
    track.late.forEach(i => {
      const [ms,,total] = track.frames[i];
      ctx.moveTo(x(ms),y(0));
      ctx.lineTo(x(ms),y(total));
    });
    ctx.stroke();
  }

  function update(index, current, formatted) {
    root.classList.toggle('chosen',current);
    label.setAttribute('aria-pressed', String(current));
    const ms = track.positions[index];
    slider.value = String(ms);
    slider.setAttribute('aria-valuetext', ms + ' 毫秒，' + formatted);
    cursor.style.left = (ms / 7100 * 100) + '%';
    value.textContent = formatted;
  }
  return {root, update};
}
