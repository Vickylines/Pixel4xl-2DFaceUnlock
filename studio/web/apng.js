// PNG Third Edition, sections 11.3.6 and 13. The default image is an
// independent poster. The animation starts with a full opaque frame.
globalThis.MotionPng=(()=>{
  const signature=Uint8Array.of(137,80,78,71,13,10,26,10);
  const checks=Uint32Array.from({length:256},(_,value)=>{
    let word=value;
    for(let i=0;i<8;i++) word=(word&1)?0xedb88320^(word>>>1):word>>>1;
    return word;
  });

  function chunk(name,payload=new Uint8Array()) {
    const bytes=new Uint8Array(payload.byteLength+12);
    const view=new DataView(bytes.buffer);
    view.setUint32(0,payload.byteLength);
    for(let i=0;i<4;i++) bytes[4+i]=name.charCodeAt(i);
    bytes.set(payload,8);
    let crc=0xffffffff;
    for(let i=4;i<bytes.length-4;i++) crc=checks[(crc^bytes[i])&255]^(crc>>>8);
    view.setUint32(bytes.length-4,~crc);
    return bytes;
  }
  function header(w,h) {
    const data=new Uint8Array(13),v=new DataView(data.buffer);
    v.setUint32(0,w);
    v.setUint32(4,h);
    data[8]=8;
    data[9]=6; // 8-bit RGBA
    return chunk('IHDR',data);
  }
  function control(seq,box,ms,rate) {
    const data=new Uint8Array(26),v=new DataView(data.buffer);
    [seq,box.w,box.h,box.x,box.y].forEach((n,i)=>v.setUint32(i*4,n));
    v.setUint16(20,ms);
    v.setUint16(22,1000*rate);
    data[25]=seq===0?0:1; // retain previous pixels for transparent deltas
    return chunk('fcTL',data);
  }
  async function compressed(data) {
    const encoder=new CompressionStream('deflate');
    const writer=encoder.writable.getWriter();
    const bytes=new Response(encoder.readable).arrayBuffer();
    await writer.write(data);
    await writer.close();
    return new Uint8Array(await bytes);
  }

  function changes(current,before,w,h) {
    if (!before) return {x:0,y:0,w,h};
    let left=w,right=-1,top=h,bottom=-1;
    for(let row=0;row<h;row++){
      const start=row*w;
      let x=0;
      while(x<w && current[start+x]===before[start+x]) x++;
      if(x===w) continue;
      left=Math.min(left,x);
      top=Math.min(top,row);
      bottom=row;
      let last=w-1;
      while(last>x && current[start+last]===before[start+last]) last--;
      right=Math.max(right,last);
    }
    if(right<0) return {x:0,y:0,w:1,h:1};
    return {x:left,y:top,w:right-left+1,h:bottom-top+1};
  }

  // An unchanged pixel becomes transparent. The stage is opaque, so a
  // changed pixel replaces the old one exactly, including fading shadows.
  function scanlines(box,width,pixels,before) {
    const stride=box.w*4+1,out=new Uint8Array(stride*box.h);
    const source=new Uint8Array(pixels.buffer);
    for(let y=0;y<box.h;y++) {
      const first=(box.y+y)*width+box.x;
      const dest=y*stride;
      if(!before) {
        // Sub filtering keeps the full-size gradient and poster compact.
        out[dest]=1;
        for(let i=0;i<box.w*4;i++) {
          const k=first*4+i;
          out[dest+1+i]=source[k]-(i>=4?source[k-4]:0);
        }
      } else {
        for(let i=first,j=dest+1;i<first+box.w;i++,j+=4) {
          if(pixels[i]===before[i]) continue;
          out[j]=source[i*4];
          out[j+1]=source[i*4+1];
          out[j+2]=source[i*4+2];
          out[j+3]=255;
        }
      }
    }
    return out;
  }

  async function encode({width,height,at,frame,end,fps,rate,signal,progress}) {
    signal.throwIfAborted();
    const count=Math.round(end*fps/1000),total=new Uint8Array(8);
    new DataView(total.buffer).setUint32(0,count);
    const chunks=[signature,header(width,height),chunk('acTL',total)];
    const whole={x:0,y:0,w:width,h:height};
    chunks.push(chunk('IDAT',await compressed(scanlines(whole,width,frame(at)))));
    let before,sequence=0,lastYield=performance.now();
    for(let n=0;n<count;n++) {
      signal.throwIfAborted();
      const ms=Math.round(n*1000/fps);
      // Frame count is rounded to the nearest sample. When it rounds down,
      // the final frame also holds through the fractional tail of the clip.
      const next=n+1===count?end:Math.round((n+1)*1000/fps);
      const pixels=frame(ms);
      const box=changes(pixels,before,width,height);
      chunks.push(control(sequence++,box,next-ms,rate));
      const zip=await compressed(scanlines(box,width,pixels,before));
      const part=new Uint8Array(zip.length+4);
      new DataView(part.buffer).setUint32(0,sequence++);
      part.set(zip,4);
      chunks.push(chunk('fdAT',part));
      before=pixels;
      progress(n+1,count);
      // WebKit can resolve compression entirely inside microtasks. Give
      // input and painting their own turn, even on a synchronous encoder.
      if (performance.now()-lastYield>24) {
        await new Promise(resolve=>setTimeout(resolve,0));
        lastYield=performance.now();
      }
    }
    signal.throwIfAborted();
    chunks.push(chunk('IEND'));
    return new Blob(chunks,{type:'image/png'});
  }
  return {encode};
})();
