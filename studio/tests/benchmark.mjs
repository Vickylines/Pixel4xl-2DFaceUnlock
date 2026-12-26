import {launch,loadArt,engine} from './support.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
const browser=await launch();
const modes=process.argv.includes('--compare')?['triangles','batched']:['batched'];
const sets=[];
const rounds=5;
try {
  for(const mode of modes) {
    const page=await loadArt(browser);
    if (mode==='triangles') await page.evaluate(()=>{
      // Same source, same inputs. Disable the halo shortcut and upload
      // every mesh immediately instead of combining exposures.
      const triangle=StudioMesh.draw;
      StudioMesh.draw=(...args)=>{
        triangle(...args,false);
        StudioMesh.flush();
      };
    });
    await page.evaluate(()=>{
      const stages=Array.from({length:4},()=>{
        const canvas=document.createElement('canvas');
        canvas.width=680; canvas.height=488;
        return new StudioCanvas(canvas);
      });
      window.play=()=>{
        const times=[[],[],[],[],[]];
        for (let n=0;n<213;n++) {
          const t=Math.round(n*1000/30), before=performance.now();
          for(let i=0;i<4;i++) {
            const start=performance.now();
            const c=stages[i];
            c.clear();
            c.ctx.translate(340,488*.45);
            c.ctx.scale(680/186,680/186);
            art.sample(i,t,1800,3520,5320,true);
            art.draw(c,i,true,0);
            times[i].push(performance.now()-start);
          }
          times[4].push(performance.now()-before);
        }
        return times;
      };
      play();
    });
    sets.push({page,mode,times:[[],[],[],[],[]]});
  }
  for (let k=0;k<rounds;k++) {
    for (const run of (k%2 ? sets.toReversed() : sets)) {
      const result=await run.page.evaluate(()=>play());
      result.forEach((row,i)=>run.times[i].push(...row));
    }
  }
  const stats={engine,version:browser.version(),rounds,samples:rounds*213,styles:{}};
  for (const run of sets) {
    const data={};
    const labels=['halo','island','focus','padlock','together'];
    run.times.forEach((values,i)=>{
      values.sort((a,b)=>a-b);
      const rank=q=>Number(values[Math.ceil(values.length*q)-1].toFixed(3));
      data[labels[i]]={median:rank(.5),p95:rank(.95),p99:rank(.99)};
      console.log(run.mode,labels[i],JSON.stringify(data[labels[i]]));
    });
    stats.styles[run.mode]=data;
  }
  await mkdir('reports',{recursive:true});
  await writeFile('reports/benchmark-'+engine+'.json',JSON.stringify(stats,null,2)+'\n');
} finally {await browser.close();}
