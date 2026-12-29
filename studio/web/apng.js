// PNG Third Edition, sections 11.3.6 and 13. The default image is an
// independent poster. The animation starts with a full opaque frame.
globalThis.MotionPng=(()=>{
  const signature=Uint8Array.of(137,80,78,71,13,10,26,10);
  const checks=Uint32Array.from({length:256},(_,value)=>{
    let word=value;
    for(let i=0;i<8;i++) word=(word&1)?0xedb88320^(word>>>1):word>>>1;
    return word;
  });

  function crc(bytes,start,end) {
    let value=0xffffffff;
    for(let i=start;i<end;i++) value=checks[(value^bytes[i])&255]^(value>>>8);
    return (~value)>>>0;
  }

  function chunk(name,payload=new Uint8Array()) {
    const bytes=new Uint8Array(payload.byteLength+12);
    const view=new DataView(bytes.buffer);
    view.setUint32(0,payload.byteLength);
    for(let i=0;i<4;i++) bytes[4+i]=name.charCodeAt(i);
    bytes.set(payload,8);
    view.setUint32(bytes.length-4,crc(bytes,4,bytes.length-4));
    return bytes;
  }
  // The editor writes a small uncompressed UTF-8 iTXt record before IDAT.
  // A reader can reopen it without inflating a single image or animation frame.
  const text=new TextEncoder(),prefix=text.encode('Motion Studio\0\0\0\0\0');
  function settings(document) {
    const json=text.encode(JSON.stringify(document));
    const body=new Uint8Array(prefix.length+json.length);
    body.set(prefix);
    body.set(json,prefix.length);
    return chunk('iTXt',body);
  }

  async function readSettings(file) {
    const header=new Uint8Array(await file.slice(0,4096).arrayBuffer());
    const view=new DataView(header.buffer);
    const error='请选择动画实验室导出的原始动图';
    if(!signature.every((value,i)=>value===header[i])) throw Error(error);
    const decode=new TextDecoder();
    for(let pos=8;pos+12<=header.length;) {
      const start=pos+8,end=start+view.getUint32(pos);
      if(end+4>header.length) break;
      const name=decode.decode(header.subarray(pos+4,start));
      if(name==='IDAT') break;
      if(name==='iTXt' && prefix.every((value,i)=>header[start+i]===value)) {
        if(crc(header,pos+4,end)!==view.getUint32(end)) throw Error('动图中的时序数据已损坏');
        try {return JSON.parse(decode.decode(header.subarray(start+prefix.length,end)));}
        catch {throw Error(error);}
      }
      pos=end+4;
    }
    throw Error(error);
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
  function createPacker() {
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

    let before;
    return async function pack({pixels,width,height,poster}) {
      const box=changes(pixels,before,width,height);
      const zip=await compressed(scanlines(box,width,pixels,before));
      if(!poster) before=pixels;
      return {box,zip};
    };
  }

  // Serialize opaque sheets in order. Each difference refers to the last
  // animation frame, while the poster has its own independent full image.
  function startWorker(makeEncoder) {
    const encode=makeEncoder();
    let prior=Promise.resolve();
    self.onmessage=({data})=>{
      prior=prior.then(async()=>{
        const packed=await encode(data);
        self.postMessage(packed,[packed.zip.buffer]);
      }).catch(error=>self.postMessage({error:error.message}));
    };
  }

  function backgroundEncoder(signal) {
    const source='('+startWorker+')('+createPacker+')';
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    const worker=new Worker(url);
    const replies=[];
    const finish=value=>replies.shift()?.(value);
    const stop=()=>finish({});
    signal.addEventListener('abort',stop);
    worker.onmessage=event=>finish(event.data);
    worker.onerror=event=>finish({error:event.message || 'PNG worker stopped'});
    return {
      encode(data) {
        // FrameSheet hands off a fresh ImageData buffer with each call.
        const result=new Promise(resolve=>replies.push(resolve));
        worker.postMessage(data,[data.pixels.buffer]);
        return result;
      },
      close() {
        signal.removeEventListener('abort',stop);
        worker.terminate();
        URL.revokeObjectURL(url);
      },
    };
  }

  function canOverlap(device) {
    return typeof Worker==='function' && device.hardwareConcurrency>=4 && device.deviceMemory>=4;
  }

  async function encode({width,height,at,frame,times,rate,document,signal,progress,background=false}) {
    signal.throwIfAborted();
    const count=times.length-1,total=new Uint8Array(8);
    new DataView(total.buffer).setUint32(0,count);
    const chunks=[signature,header(width,height),chunk('acTL',total)];
    if(document) chunks.push(settings(document));
    const worker=background?backgroundEncoder(signal):null;
    const pack=worker?.encode??createPacker();
    // The worker can compress one sheet while the page draws the next.
    // Small devices keep one sheet in flight and yield between batches.
    const depth=worker?2:1, pending=[];
    let sequence=0,reading=-1,lastYield=performance.now();
    try {
      for(let index=-1;index<count;index++) {
        signal.throwIfAborted();
        while(reading<count && pending.length<depth) {
          const poster=reading===-1;
          const pixels=frame(poster?at:times[reading]);
          pending.push(pack({width,height,pixels,poster}));
          reading++;
        }
        const {box,zip,error}=await pending.shift();
        signal.throwIfAborted();
        if (error) throw Error(error);
        if (index===-1) {
          chunks.push(chunk('IDAT',zip));
          continue;
        }
        chunks.push(control(sequence++,box,times[index+1]-times[index],rate));
        const part=new Uint8Array(zip.length+4);
        new DataView(part.buffer).setUint32(0,sequence++);
        part.set(zip,4);
        chunks.push(chunk('fdAT',part));
        progress(index+1,count);
        if(!worker && performance.now()-lastYield>18) {
          await new Promise(resolve=>setTimeout(resolve,0));
          lastYield=performance.now();
        }
      }
    } finally {worker?.close();}
    signal.throwIfAborted();
    chunks.push(chunk('IEND'));
    return new Blob(chunks,{type:'image/png'});
  }
  function tile(width,height,bytes) {
    return new Blob([signature,header(width,height),chunk('IDAT',bytes),chunk('IEND')],{type:'image/png'});
  }
  // Keep the original poster and compressed tiles. Only the display
  // clock and the matching Studio settings change. The index belongs
  // to a file already read and checked by MotionFilm.open.
  function retime(file,metadata,frames,document) {
    const parts=[file.slice(0,metadata.from),settings(document)];
    let start=metadata.to;
    for(const [i,frame] of frames.entries()) {
      const clock=control(2*i,frame,frame.ms,document.rate);
      parts.push(file.slice(start,frame.controlAt),clock);
      start=frame.controlAt+clock.byteLength;
    }
    parts.push(file.slice(start));
    return new Blob(parts,{type:'image/png'});
  }
  return {encode,readSettings,canOverlap,crc,tile,retime};
})();
