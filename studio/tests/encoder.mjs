import assert from 'node:assert/strict';
import {engine,launch} from './support.mjs';

const browser=await launch();
const errors=[];
try {
  const page=await browser.newPage({reducedMotion:'reduce',locale:'zh-CN'});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/.test(request.url()))errors.push('remote request');});
  await page.goto(new URL('../build/pixel-motion.html',import.meta.url).href);
  await page.waitForSelector('html[data-ready]');
  const report=await page.evaluate(async()=>{
    const stats={started:0,closed:0,max:0,transferred:0};
    const Native=Worker;
    window.Worker=class extends Native {
      constructor(...args) {
        super(...args);
        stats.started++;
        this.pending=0;
        this.addEventListener('message',()=>this.pending--);
      }
      postMessage(data,list) {
        super.postMessage(data,list);
        if(data.pixels.byteLength) throw Error('The worker did not take ownership');
        stats.transferred++;
        stats.max=Math.max(stats.max,++this.pending);
      }
      terminate() {stats.closed++;super.terminate();}
    };
    const available=(hardwareConcurrency,deviceMemory)=>MotionPng.canOverlap({hardwareConcurrency,deviceMemory});
    const limits=[available(2,8),available(8,2),available(8),available(4,4)];
    const width=125,height=76,times=[0,33,46,50,104,112,168,201,231,250,282,333];
    const frame=ms=>{
      const pixels=new Uint32Array(width*height);
      // Consecutive holds, distant single pixels and an opaque colour ramp.
      for(let k=0;k<pixels.length;k++) pixels[k]=0xff555555+(k%63)*0x010101;
      pixels[ms<50?0:ms<168?width+3:pixels.length-1]=0xff447755;
      return pixels;
    };
    const options={width,height,at:112,times,frame,rate:.5};
    async function run(background,cancelAt=0) {
      const controller=new AbortController();
      const progress=[];
      try {
        const file=await MotionPng.encode({...options,background,signal:controller.signal,progress:n=>{
          progress.push(n);
          if(n===cancelAt)controller.abort();
        }});
        return {progress,bytes:new Uint8Array(await file.arrayBuffer())};
      } catch(e) {
        if(e.name!=='AbortError')throw e;
        return {progress,cancelled:true};
      }
    }
    const before=await run(false);
    const cancelled=await run(true,3);
    const after=await run(true);
    const equal=before.bytes.length===after.bytes.length&&before.bytes.every((b,i)=>b===after.bytes[i]);
    const actual=after.progress.join();
    const expected=times.slice(1).map((_,i)=>i+1).join();
    return {limits,stats,cancelled,equal,actual,expected,bytes:before.bytes.length};
  });
  assert.deepEqual(errors,[]);
  assert.deepEqual(report.limits,[false,false,false,true]);
  assert.deepEqual(report.cancelled,{progress:[1,2,3],cancelled:true});
  assert.equal(report.stats.started,2);
  assert.equal(report.stats.closed,2);
  assert.equal(report.stats.max,2);
  assert.equal(report.stats.transferred,17); // 5 before cancellation, 12 on export
  assert.equal(report.equal,true);
  assert.equal(report.actual,report.expected);
  console.log(engine,'same PNG bytes',report.bytes,'ordered transfers',report.stats.transferred,'peak',report.stats.max);
} finally {
  await browser.close();
}
