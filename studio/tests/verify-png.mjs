import assert from 'node:assert/strict';
import {crc32,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const digest=pixels=>createHash('sha256').update(pixels).digest('hex');
export function* chunks(file) {
  assert.equal(file.readBigUInt64BE(0),0x89504e470d0a1a0an);
  for(let pos=8;pos<file.length;) {
    const len=file.readUInt32BE(pos),after=pos+8+len;
    const name=file.toString('ascii',pos+4,pos+8);
    assert.equal(crc32(file.subarray(pos+4,after)),file.readUInt32BE(after),'CRC '+name);
    yield {name,body:file.subarray(pos+8,after)};
    pos=after+4;
  }
}

export function combine(canvas,width,box,zip) {
  const {x,y,w,h}=box;
  const data=inflateSync(zip);
  assert.equal(data.length,(w*4+1)*h);
  for(let row=0;row<h;row++) {
    const start=row*(w*4+1),filter=data[start];
    assert.ok(filter===0 || filter===1);
    const pixels=data.subarray(start+1,start+1+w*4);
    if(filter===1) for(let i=4;i<pixels.length;i++) pixels[i]+=pixels[i-4];
    let dest=((y+row)*width+x)*4;
    for(let i=0;i<w*4;i+=4,dest+=4) {
      if(pixels[i+3]===0) continue;
      assert.equal(pixels[i+3],255);
      canvas[dest]=pixels[i];
      canvas[dest+1]=pixels[i+1];
      canvas[dest+2]=pixels[i+2];
      canvas[dest+3]=255;
    }
  }
}

// Reference pixels from zlib and a simple byte compositor. The viewer
// decodes each tile through the browser's PNG path and a rolling canvas.
export function filmEvidence(file) {
  const full=[],tiles=[],csv=[];
  let canvas,width,height,box,start=0;
  for(const {name,body} of chunks(file)) {
    if(name==='IHDR') {
      width=body.readUInt32BE(0);
      height=body.readUInt32BE(4);
      canvas=Buffer.alloc(width*height*4);
    } else if(name==='IDAT') {
      combine(canvas,width,{x:0,y:0,w:width,h:height},body);
      full.push(digest(canvas));
      canvas.fill(0);
    } else if(name==='fcTL') {
      const [w,h,x,y]=[4,8,12,16].map(i=>body.readUInt32BE(i));
      box={x,y,w,h,ms:body.readUInt16BE(20),speed:body.readUInt16BE(22)/1000};
    } else if(name==='fdAT') {
      const pixels=Buffer.alloc(canvas.length),data=body.subarray(4);
      combine(pixels,width,box,data);
      combine(canvas,width,box,data);
      const {x,y,w,h,ms,speed}=box;
      csv.push([full.length,start,ms,start/speed,ms/speed,x,y,w,h,width,height,data.length]);
      start+=ms;
      full.push(digest(canvas));
      tiles.push(digest(pixels));
    }
  }
  return {full,tiles,csv};
}

export async function verify(page,file,{scene=null,fps=30,rate=1,at=1100,columns=4,style=columns===1?5:-1,aligned=true,inputs}={}) {
  const width=columns===4?1160:600,height=columns===1?451:columns===2?611:341;
  const end=scene?.end??7100,count=Math.round(end*fps/1000);
  const image=Buffer.alloc(width*height*4);
  let seq=0,time=0,box,finish=false,settings;
  const results=[],starts=[];
  for(const {name,body} of chunks(file)) {
    const read=offset=>body.readUInt32BE(offset);
    switch(name) {
      case 'IHDR':
        assert.deepEqual([read(0),read(4),body[8],body[9]],[width,height,8,6]);
        break;
      case 'acTL':
        assert.deepEqual([read(0),read(4)],[count,0]);
        break;
      case 'iTXt': {
        assert.equal(settings,undefined);
        const prefix='Motion Studio\0\0\0\0\0';
        assert.equal(body.toString('ascii',0,prefix.length),prefix);
        settings=JSON.parse(body.toString('utf8',prefix.length));
        break;
      }
      case 'IDAT':
        combine(image,width,{w:width,h:height,x:0,y:0},body);
        results.push(digest(image));
        image.fill(0);
        break;
      case 'fcTL':
        assert.equal(read(0),seq++);
        box={w:read(4),h:read(8),x:read(12),y:read(16)};
        assert.ok(box.x+box.w<=width && box.y+box.h<=height);
        assert.equal(body[24],0);
        assert.equal(body[25],seq===1?0:1);
        if(!aligned) assert.equal(time,Math.round((results.length-1)*1000/fps));
        starts.push(time);
        assert.equal(body.readUInt16BE(22),1000*rate);
        assert.ok(body.readUInt16BE(20)>0);
        time+=body.readUInt16BE(20);
        break;
      case 'fdAT':
        assert.equal(read(0),seq++);
        combine(image,width,box,body.subarray(4));
        results.push(digest(image));
        break;
      case 'IEND':
        finish=true;
        break;
      default: assert.fail('unexpected chunk '+name);
    }
  }
  assert.equal(time,end);
  assert.deepEqual(settings,{
    format:'motion-loop',version:1,style,columns,fps,rate,aligned,coverMs:at,
    failureMs:scene?.failure??1800,retryMs:scene?.retry??3520,successMs:scene?.success??5320,
    horizonMs:scene?.horizon??7100,durationMs:end
  });
  assert.ok(finish);
  assert.equal(results.length,count+1);
  assert.equal(starts.length,count);
  assert.equal(starts[0],0);
  if(aligned) {
    const {failure,retry,success}=scene??{failure:1800,retry:3520,success:5320};
    const marks=failure<0?[success]:[failure,failure+650,retry,success];
    const boundaries=[...new Set([0,...marks,end])];
    for(const t of marks) assert.ok(starts.includes(t),'missing event at '+t+' ms');
    for(const [i,stop] of boundaries.slice(1).entries()) {
      const span=starts.filter(t=>t>=boundaries[i] && t<stop);
      const holds=span.map((t,j)=>(span[j+1]??stop)-t);
      assert.ok(Math.max(...holds)-Math.min(...holds)<=1);
    }
  }
  if(inputs) {
    const errors=results.flatMap((value,i)=>value===inputs[i]?[]:[i-1]);
    assert.equal(inputs.length,results.length);
    assert.deepEqual(errors,[],'Encoded pixels changed in frames '+errors.slice(0,5).join(', '));
  }
  // Redraw the poster and all frames with a fresh sheet. Compare the full
  // RGBA data after decoding and compositing, not just the APNG metadata.
  const expected=await page.evaluate(async ({starts,at,columns,scene})=>{
    const styles=[...document.querySelectorAll('#artworks button')].map(button=>({
      button,label:button.querySelector('strong').textContent,info:button.querySelector('small')
    }));
    const sheet=new FrameSheet(styles,scene??MotionStory.repeat(),columns,.5);
    for(const style of sheet.items) style.last=null; // uncached reference
    const fingerprints=[];
    for(const t of [at,...starts]) {
      const data=sheet.frame(t);
      const digest=await crypto.subtle.digest('SHA-256',data);
      fingerprints.push(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''));
    }
    return fingerprints;
  },{starts,at,columns,scene});
  const diff=results.flatMap((value,i)=>value===expected[i]?[]:[i-1]);
  console.log('RGBA comparison',count+1,'images',time,'ms',diff.length,'differences',diff.slice(0,10));
  assert.deepEqual(diff,[],'Independent redraw differed at '+diff.slice(0,5)
    .map(i=>i<0?'cover':starts[i]+' ms (frame '+(i+1)+')').join(', '));
  return starts;
}
