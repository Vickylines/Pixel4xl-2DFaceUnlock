import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,launch} from './support.mjs';
import {filmEvidence} from './verify-png.mjs';

const original=await readFile('samples/film/aligned.png');
const evidence=filmEvidence(original);

const dir=resolve('reports',engine,'film','refresh');
await mkdir(dir,{recursive:true});
const browser=await launch();
const page=await browser.newPage({acceptDownloads:true,locale:'zh-CN',reducedMotion:'reduce',
  offline:engine==='chromium',viewport:{width:1380,height:894}});
page.setDefaultTimeout(60000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:/,r=>{errors.push(r.request().url().slice(0,100));return r.abort();});
const q=id=>page.locator('#'+id),find=id=>q('refresh-'+id);
const text=id=>find(id).innerText();
const click=id=>find(id).click();
const target=path=>pathToFileURL(resolve(path)).href;
async function frame(i) {
  const canvas=page.locator('#refresh-frame[aria-busy=false][data-frame="'+i+'"]');
  await canvas.waitFor();
  const hash=await canvas.evaluate(async el=>{
    const raw=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
    const result=await crypto.subtle.digest('SHA-256',raw);
    return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
  });
  assert.equal(hash,evidence.full[i]);
}
const label=async()=>page.locator('#refresh-chart strong').allTextContents();
const screenshot=name=>page.screenshot({path:resolve(dir,name+'.png')});
async function download(id,filename) {
  const ready=page.waitForEvent('download');
  await click(id);
  const file=await ready,dest=resolve(dir,filename);
  assert.match(file.suggestedFilename(),/^屏幕取帧-(?:\d+Hz\.(?:csv|html)|[\d.]+x\.png)$/);
  await file.saveAs(dest);
  return readFile(dest);
}
function checkSource(html,source) {
  const parts=[...html.matchAll(/<script type="application\/octet-stream" data-motion-png="(\d+)">([^<]+)<\/script>/g)];
  const bytes=Buffer.concat(parts.map(([,id,s])=>{
    assert.equal(id,'0');
    return Buffer.from(s,'base64');
  }));
  assert.ok(bytes.equals(source));
  assert.ok(!html.includes('local-file-name'));
}
async function layout(w,h) {
  await page.setViewportSize({width:w,height:h});
  const clipped=await q('refresh').evaluate(d=>[d,...d.querySelectorAll('button,strong,p,select,.rf-choice,.rf-layout')]
    .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>[el.id,el.className,el.scrollWidth,el.clientWidth]));
  assert.deepEqual(clipped,[],'at '+w+'px '+JSON.stringify(clipped));
}
try {
  await page.goto(target('build/pixel-motion-refresh.html'));
  await frame(31);
  assert.deepEqual(await label(),['96%','100%','100%','100%']);
  assert.equal(await text('shift'),'6 ms');
  assert.match(await text('cycle'),/5 轮里有 4 轮/);
  assert.match(await text('status'),/错过/);
  assert.match(await text('time'),/232 次刷新，3856 ms/);
  assert.match(await find('strip').locator('button[aria-pressed=true]').getAttribute('aria-label'),/^#232 第 31 帧，成功/);
  assert.equal(await page.locator('script[data-motion-png]').count(),0);
  await screenshot('miss');
  const liveChanges=await page.evaluate(()=>{
    const slider=document.getElementById('refresh-phase');
    const observer=new MutationObserver(()=>{});
    observer.observe(document.querySelector('.rf-result'),{childList:true,subtree:true});
    for(let pos=799;pos>=720;pos--) {
      slider.value=pos;
      slider.dispatchEvent(new Event('input'));
    }
    const changes=observer.takeRecords().length;
    observer.disconnect();
    return changes;
  });
  assert.equal(liveChanges,0);
  await find('phase').press('ArrowLeft');
  await frame(30);
  assert.match(await text('status'),/1 次/);
  await click('jump');
  await frame(31);
  assert.equal(await find('phase').inputValue(),'720');
  assert.match(await text('tip'),/最快档为 0\.25×/);
  await click('adjust');
  assert.equal(await find('rate').inputValue(),'0.25');
  assert.ok(await find('adjust').isHidden());
  assert.deepEqual(await label(),['100%','100%','100%','100%']);
  const quarter=await download('export','quarter.png');
  const slower=filmEvidence(quarter);
  assert.deepEqual(slower.full,evidence.full);
  assert.deepEqual(slower.tiles,evidence.tiles);
  for(const [i,line] of slower.csv.entries()) {
    const record=[...evidence.csv[i]];
    record[3]*=2;
    record[4]*=2;
    assert.deepEqual(line,record);
  }
  await find('rate').selectOption('0.5');
  await click('after');
  await frame(30);
  assert.equal(await text('loop'),'第 2 / 5 轮');
  const csv=(await download('csv','second.csv')).toString('utf8').trim().split('\r\n');
  assert.equal(csv.length,74);
  assert.deepEqual(csv[30].split(',').map(Number),[30,1920,8,60,.5,720,2,1520,1,0,1,1920,4,5]);
  await find('strip').locator('button').first().click();
  await frame(29);
  const rate=120,loop=9760*rate,period=2000;
  // Replay the display clock continuously over five actual APNG loops.
  // Use Node's independent reader to reconstruct the 73 frame intervals.
  for(const [i,start,ms,time,duration] of evidence.csv) {
    const from=time*rate,until=(time+duration)*rate;
    let min=Infinity,max=0,covered=0,loops=0,second=0;
    for(let phase=0;phase<period;phase++) {
      let samples=0;
      for(let tick=from-from%period+phase;tick<until;tick+=period)
        if(tick>=from)samples++;
      min=Math.min(min,samples);
      max=Math.max(max,samples);
      if(samples)covered++;
    }
    for(let n=0;n<5;n++) {
      let hits=0;
      for(let t=720;t<(n+1)*loop;t+=period) {
        if(t>=n*loop+from&&t<n*loop+until) hits++;
      }
      if(hits)loops++;
      if(n===1)second=hits;
    }
    assert.deepEqual(csv[i].split(',').map(Number),
      [i,start,ms,60,.5,720,2,1520,second,min,max,covered,loops,5]);
  }
  const shared=(await download('share','second.html')).toString('utf8');
  checkSource(shared,original);
  const selected=await text('time');
  await page.goto(target(resolve(dir,'second.html')));
  await frame(29);
  assert.equal(await text('time'),selected);
  assert.equal(await text('loop'),'第 2 / 5 轮');
  assert.equal(await find('phase').inputValue(),'720');
  assert.equal(await find('rate').inputValue(),'0.5');
  await find('rate').selectOption('1');
  assert.deepEqual(await label(),['48%','72%','96%','100%']);
  await find('chart').locator('button').last().click();
  assert.ok(await find('jump').isHidden());
  assert.match(await text('cycle'),/25 轮里有 25 轮/);
  await frame(30);
  await screenshot('visible');
  for(const [w,h] of [[1440,960],[880,540],[768,910],[390,844],[320,640],[660,340]]) {
    await layout(w,h);
    if(w===390) await screenshot('phone');
  }
  await layout(1280,850);
  const second=(await download('share','copy.html')).toString('utf8');
  checkSource(second,original);
  await click('back');
  await page.locator('#film-screen[data-frame="30"][aria-busy=false]').waitFor();
  await q('film-refresh').click();
  await page.evaluate(()=>{
    for(let i=0;i<5;i++){
      document.getElementById('refresh-exit').click();
      document.getElementById('film-refresh').click();
    }
  });
  await frame(30);
  await click('after');
  assert.equal(await text('loop'),'第 2 / 5 轮');
  assert.equal(await find('subject').inputValue(),'-1');
  await page.keyboard.press('Escape');
  await q('refresh').waitFor({state:'hidden'});
  assert.ok(await q('film').isVisible());
  await q('film-exit').click();
  const raw=await readFile('samples/film/uniform.png');
  const picker=page.waitForEvent('filechooser');
  await q('open-files').click();
  await (await picker).setFiles({name:'local-file-name.png',mimeType:'image/png',buffer:raw});
  await q('film-original').click();
  await q('film-refresh').click();
  await find('status').waitFor();
  assert.match(await text('status'),/缺帧/);
  assert.ok(await find('advice').isHidden());
  assert.ok(await find('jump').isHidden());
  assert.deepEqual(await label(),['0%','0%','0%','0%']);
  await find('subject').selectOption('3');
  await find('rate').selectOption('0.25');
  assert.match(await text('status'),/成功/);
  assert.deepEqual(await label(),['100%','100%','100%','100%']);
  await find('phase').press('End');
  assert.equal(await find('phase').inputValue(),'1999');
  checkSource((await download('share','uniform.html')).toString('utf8'),raw);
  await click('exit');
  await q('film-exit').click();
  assert.deepEqual(errors,[]);
  console.log(engine,'refresh boundaries, phase sweep, screen steps, 73 exported rows, 73 retimed frames, six widths and three standalone archives passed');
} finally {
  await browser.close();
}
