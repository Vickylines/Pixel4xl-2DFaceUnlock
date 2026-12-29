// Run after build.mjs. Alternate two paths through the same comparison,
// keeping file bytes, browser context, zoom, probes and crop boxes fixed.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {engine,launch} from './support.mjs';
import {reference} from './film-reference.mjs';

const size=Number(process.argv[2]||5);
const folder=resolve('reports',engine,'film');
const file=pathToFileURL(resolve('build/pixel-motion-proof.html'));
const sample=id=>readFile('samples/film/'+id+'.png');
const rows=reference(await sample('uniform'),await sample('aligned')).report(0);
const browser=await launch(),errors=[];
const page=await browser.newPage({viewport:{width:1366,height:900},
  offline:engine==='chromium',reducedMotion:'reduce',locale:'zh-CN'});
page.on('pageerror',error=>errors.push(error.message));
await page.route(/^https?:/,route=>{errors.push(route.request().url());route.abort();});
await page.addInitScript(()=>{
  if(location.search.includes('canvas')) Object.defineProperty(window,'DecompressionStream',{value:undefined});
  const track=new MutationObserver(()=>{
    if(document.querySelector('.diff-gallery[aria-busy=false][data-pair]')) {
      window.loadedAt=performance.now();
      track.disconnect();
    }
  });
  track.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['data-pair']});
});

async function run(mode,cycle) {
  await page.goto(file.href+'?'+mode+'='+cycle);
  await page.waitForFunction(()=>window.loadedAt!==undefined,null,{timeout:90000});
  const measure=await page.evaluate(async points=>{
    const stream=typeof DecompressionStream==='function';
    const input=document.getElementById('diff-seek'),gallery=document.querySelector('.diff-gallery');
    document.getElementById('diff-zoom').click();
    async function go(t) {
      input.value=t;
      input.dispatchEvent(new Event('input'));
      if(gallery.getAttribute('aria-busy')==='true') await new Promise(resolve=>{
        const done=new MutationObserver(()=>{
          if(gallery.getAttribute('aria-busy')==='false') {
            done.disconnect();
            resolve();
          }
        });
        done.observe(gallery,{attributes:true,attributeFilter:['aria-busy']});
      });
    }
    const seek=[];
    for(let i=0;i<38;i++) {
      const t=performance.now();
      await go((i*1583+1187)%4880);
      seek.push(performance.now()-t);
    }
    // Read the visible canvases only after timing, once per implementation.
    const images=[];
    for(const point of points) {
      await go(point);
      const row=[];
      for(const id of ['a','b','map']) {
        const surface=document.getElementById('diff-'+id);
        const data=surface.getContext('2d').getImageData(0,0,surface.width,surface.height).data;
        const value=await crypto.subtle.digest('SHA-256',data);
        row.push(Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,'0')).join(''));
      }
      images.push(row);
    }
    return {stream,open:window.loadedAt,seek,images};
  },cycle===0?rows.map(row=>row.from):[]);
  assert.equal(measure.stream,mode==='pixels');
  return measure;
}
const rounded=n=>Math.round(n*100)/100;
function median(values) {
  const items=values.slice().sort((a,b)=>a-b),mid=Math.floor(items.length/2);
  return rounded(items.length%2?items[mid]:(items[mid-1]+items[mid])/2);
}
try {
  const evidence={engine,version:browser.version(),rounds:size,viewport:[1366,900],intervals:rows.length};
  const data={canvas:[],pixels:[]};
  const native=await run('canvas',0);
  const direct=await run('pixels',0);
  for(const [i,frame] of rows.entries()) {
    assert.deepEqual(native.images[i].slice(0,2),frame.panels[0].hashes,'source at '+frame.from);
    assert.deepEqual(direct.images[i],native.images[i],'compared at '+frame.from);
  }
  evidence.verifiedImages=3*rows.length;
  for(let round=1;round<=size;round++) {
    for(const name of round%2?['canvas','pixels']:['pixels','canvas']) {
      const {open,seek}=await run(name,round);
      console.log(engine,round,name,'open',rounded(open),'seek',median(seek));
      data[name].push({openMs:rounded(open),seekMs:seek.map(rounded)});
    }
  }
  assert.deepEqual(errors,[]);
  for(const [name,runs] of Object.entries(data)) {
    evidence[name]={openMedianMs:median(runs.map(r=>r.openMs)),seekMedianMs:median(runs.flatMap(r=>r.seekMs)),runs};
  }
  await mkdir(folder,{recursive:true});
  await writeFile(resolve(folder,'benchmark.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(engine,evidence.verifiedImages,'images matched,',size,'alternating rounds');
} finally {
  await browser.close();
}
