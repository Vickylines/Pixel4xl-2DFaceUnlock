import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {buffer} from 'node:stream/consumers';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/pulse-model.js';
import {launch,engine} from './support.mjs';
import {verify} from './verify-png.mjs';

const {values}=parseArgs({options:{source:{type:'string'},shifts:{type:'string'}}});
const shifts=values.shifts?.split(',').map(Number)??Array.from({length:17},(_,i)=>i);
assert.ok(shifts.every(s=>Number.isInteger(s)&&s>=0&&s<=16));
assert.equal(new Set(shifts).size,shifts.length);
const folder=resolve('reports',engine,'events');
const studio=pathToFileURL(resolve('build/pixel-motion.html')).href;
const browser=await launch(),errors=[],records=[];

async function open(shift) {
  const key=String(shift).padStart(2,'0');
  const path=values.source?resolve(values.source,key,'scene-measurements','comparison.json')
    :resolve('samples/pulse/1',key+'.json');
  const [column]=PulseStudy.series([JSON.parse(await readFile(path,'utf8'))],650);
  const {scene}=column;
  assert.deepEqual(scene,{failure:1150,retry:1920+shift,success:1928+shift,horizon:4880,end:4880});
  const page=await browser.newPage({viewport:{width:1376,height:900},locale:'zh-CN',
    offline:engine==='chromium',acceptDownloads:true,reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>{errors.push(route.request().url().slice(0,90));route.abort();});
  await page.goto(studio);
  await page.locator('html[data-ready]').waitFor();
  // Keep the exact inputs to the encoder independent of the second draw
  // below. Take the digest before the worker takes ownership of the buffer.
  await page.evaluate(()=>{
    const encode=MotionPng.encode;
    MotionPng.encode=options=>{
      const frame=options.frame;
      window.encoderFrames=[];
      return encode({...options,frame:t=>{
        const pixels=frame(t);
        window.encoderFrames.push(crypto.subtle.digest('SHA-256',pixels).then(digest=>
          Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')));
        return pixels;
      }});
    };
  });
  const chooser=page.waitForEvent('filechooser');
  await page.locator('#open-files').click();
  await (await chooser).setFiles({name:key+'.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(MotionData.documentFor(scene,2)))});
  await page.locator('#previous-edit').waitFor();
  assert.equal(await page.locator('#artworks button:visible').count(),1);
  return {page,column};
}

async function measure(shift,page,{scene,rows},index) {
  const {fps,positions,match}=rows[index];
  const aligned=index%2===1;
  await page.locator('#media').click();
  await page.locator('#fps').selectOption(String(fps));
  await page.locator(aligned?'#aligned':'#uniform').click();
  const cue=page.locator('[data-cue=retry]');
  assert.equal(await cue.isEnabled(),match.count>0);
  if(match.count) await cue.click();
  const at=match.count?positions[match.index]:scene.success;
  await page.locator('#encode').click();
  await page.locator('#apng').waitFor({timeout:150000});
  const pending=page.waitForEvent('download');
  await page.locator('#apng').click();
  const download=await pending;
  const bytes=await buffer(await download.createReadStream());
  await download.delete();
  const inputs=await page.evaluate(()=>Promise.all(window.encoderFrames));
  let times;
  try {
    times=await verify(page,bytes,{scene,fps,aligned,columns:1,at,inputs});
  } catch(error) {
    // Save the first failing export and the raw encoder input hashes for replay.
    const id=['failed',shift,fps,aligned?'aligned':'uniform'].join('-');
    await mkdir(folder,{recursive:true});
    await writeFile(resolve(folder,id+'.png'),bytes);
    await writeFile(resolve(folder,id+'.json'),JSON.stringify({scene,positions,at,inputs})+'\n');
    throw error;
  }
  await page.locator('#dismiss').click();
  assert.deepEqual(times,positions);
  const hits=times.filter(t=>t>=scene.retry&&t<scene.success);
  assert.equal(hits.length,match.count);
  assert.deepEqual(hits,aligned?[scene.retry]:shift>=6&&shift<=13?[1933]:[]);
  records.push({shift,fps,aligned,retry:scene.retry,success:scene.success,
    hits,starts:times,bytes:bytes.length});
}

try {
  for(const shift of shifts) {
    const {page,column}=await open(shift);
    for(const index of [4,5,6,7]) await measure(shift,page,column,index);
    await page.close();
    assert.deepEqual(errors,[]);
    console.log(engine,'shift',shift,'ms verified at 15 and 30 fps');
  }
  const frames=records.reduce((total,r)=>total+r.starts.length,0);
  assert.equal(frames,shifts.length*438);
  const totals=[15,30].flatMap(fps=>[false,true].map(aligned=>
    records.filter(r=>r.aligned===aligned&&r.fps===fps&&r.hits.length).length));
  if(shifts.length===17) assert.deepEqual(totals,[8,17,8,17]);
  const report={engine,version:browser.version(),posters:records.length,frames,totals,records};
  await mkdir(folder,{recursive:true});
  await writeFile(resolve(folder,values.shifts?'selected.json':'all.json'),JSON.stringify(report)+'\n');
  console.log(engine,records.length,'APNG files',frames,'animation frames and',records.length,
    'posters verified. Windows sampled:',totals);
} finally {
  await browser.close();
}
