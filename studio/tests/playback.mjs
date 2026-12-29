import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,launch} from './support.mjs';
import {filmEvidence} from './verify-png.mjs';

const original=await readFile('samples/film/aligned.png');
const evidence=filmEvidence(original);

const dir=resolve('reports',engine,'film','playback');
await mkdir(dir,{recursive:true});
const browser=await launch();
const page=await browser.newPage({acceptDownloads:true,locale:'zh-CN',reducedMotion:'reduce',
  offline:engine==='chromium',viewport:{width:1380,height:894}});
page.setDefaultTimeout(60000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:/,r=>{errors.push(r.request().url().slice(0,100));return r.abort();});
const q=id=>page.locator('#'+id),find=id=>q('pb-'+id);
const text=id=>find(id).innerText();
const click=id=>find(id).click();
const target=path=>pathToFileURL(resolve(path)).href;
async function frame(i) {
  const canvas=page.locator('#pb-image[data-frame="'+i+'"]');
  await canvas.waitFor();
  const hash=await canvas.evaluate(async el=>{
    const raw=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
    const result=await crypto.subtle.digest('SHA-256',raw);
    return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
  });
  assert.equal(hash,evidence.full[i]);
}
const stamps=JSON.parse(await readFile('samples/film/callbacks.json','utf8')).series.slice(0,2).map(s=>s.times);
const shot=name=>page.screenshot({path:resolve(dir,name+'.png')});
const show=async file=>{
  await page.goto(target(file));
  await find('csv').waitFor();
};
async function download(id,filename) {
  const ready=page.waitForEvent('download');
  await click(id);
  const file=await ready,dest=resolve(dir,filename);
  assert.match(file.suggestedFilename(),/^浏览器试播-[\d.]+x\.(?:csv|html)$/);
  await file.saveAs(dest);
  return readFile(dest,'utf8');
}
function archive(html) {
  const parts=[...html.matchAll(/<script type="application\/octet-stream" data-motion-png="(\d+)">([^<]+)<\/script>/g)];
  const bytes=Buffer.concat(parts.map(([,id,s])=>{
    assert.equal(id,'0');
    return Buffer.from(s,'base64');
  }));
  assert.ok(bytes.equals(original));
  return JSON.parse(html.match(/<script id="setting"[^>]*>([^<]*)<\/script>/)[1]).refresh.playback;
}
function verify(report,expected) {
  const csv=report.trim().split('\r\n');
  const columns=csv.shift().split(',');
  assert.equal(columns.length,12);
  const rows=csv.map(line=>line.split(',').map(Number));
  const times=rows.map(row=>row[1]);
  times.push(times.at(-1)+rows.at(-1)[3]);
  if(expected)assert.deepEqual(times,expected);
  assert.equal(times[0],0);
  assert(times.at(-1)>=3000000&&times.at(-2)<3000000);
  const images=times.slice(0,-1).map(time=>evidence.csv.findLast(row=>row[1]*1000<=time)[0]);
  const last=evidence.csv.findLast(row=>row[1]*1000<3000000)[0];
  let hits=0;
  rows.forEach((row,i)=>{
    const [at,next]=times.slice(i,i+2);
    assert(at<=next);
    const hit=at>=1920000&&at<1928000;
    const skips=Math.max(0,(images[i+1]??last+1)-images[i]-1);
    assert.deepEqual(row,[i+1,at,at,next-at,images[i],Number(hit),1,0,3000000,1920000,1928000,skips]);
    hits+=Number(hit);
  });
  return {images,hits,times};
}

async function layout(w,h) {
  await page.setViewportSize({width:w,height:h});
  const clipped=await q('playback').evaluate(d=>[d,...d.querySelectorAll('button,strong,p,dd,dt,span,.pb-layout,.pb-controls,.pb-timeline')]
    .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>[el.id,el.className,el.scrollWidth,el.clientWidth]));
  assert.deepEqual(clipped,[],'at '+w+'px '+JSON.stringify(clipped));
}
async function seek(i) {
  await find('scrubber').evaluate((range,i)=>{
    range.value=i;
    range.dispatchEvent(new Event('input'));
  },i);
}

try {
  await show('build/pixel-motion-playback.html');
  await frame(29);
  assert.match(await text('heading'),/跨过/);
  assert.match(await text('name'),/WebKit/);
  assert.equal(await text('count'),'45 / 46');
  const a=verify(await download('csv','first.csv'),stamps[0]);
  assert.equal(a.hits,0);
  await shot('first');
  await click('crossed');
  await frame(30);
  assert.equal(await find('scrubber').getAttribute('max'),'0');
  assert(await find('before').isDisabled()&&await find('after').isDisabled());
  const state=archive(await download('save','skipped.html'));
  assert.deepEqual(state.runs,stamps);
  assert.deepEqual([state.active,state.position,state.preview],[0,143,0]);
  await show(resolve(dir,'skipped.html'));
  await frame(30);
  assert.match(await text('current'),/跨过/);
  await shot('skipped');
  await click('crossed');
  await frame(29);
  await find('scrubber').press('ArrowRight');
  await frame(31);
  await click('before');
  await frame(29);
  await click('after');
  await frame(31);
  await click('cue');
  await frame(29);
  await click('last');
  await frame(30);
  assert.match(await text('heading'),/^1 次/);
  assert.equal(await text('count'),'46 / 46');
  assert.ok(await find('crossed').isHidden());
  assert.match(await text('time'),/1924 ms/);
  const b=verify(await download('csv','second.csv'),stamps[1]);
  assert.equal(b.hits,1);
  await shot('second');
  // Independent Node decoder reconstructs the entire visible range.
  const present=new Set();
  for(const [i,frameNo] of b.images.entries()) {
    if(present.has(frameNo))continue;
    await seek(i);
    await frame(frameNo);
    present.add(frameNo);
  }
  assert.equal(present.size,46);
  await click('gap');
  assert.match(await text('interval'),/18 ms/);
  await click('cue');
  await frame(30);
  const rect=await find('chart').boundingBox();
  await page.mouse.click(rect.x+rect.width*.2,rect.y+42);
  assert.notEqual(await find('scrubber').inputValue(),'148');
  await click('cue');
  for(const [w,h] of [[1366,900],[900,680],[820,1020],[620,570],[390,844],[320,700]]){
    await layout(w,h);
    if(w===390){await q('playback').evaluate(d=>d.scrollTop=0);await shot('phone');}
    await click('first');
    await click('crossed');
    await layout(w,h);
    await click('last');
  }
  await layout(1380,894);
  await click('run');
  await click('run');
  await frame(30);
  assert.deepEqual(archive(await download('save','stopped.html')).runs,stamps);
  await click('run');
  await find('csv').waitFor();
  assert.equal(await text('name'),'本机试播');
  const live=verify(await download('csv','live.csv'));
  const packed=archive(await download('save','live.html'));
  assert.deepEqual(packed.runs,[stamps[1],live.times]);
  assert.equal(packed.example,1);
  await show(resolve(dir,'live.html'));
  assert.equal(await text('name'),'试播回放');
  await click('first');
  await frame(30);
  assert.match(await text('name'),/WebKit/);
  await click('last');
  verify(await download('csv','copy.csv'),live.times);
  await page.keyboard.press('Escape');
  await q('playback').waitFor({state:'hidden'});
  assert(await q('refresh').isVisible());
  assert.deepEqual(await find('image').evaluate(el=>[el.width,el.height]),[0,0]);
  const cleared=await page.evaluate(()=>{
    const open=document.getElementById('refresh-run');
    const dialog=document.getElementById('playback');
    const image=document.getElementById('pb-image');
    const cycles=[];
    for(let i=0;i<12;i++){
      open.click();
      dialog.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',repeat:true,cancelable:true}));
      const repeated=dialog.open;
      dialog.dispatchEvent(i%2?new KeyboardEvent('keydown',{key:'Escape',cancelable:true}):
        new Event('cancel',{cancelable:true}));
      cycles.push([repeated,dialog.open,image.width,image.height]);
    }
    open.click();
    return cycles;
  });
  assert.deepEqual(cleared,Array(12).fill([true,false,0,0]));
  await find('csv').waitFor();
  verify(await download('csv','repeat.csv'),live.times);
  await click('run');
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  assert.match(await text('error'),/后台/);
  verify(await download('csv','background.csv'),live.times);
  await click('close');
  await q('refresh-rate').selectOption('2');
  await q('refresh-run').click();
  await click('close');
  assert.equal(await find('image').evaluate(el=>el.width),0);
  await show('build/pixel-motion-playback.html');
  for(const id of ['playback','refresh','film']){
    assert(await q(id).isVisible());
    await page.keyboard.press('Escape');
    await q(id).waitFor({state:'hidden'});
  }
  assert.deepEqual(errors,[]);
  console.log(engine,'458 recorded callbacks,',live.times.length-1,'live callbacks, 46 RGBA images, two playback histories, cancellation and six widths passed');
}finally{await browser.close()}
