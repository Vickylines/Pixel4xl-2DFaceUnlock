import {launch,engine} from './support.mjs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import '../web/timeline/model.js';
const source=['45','60','90','120x60','120'];
const content=await Promise.all(source.map(f=>readFile('samples/timeline/'+f+'.json','utf8')));
const dataset=content.flatMap(r=>JSON.parse(r)), expected=Presentation.study(dataset).sheets;
const browser=await launch(),issues=[];
const page=await browser.newPage({viewport:{width:1350,height:980},locale:'zh-CN',reducedMotion:'reduce',offline:engine==='chromium'});
page.on('pageerror',e=>issues.push(e.message));
page.setDefaultTimeout(20000);
const results=[];
try{
 await page.goto(new URL('../build/pixel-motion-presentation.html',import.meta.url).href);
 await page.locator('#detail summary').click()
 await page.locator('#detail-value').filter({hasText:'框内'}).waitFor();
 for(const record of dataset){
  const {mode,hz,retryMs,number}=record;
  const group=expected.filter(x=>x.run===record);
  const output=await page.evaluate(({mode,hz,retryMs,number,options})=>{
   const $=id=>document.getElementById(id);
   document.querySelector('[data-group="'+hz+'/'+mode+'/'+retryMs+'"]').click()
   // Independent summed-area table, with ties ordered by distance and then scan order.
   function independent(a,b){
    const pixels=new Uint8Array(372*258);let changed=0;
    for(let k=0;k<a.length;k+=4){
      const r1=a[k+3],r2=b[k+3];
      if(Math.abs(r1-r2)>=12||[0,1,2].some(c=>Math.abs(a[k+c]*r1-b[k+c]*r2)>=3060)){
        changed++;pixels[k/4]=1;
      }
    }
    const integral=new Int32Array(373*259);
    for(let y=0;y<258;y++){
     let sum=0;
     for(let x=0;x<372;x++){
      sum+=pixels[y*372+x];
      integral[(y+1)*373+x+1]=sum+integral[y*373+x+1];
     }
    }
    let best=-1,near=Infinity,corner;
    for(let y=0;y<=215;y++)for(let x=0;x<=310;x++){
      const a=y*373+x,b=a+43*373;
      const value=integral[b+62]-integral[b]-integral[a+62]+integral[a];
      const d=(155-x)**2+(107.5-y)**2;
      if(value>best||value===best&&d<near){best=value;near=d;corner=[x,y];}
    }
    return {changed,best,corner};
   }
   const out=[];
   const scene={failure:1150,retry:retryMs,success:retryMs+8};
   for(const {index,style,times} of options){
    document.querySelector('[data-index="'+index+'"]').click();
    const layers=times.map((ms,i)=>sampleLayer({style,frames:times.map(t=>[t]),scene},i).pixels);
    const info=[style,times];
    for(const [i,key] of ['earlier','later'].entries()){
      $(key).click();
      const q=independent(layers[i],layers[i+1]);
      const count=Number($(key).querySelector('strong').textContent.split(' ')[0].replaceAll(',',''));
      const pos=$('detail-value').textContent.replace(/(\d),(\d{3})/g,'$1$2');
      const [x,y,,,best]=pos.match(/\d+/g).map(Number);
      if(count!==q.changed||x!==q.corner[0]||y!==q.corner[1]||best!==q.best)
        throw Error([index,style,i,count,q.changed,best,q.best,pos,q.corner].join('|'));
      info.push(q);
    }
    out.push(info)
   }
   return out;
  },{mode,hz,retryMs,number,options:group.map(item=>({index:item.index,style:item.style,times:item.rows.slice(item.focus-1,item.focus+2).map(r=>r[0])}))});
  results.push({mode,hz,retryMs,number,output});
 }
 assert.deepEqual(issues,[]);
 await mkdir('reports/'+engine+'/timeline',{recursive:true});
 await writeFile('reports/'+engine+'/timeline/differences.json',JSON.stringify(results));
 console.log(browser.version(),results.length,results.reduce((s,r)=>s+r.output.length*2,0),'verified',JSON.stringify(results[18].output[2]));
}finally{await browser.close()}
