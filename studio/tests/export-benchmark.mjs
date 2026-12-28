// Keep one canvas per layout across all paired trials. The same frames and
// metadata must result in identical bytes in both paths on this browser.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {engine,launch} from './support.mjs';

const rounds=Number(process.argv[2]??6);
assert.ok(Number.isInteger(rounds)&&rounds>0);
const browser=await launch();
const root=resolve('reports',engine);
await mkdir(root,{recursive:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',locale:'zh-CN'});
  await page.route(/^https?:/,route=>route.abort());
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const report={engine,version:browser.version(),rounds,layouts:[]};
  for(const columns of [4,1]) {
    const wide=columns===4;
    const file=wide?'pixel-motion.html':'pixel-motion-sampling.html';
    await page.setViewportSize(wide?{width:1440,height:900}:{width:390,height:844});
    await page.goto(new URL('../build/'+file,import.meta.url).href);
    await page.waitForSelector('html[data-ready]');
    const layout=await page.evaluate(async({columns,rounds})=>{
      const wide=columns===4,index=wide?-1:2;
      const scene=wide?MotionStory.repeat():JSON.parse(document.querySelector('#setting').textContent).scene;
      const at=wide?1100:1920,fps=wide?30:15,rate=wide?1:.5;
      const styles=[...document.querySelectorAll('#artworks button')].map((button,i)=>({
        button:{hidden:!wide&&i!==index},label:button.querySelector('strong').textContent,
        info:button.querySelector('small')
      }));
      const sheet=new FrameSheet(styles,scene,columns,.5);
      const {times}=MotionSamples.plan(scene,fps,art.readyAfter(),true);
      const metadata=MotionData.loopDocument(scene,index,columns,at,{fps,aligned:true,rate});
      const {frame,width,height}=sheet;
      const results=[];
      const repaint=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      async function trial(background) {
        await repaint();
        const start=performance.now();
        let last=start,gap=0,handle;
        const tick=()=>{
          const now=performance.now();
          gap=Math.max(gap,now-last);
          last=now;
          handle=requestAnimationFrame(tick);
        };
        tick();
        const file=await MotionPng.encode({width,height,frame,at,times,rate,document:metadata,
          background,signal:new AbortController().signal,progress(){}});
        const elapsedMs=Math.round(performance.now()-start);
        await repaint();
        cancelAnimationFrame(handle);
        const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
        const sha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
        return {background,elapsedMs,longestFrameMs:Math.round(gap),bytes:file.size,sha256};
      }
      await trial(false);
      await trial(true);
      for(let i=0;i<rounds;i++) {
        for(const mode of i%2?[true,false]:[false,true])results.push(await trial(mode));
      }
      return {columns,width,height,frames:times.length-1,fps,rate,defaultBackground:MotionPng.canOverlap(navigator),results};
    },{columns,rounds});
    assert.equal(new Set(layout.results.map(r=>r.sha256)).size,1);
    const {sha256,bytes}=layout.results[0];
    const trials=layout.results.map(({background,elapsedMs,longestFrameMs})=>({background,elapsedMs,longestFrameMs}));
    report.layouts.push({...layout,bytes,sha256,results:trials});
    for(const use of [false,true]) {
      const records=trials.filter(r=>r.background===use);
      const median=key=>{
        const a=records.map(r=>r[key]).sort((a,b)=>a-b);
        return (a[(a.length-1)>>1]+a[a.length>>1])/2;
      };
      console.log(columns,use?'worker':'page',median('elapsedMs'),'ms, median longest frame',median('longestFrameMs'),'ms',bytes,'bytes');
    }
  }
  assert.deepEqual(errors,[]);
  await writeFile(resolve(root,'export-times.json'),JSON.stringify(report,null,2)+'\n');
} finally {
  await browser.close();
}
