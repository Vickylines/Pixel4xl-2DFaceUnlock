import assert from 'node:assert/strict';
import test from 'node:test';
import {crc32,inflateSync} from 'node:zlib';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/apng.js';
import '../web/sheet-layout.js';
import '../web/film-reader.js';

const scene={failure:1150,retry:1920,success:1928,horizon:4880,end:4880};
const input=(source,signal=new AbortController().signal)=>MotionFilm.open(new Blob([source]),650,signal);
async function encode(aligned) {
  const options={fps:15,rate:.5,aligned};
  const {times}=MotionSamples.plan(scene,15,650,aligned);
  const animation=await MotionPng.encode({
    document:MotionData.loopDocument(scene,2,1,scene.retry,options),at:scene.retry,rate:.5,
    width:600,height:451,times,signal:new AbortController().signal,progress:()=>{},
    frame(at) {
      const pixels=new Uint32Array(600*451);
      pixels.fill(0xff778899);
      if(at>=scene.retry&&at<scene.success) pixels[600*29+10]=0xff123456;
      return pixels;
    },
  });
  return Buffer.from(await animation.arrayBuffer());
}

const original=await encode(true);
function change(name,number,edit,repair=true) {
  const data=Buffer.from(original);
  let index=0;
  for(let pos=8;pos<data.length;) {
    const end=pos+8+data.readUInt32BE(pos);
    if(data.toString('ascii',pos+4,pos+8)===name && ++index===number) {
      edit(data.subarray(pos+8,end));
      if(repair) data.writeUInt32BE(crc32(data.subarray(pos+4,end)),end);
      return data;
    }
    pos=end+4;
  }
  throw Error('Missing block '+name+' '+number);
}

test('read frame rectangles, individual holds, playback speed and poster from a real Studio APNG',async()=>{
  const film=await input(original);
  assert.equal(film.difference,-1);
  assert.equal(film.frames.length,73);
  assert.equal(film.elapsed,4880);
  assert.equal(film.poster.at,1920);
  assert.equal(film.speed,.5);
  const retry=film.events.find(e=>e.key==='retry');
  assert.equal(retry.match.index,29);
  const {x,y,w,h,at,ms}=film.frames[29];
  assert.deepEqual({x,y,w,h,at,ms},{x:10,y:29,w:1,h:1,at:1920,ms:8});
  const png=Buffer.from(await (await film.raster(film.frames[29])).arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1,1]);
  const start=png.indexOf('IDAT');
  const image=inflateSync(png.subarray(start+4,start+4+png.readUInt32BE(start-4)));
  assert.deepEqual([...image],[0,0x56,0x34,0x12,255]);
  const lines=MotionFilm.csv(film).trim().split('\r\n');
  assert.equal(lines.length,74);
  assert.equal(lines[30],'30,1920,8,3840,16,10,29,1,1,600,451,'+film.frames[29].length);
});

test('the poster can show a retry that none of the animated frames actually sample',async()=>{
  const film=await input(await encode(false));
  assert.equal(film.difference,-1);
  assert.equal(film.poster.at,1920);
  const {match}=film.events.find(e=>e.key==='retry');
  assert.equal(match.count,0);
  assert.deepEqual([film.frames[match.before].at,film.frames[match.after].at],[1867,1933]);
});

test('a different hold with a valid checksum is reported from the file, independently of the stored timeline',async()=>{
  const file=change('fcTL',29,body=>body.writeUInt16BE(body.readUInt16BE(20)+8,20));
  const film=await input(file);
  assert.equal(film.difference,28);
  assert.equal(film.elapsed,4888);
  assert.equal(film.frames[29].at,1928);
  const retimed=await input(film.atRate(.25));
  assert.equal(retimed.difference,28);
  assert.equal(retimed.frames[29].at,1928);
  assert.equal(retimed.speed,.25);
  assert.equal(film.events.find(e=>e.key==='retry').match.count,0);
});

test('identify the first broken block or frame and stop when a file is closed',async()=>{
  for(const [data,why] of [
    [change('fdAT',30,b=>{b[5]^=4;},false),/第 30 帧.*校验/],
    [change('fcTL',1,b=>b.writeUInt32BE(599,4)),/第 1 帧.*区域/],
    [change('fdAT',2,b=>b.writeUInt32BE(99)),/第 2 帧.*序号/],
    [change('acTL',1,b=>b.writeUInt32BE(72)),/帧数/],
    [change('fcTL',5,b=>b.writeUInt16BE(0,22)),/第 5 帧.*倍率/],
    [original.subarray(0,-2),/文件/],
    [Buffer.concat([original,Buffer.of(0)]),/文件末尾/],
  ]) await assert.rejects(input(data),why);
  const controller=new AbortController();
  const film=await input(original,controller.signal);
  controller.abort();
  await assert.rejects(film.raster(film.poster),{name:'AbortError'});
});
