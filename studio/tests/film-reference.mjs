import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chunks,combine} from './verify-png.mjs';

// Independent of the web reader, its sheet model and its seek algorithm.
// Use the exported control chunks and a Node zlib compositor. Read the two
// original images incrementally and retain just a hash per visible panel.
function source(file) {
  let settings,box,image,width,index=0,at=0;
  const frames=[];
  for(const {name,body} of chunks(file)) {
    if(name==='IHDR') {
      width=body.readUInt32BE(0);
      image=Buffer.alloc(4*width*body.readUInt32BE(4));
    }
    if(name==='iTXt') settings=JSON.parse(body.toString('utf8','Motion Studio\0\0\0\0\0'.length));
    if(name==='fcTL') {
      const [w,h,x,y]=[4,8,12,16].map(n=>body.readUInt32BE(n));
      const ms=body.readUInt16BE(20);
      box={w,h,x,y,at,end:at+ms};
      at+=ms;
    }
    if(name==='fdAT') frames.push({...box,zip:body.subarray(4)});
  }
  function pixels(time) {
    while(index<frames.length && frames[index].at<=time) {
      const next=frames[index++];
      combine(image,width,next,next.zip);
    }
    const {at,end}=frames[index-1],{fps,rate,aligned}=settings;
    return {image,data:[index,at,end,fps,rate,Number(aligned)]};
  }
  return {settings,width,starts:frames.map(f=>f.at),stop:at,pixels};
}

function panel(a,b,stride,x,y,w,h) {
  const hashes=[createHash('sha256'),createHash('sha256')];
  let changed=0,strong=0;
  for(let row=y;row<y+h;row++) {
    const from=4*(row*stride+x),until=from+w*4;
    hashes[0].update(a.subarray(from,until));
    hashes[1].update(b.subarray(from,until));
    for(let j=from;j<until;j+=4) {
      if(a[j]===b[j] && a[j+1]===b[j+1] && a[j+2]===b[j+2]) continue;
      changed++;
      if(Math.abs(a[j]-b[j])>15 || Math.abs(a[j+1]-b[j+1])>15 || Math.abs(a[j+2]-b[j+2])>15)
        strong++;
    }
  }
  return {hashes:hashes.map(hash=>hash.digest('hex')),changed,strong};
}

export function reference(left,right) {
  const a=source(left),b=source(right);
  const {failureMs:fail,retryMs:retry,successMs:success,columns,style,durationMs}=a.settings;
  const stop=Math.min(a.stop,b.stop,durationMs);
  const events=fail<0?[[success,'success']]:[[fail,'failure'],[fail+650,'ready'],[retry,'retry'],[success,'success']];
  const marks=[...new Set([...a.starts,...b.starts,...events.map(e=>e[0])])].filter(t=>t<stop).sort((i,j)=>i-j);
  marks.push(stop);
  const rows=marks.slice(0,-1).map((from,i)=>{
    const until=marks[i+1];
    const phaseTime=events.filter(e=>e[0]<=from).at(-1)?.[0];
    const phase=events.filter(e=>e[0]===phaseTime).map(e=>e[1]).join('+')||'initial';
    const x=a.pixels(from),y=b.pixels(from);
    const panels=columns===1?[panel(x.image,y.image,600,20,60,560,316)]:
      [0,1,2,3].map(k=>panel(x.image,y.image,a.width,20+(k%columns)*280,60+Math.floor(k/columns)*270,280,206));
    return {from,until,phase,a:x.data,b:y.data,panels};
  });
  function report(cell) {
    const track=cell===-1?'all':columns===1?style:[0,1,5,6][cell];
    const pixels=columns===1?560*316:280*206*(cell<0?4:1);
    return rows.map(row=>{
      const panels=cell<0?row.panels:[row.panels[cell]];
      const {from,until,phase,a,b}=row;
      const changed=panels.reduce((n,p)=>n+p.changed,0);
      const strong=panels.reduce((n,p)=>n+p.strong,0);
      const data=[from,until,until-from,phase,track,...a,...b,pixels,changed,strong];
      return {from,until,panels,changed,strong,pair:[a[0],b[0],cell].join('/'),data};
    });
  }
  return {report,settings:[a.settings,b.settings],stop};
}

export function checkCSV(bytes,rows) {
  const [header,...records]=bytes.toString().trimEnd().split('\r\n');
  assert.equal(header,'fromMs,untilMs,holdMs,phase,style,aFrame,aFromMs,aUntilMs,aFps,aRate,aAligned,bFrame,bFromMs,bUntilMs,bFps,bRate,bAligned,pixels,changed,delta16');
  assert.equal(records.length,rows.length);
  for(const [i,row] of rows.entries()) assert.equal(records[i],row.data.join(','),'at '+row.from+' ms');
}
