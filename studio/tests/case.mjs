import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {rendererPage,framePairs} from './frames.mjs';
import {launch,engine} from './support.mjs';
import {measurements} from './measurements.mjs';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../inspection/parity.js';

const {values:options}=parseArgs({options:{baseline:{type:'string'}}});
const folder=resolve('reports',engine,'check');
const source=pathToFileURL(resolve('build/pixel-motion-check.html')).href;
const fixture=JSON.parse(await readFile('tests/padlock/trace-3.json'));
await mkdir(folder,{recursive:true});
const browser=await launch();
const errors=[];
async function open(file) {
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce',
    offline:engine==='chromium',acceptDownloads:true,viewport:{width:1440,height:930}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack || e.message);});
  await page.route(/^https?:/,req=>{errors.push(req.request().url());return req.abort();});
  await page.goto(file);
  return page;
}

function overlap(values,first) {
  const sum=col=>values.reduce((t,row)=>t+row[col],0);
  return sum(first)/sum(first+1);
}
const text=value=>(value*100).toFixed(2)+'%';

// Optional full comparison against a separately executed git baseline and
// the same Android run. Includes pixels below the alpha threshold.
async function checkReference(page,values) {
  const root=resolve('tests/padlock');
  const layout=JSON.parse(await readFile(resolve(root,'reference/layout.json')));
  const hashes=await page.evaluate(async()=>{
    const {trace:sample,references,layers}=JSON.parse(document.getElementById('recording').textContent);
    const trace=MotionData.traceFrom(sample,650);
    const renders=[createPlayer(DirectShadow),createPlayer(StudioPaint)];
    const hash=async pixels=>{
      const bytes=await crypto.subtle.digest('SHA-256',pixels);
      return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    };
    const results=[];
    for(const [i,id] of references.entries()) {
      const native=await inspectPixels.load(layers[id]);
      results.push(await Promise.all([native,...renders.map(run=>run(trace,i))].map(hash)));
    }
    return results;
  });
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const both=[pathToFileURL(resolve(options.baseline)).href,'web'];
  for(const [version,directory] of both.entries()) {
    const {page:other,ready}=await rendererPage(browser,layout,directory);
    const trace=MotionData.traceFrom(fixture,ready);
    for await(const {index,android,browser:rgba} of framePairs(other,root,layout,trace)) {
      assert.equal(hash(android),hashes[index][0],'Android sample '+(index+1));
      assert.equal(hash(rgba),hashes[index][version+1],'browser sample '+(index+1));
      const r=MotionParity.measure(android,rgba);
      const col=8+version*4;
      assert.deepEqual(values[index].slice(col,col+4),[r.overlap,r.union,MotionParity.iou(r),MotionParity.mae(r)]);
    }
    await other.close();
  }
  console.log(engine,hashes.length*3,'exact Android, original and current RGBA images');
}

try {
  const page=await open(source);
  const $=selector=>page.locator(selector);
  await $('html[data-frame]').waitFor();
  assert.equal(await $('#case-count').textContent(),'216');
  assert.equal(await $('#engine').isVisible(),false);
  assert.equal(await $('#styles').isVisible(),false);
  const values=await measurements(page,resolve(folder,'measurements.csv'));
  assert.equal(values.length,fixture.frames.length);
  assert.equal(values[0].length,16);
  for(const [index,row] of values.entries()) {
    assert.deepEqual(row.slice(0,8),[6,index+1,...fixture.frames[index]]);
    assert.equal(row[10],row[8]/row[9]);
    assert.equal(row[14],row[12]/row[13]);
    assert.ok(row[14]>.90 && row[15]<15,'sample '+(index+1));
  }
  const before=overlap(values,8),after=overlap(values,12);
  assert.equal(await $('#case-before').textContent(),text(before));
  assert.equal(await $('#case-after').textContent(),text(after));
  assert.ok(after>.97 && after>before);
  if(options.baseline) await checkReference(page,values);

  const target=144;
  const selected=values[target];
  assert.equal(selected[2],3200);
  assert.ok(selected[14]>selected[10]);
  await $('#modes button').last().click();
  await $('#worst').click();
  await $('#case-jump').click();
  await page.waitForFunction(()=>document.documentElement.dataset.frame==='local/0/144/1' &&
    !document.getElementById('save').disabled);
  assert.equal(await $('#elapsed').textContent(),'3.200 s');
  assert.deepEqual((await $('figure b').allTextContents()).slice(1),[text(selected[10]),text(selected[14])]);
  for(const width of [1440,1024,880,760,600,468,390,360,320,1440]) {
    await page.setViewportSize({width,height:930});
    const bad=await page.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      return [...document.querySelectorAll('html,body,header,button,figure,.result,td,th,h1,h2')]
        .filter(el=>el.clientWidth>0 && el.scrollWidth>el.clientWidth+2)
        .map(el=>el.id || el.tagName);
    });
    assert.deepEqual(bad,[],width+' px');
    if(width===390 || width===1440)
      await page.screenshot({path:resolve(folder,'local-'+width+'.png'),fullPage:true});
  }
  await $('#cost').click();
  assert.equal(await $('#frame-chart').getAttribute('aria-valuenow'),'145');
  const promised=page.waitForEvent('download');
  await $('#download').click();
  const saved=resolve(folder,'measurement.html');
  await (await promised).saveAs(saved);
  const back=await open(pathToFileURL(saved).href);
  await back.waitForSelector('html[data-ready=true]');
  assert.equal(await back.locator('#pick-trace option').count(),1);
  assert.match(await back.locator('#pick-trace option').innerText(),/轻锁/);
  assert.equal(await back.locator('#frame-chart').getAttribute('aria-valuenow'),'145');
  const report=await back.evaluate(()=>JSON.parse(document.getElementById('samples').textContent));
  assert.deepEqual(report,[fixture]);
  await back.locator('#newer').click();
  assert.equal(await back.locator('#frame-chart').getAttribute('aria-valuenow'),'146');
  await back.locator('#edit-clip').click();
  assert.equal(await back.locator('#seek').inputValue(),String(fixture.frames[145][0]));
  assert.deepEqual(errors,[]);
  console.log(engine,values.length,'rows, original',text(before),'current',text(after),
    'local rendering, comparison CSV, 320–1440 px, one-style report, edit');
} finally { await browser.close(); }
