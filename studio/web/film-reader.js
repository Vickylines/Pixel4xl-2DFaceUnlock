// Index only the Studio writer's layout. Each animation frame carries one
// fdAT, the default image is separate, and deltas retain previous pixels.
globalThis.MotionFilm=(()=>{
  const windowSize=1024*1024;
  function reader(file,signal) {
    let base=0,bytes=new Uint8Array();
    return async (offset,length)=>{
      signal.throwIfAborted();
      if(offset+length>file.size) throw Error('文件在数据块中间结束，请重新保存动图');
      if(offset<base || offset+length>base+bytes.length) {
        // The inspector and the comparison viewer can read the same file
        // concurrently. Install the offset and its contents in one turn.
        const buffer=await file.slice(offset,offset+Math.max(length,windowSize)).arrayBuffer();
        signal.throwIfAborted();
        base=offset;
        bytes=new Uint8Array(buffer);
      }
      return bytes.subarray(offset-base,offset-base+length);
    };
  }
  const viewOf=data=>new DataView(data.buffer,data.byteOffset,data.length);
  async function open(file,ready,signal) {
    const settings=await MotionPng.readSettings(file);
    const {scene,output,speed,time,style}=MotionData.loopFrom(settings,ready);
    const {fps,aligned,columns}=output;
    const read=reader(file,signal);
    let cursor=8,part='文件头';
    const fail=message=>{throw Error(part+'，'+message);};

    async function block(kind,limit) {
      const header=viewOf(await read(cursor,8));
      const length=header.getUint32(0);
      if(length>limit) fail('数据块长度超出范围');
      const bytes=await read(cursor,length+12);
      const view=viewOf(bytes);
      const name=String.fromCharCode(...bytes.subarray(4,8));
      if(name!==kind) fail('请检查 '+kind+' 数据块的位置');
      if(view.getUint32(length+8)!==MotionPng.crc(bytes,4,length+8)) fail(kind+' 校验失败');
      cursor+=length+12;
      return new DataView(bytes.buffer,bytes.byteOffset+8,length);
    }

    const header=await block('IHDR',13);
    if(header.byteLength!==13 || header.getUint8(8)!==8 || header.getUint8(9)!==6 ||
       header.getUint8(10)||header.getUint8(11)||header.getUint8(12)) fail('请选择实验室导出的 RGBA 动图');
    const width=header.getUint32(0),height=header.getUint32(4);
    const layout=MotionSheet(columns,.5);
    if(width!==layout.width || height!==layout.height)
      fail('画布大小和导出布局不一致');
    const control=await block('acTL',8);
    const {times}=MotionSamples.plan(scene,fps,ready,aligned);
    if(control.byteLength!==8 || control.getUint32(0)!==times.length-1) fail('请检查动图帧数');
    const from=cursor;
    await block('iTXt',4096);
    const metadata={from,to:cursor};

    async function tile(w,h,seq) {
      // zlib input is at most four bytes per pixel plus one filter per
      // scanline. Allow room for deflate's block headers on noisy sheets.
      const extra=seq===undefined?0:4;
      const position=cursor+8+extra;
      const data=await block(extra?'fdAT':'IDAT',Math.ceil((4*w+1)*h*1.01)+128);
      if(data.byteLength<=extra) fail('需要完整的图像数据');
      if(extra && data.getUint32(0)!==seq) fail('图像序号不连续');
      return {position,length:data.byteLength-extra};
    }

    part='封面';
    const poster={x:0,y:0,w:width,h:height,at:time,ms:0,...await tile(width,height)};
    const frames=[];
    let elapsed=0;
    for(let i=0;i<times.length-1;i++) {
      part='第 '+(i+1)+' 帧';
      const controlAt=cursor;
      const row=await block('fcTL',26);
      if(row.byteLength!==26 || row.getUint32(0)!==2*i) fail('控制序号不连续');
      const w=row.getUint32(4),h=row.getUint32(8),x=row.getUint32(12),y=row.getUint32(16);
      if(!w||!h || x+w>width || y+h>height || (!i && (w!==width||h!==height))) fail('更新区域超出画布');
      if(row.getUint8(24)!==0 || row.getUint8(25)!==Number(i!==0)) fail('帧合成方式已改变');
      const ms=row.getUint16(20);
      if(!ms || row.getUint16(22)!==1000*speed) fail('帧时长与播放倍率不匹配');
      frames.push({x,y,w,h,at:elapsed,ms,controlAt,...await tile(w,h,2*i+1)});
      elapsed+=ms;
    }
    part='文件末尾';
    await block('IEND',0);
    if(cursor!==file.size) fail('存在多余的数据');

    const positions=frames.map(frame=>frame.at);
    const difference=frames.findIndex(({ms},i)=>ms!==times[i+1]-times[i]);
    const events=MotionCoverage.intervals(scene,ready).map(event=>({
      ...event,match:MotionCoverage.inspect(positions,event),
    }));
    const compressed=frame=>read(frame.position,frame.length);
    const raster=async frame=>MotionPng.tile(frame.w,frame.h,await compressed(frame));
    const atRate=rate=>MotionPng.retime(file,metadata,frames,
      MotionData.loopDocument(scene,style,columns,poster.at,{fps,aligned,rate}));
    return {file,scene,style,columns,poster,frames,width,height,elapsed,events,fps,speed,aligned,difference,compressed,raster,atRate};
  }

  function csv({frames,speed,width,height}) {
    const lines=['frame,startMs,holdMs,playbackStartMs,playbackHoldMs,x,y,width,height,canvasWidth,canvasHeight,compressedBytes'];
    frames.forEach(({at,ms,x,y,w,h,length},i)=>{
      lines.push([i+1,at,ms,at/speed,ms/speed,x,y,w,h,width,height,length].join(','));
    });
    return lines.join('\r\n')+'\r\n';
  }
  return {open,csv};
})();
