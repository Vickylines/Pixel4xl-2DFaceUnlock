// Highlight changes on a separate surface. The recorded picture always stays intact.
function differenceLayer(player) {
  const {cards, data, fragment, base} = player;
  const width = cards[0].context.canvas.width, height = cards[0].context.canvas.height;
  const layers = cards.map(() => {
    const mask = document.createElement('canvas');
    mask.width = width;
    mask.height = height;
    mask.className = 'difference';
    mask.setAttribute('aria-hidden','true');
    return mask;
  });
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const brush = scratch.getContext('2d', {alpha:false, willReadFrequently:true});
  let version = 0, lastKey = '';

  // A static area has the same background in both frames. Read only the union
  // of their two recorded patch rectangles, even when one of them is empty.
  async function build(position, style) {
    if (!data.change[position][style]) return null;
    const rects = [data.frames[position-1][style],data.frames[position][style]];
    const [background, ...images] = await Promise.all([base, ...rects.map(fragment)]);
    let left = width, top = height, right = 0, bottom = 0;
    rects.forEach((rect,i) => {
      if (!rect) return;
      left = Math.min(left,rect[1]);
      top = Math.min(top,rect[2]);
      right = Math.max(right,rect[1] + images[i].naturalWidth);
      bottom = Math.max(bottom,rect[2] + images[i].naturalHeight);
    });
    const w = right - left, h = bottom - top;
    const [prior, current] = rects.map((rect,i) => {
      brush.drawImage(background, style%2 * width + left, Math.floor(style/2) * height + top,
                      w,h,0,0,w,h);
      if (rect) brush.drawImage(images[i],rect[1]-left,rect[2]-top);
      return brush.getImageData(0,0,w,h).data;
    });
    const mask = brush.createImageData(w,h);
    for (let i = 0; i < current.length; i += 4) {
      const delta = Math.max(Math.abs(current[i]-prior[i]), Math.abs(current[i+1]-prior[i+1]),
                             Math.abs(current[i+2]-prior[i+2]));
      if (delta < data.threshold) continue;
      mask.data[i] = 255;
      mask.data[i+1] = Math.min(226,150 + delta);
      mask.data[i+2] = 84;
      mask.data[i+3] = 255;
    }
    return {mask,left,top};
  }

  return async function paintDifference(position, enabled) {
    const selection = player.selection();
    const key = enabled ? position + '/' + selection.join(',') : '';
    if (lastKey === key) return;
    lastKey = key;
    const token = ++version;
    layers.forEach(layer => layer.remove());
    if (!enabled) return;
    const results = await Promise.all(selection.map(style => build(position,style)));
    if (token !== version) return;
    results.forEach((result,i) => {
      const layer = layers[i], ctx = layer.getContext('2d');
      ctx.clearRect(0,0,width,height);
      if (result) ctx.putImageData(result.mask,result.left,result.top);
      layer.dataset.frame = String(position);
      cards[i].area.append(layer);
    });
  };
}
