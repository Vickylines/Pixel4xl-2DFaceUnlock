// Compare full enumeration with early stopping on identical retained frames.
// Drawing and histogram extraction are outside both timers.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {engine,launch} from './support.mjs';

const b=await launch();
try {
  const page=await b.newPage({locale:'zh-CN'});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(resolve('build/pixel-motion-light.html')).href);
  await page.locator('#export:enabled').waitFor();
  const sample=await page.evaluate(async()=>{
    const {grid,origin,passCount,index,fit}=LightMeter;
    const readings=[];
    const inputs=[];
    for(const c of document.querySelectorAll('#papers canvas')) {
      const data=c.getContext('2d').getImageData(0,0,720,1440).data;
      const map=LightMeter.surface(data);
      for(let i=0;i<4;i++) inputs.push([map,await LightFrames.gather(i)]);
    }
    function full(map,frames) {
      let winner,low=-1,top=-1,distance=Infinity;
      for(const p of grid) {
        let min=1,sum=0;
        const at=index(p);
        for(const frame of frames) {
          const r=passCount(map,frame,at,3)/frame.ink.length;
          min=Math.min(r,min);
          sum+=r;
        }
        const d=(p.x-origin.x)**2+(p.y-origin.y)**2;
        const mean=sum/frames.length;
        if(min>low || min===low && (mean>top || mean===top&&d<distance)) {
          winner=p;low=min;top=mean;distance=d;
        }
      }
      return {p:winner,min:low,mean:top};
    }
    const run={
      full,
      ordered:(map,frames)=>fit(map,frames,3).best
    };
    let first;
    for(let n=-2;n<8;n++){
      const row={};
      for(const key of (n%2===0?['full','ordered']:['ordered','full'])) {
        const start=performance.now();
        const result=inputs.map(([map,frames])=>run[key](map,frames));
        row[key]=performance.now()-start;
        const values=JSON.stringify(result.map(({p,min,mean})=>[p.x,p.y,min,mean]));
        first??=values;
        if(first!==values) throw Error('choice or score changed');
      }
      if(n>=0) readings.push(row);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    const median=key=>{
      const a=readings.map(row=>row[key]).sort((a,b)=>a-b);
      return (a[3]+a[4])/2;
    };
    return {styles:4,papers:3,target:3,candidates:grid.length,ticks:LightMeter.ticks.length,
      full:median('full'),ordered:median('ordered'),readings};
  });
  assert.equal(sample.readings.length,8);
  await mkdir('reports/'+engine,{recursive:true});
  await writeFile('reports/'+engine+'/light-speed.json',
    JSON.stringify({engine,version:b.version(),...sample},null,2)+'\n');
  console.log(engine,b.version(),'12 choices in ms',sample.full,sample.ordered,'eight alternating rounds');
} finally {await b.close();}
