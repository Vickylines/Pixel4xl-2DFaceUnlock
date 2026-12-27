import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {launch,loadArt,engine} from './support.mjs';
import {source} from '../code.mjs';

const browser=await launch();
try {
  const page=await loadArt(browser);
  for(const name of ['scenario','raster','stage']) await page.addScriptTag({content:await source('web/'+name+'.js')});
  const report=await page.evaluate(()=>{
    const create=()=>{
      const el=document.createElement('canvas');
      el.width=372;
      el.height=258;
      el.getContext('2d',{willReadFrequently:true});
      return new StudioCanvas(el);
    };
    const results=[];
    const {repeat,first}=MotionStory;
    const custom={failure:1150,retry:1920,success:3100,horizon:4500,end:4880};
    const rightAway={failure:0,retry:650,success:650,horizon:3000,end:3000};
    const arrived={...first(),success:0};
    const pixels=canvas=>new Uint32Array(canvas.ctx.getImageData(0,0,372,258).data.buffer);
    for(let i=0;i<4;i++) {
      const last={},live=create(),reference=create();
      let rendered=0,checked=0;
      function compare(s,t,pull=0) {
        const drew=sampleFrame(live,i,s,t,pull,last);
        if(drew) rendered++;
        sampleFrame(reference,i,s,t,pull);
        const a=pixels(live),b=pixels(reference);
        for(let j=0;j<a.length;j++) {
          if(a[j]!==b[j]) throw Error('style '+i+' at '+t+' pixel '+j+' ('+a[j]+' vs '+b[j]+')');
        }
        checked++;
        return drew;
      }
      const story=repeat();
      for(let j=0;j<213;j++) compare(story,Math.round(j*1000/30));
      const standard=rendered;
      for(const t of [7100,7100,2451,2451,2451,1800,3520,3519,5319,5320,0,0]) compare(story,t);
      for(const pull of [0,.25,.6,1,1,.35,0]) compare(story,3210,pull);
      for(const s of [custom,first(),rightAway,arrived]) {
        for(const t of [0,1,s.failure-1,s.failure,s.retry-1,s.retry,s.success-1,s.success,s.end-1,s.end,0]) {
          if(t>=0) compare(s,t);
        }
      }
      results.push({style:i,standard,checked,rendered});
    }
    return results;
  });
  assert.ok(report.every(row=>row.standard<213 && row.rendered<row.checked));
  const sum=k=>report.reduce((n,t)=>n+t[k],0);
  console.log(engine,'7.1 s at 30 fps',sum('standard'),'draws of 852, saved',852-sum('standard'));
  console.log('RGBA pixel parity',sum('checked'),'frames including jumps, repeated seeks, final holds and swipe progress');
  await mkdir('reports/'+engine,{recursive:true});
  await writeFile('reports/'+engine+'/reuse.json',JSON.stringify(report,null,2)+'\n');
} finally { await browser.close(); }
