import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {launch,engine} from './support.mjs';

const output=resolve('reports',engine,'comparison');
await mkdir(output,{recursive:true});
const browser=await launch();
const errors=[];
async function open(path) {
  const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true,
    reducedMotion:'reduce',offline:engine==='chromium',locale:'zh-CN'});
  if(process.argv.includes('--dom-only')) await p.addInitScript(()=>{
    Object.defineProperty(window,'OffscreenCanvas',{configurable:true,value:undefined});
  });
  p.on('pageerror',err=>errors.push(err.message));
  await p.route(/^https?:/,route=>route.abort());
  await p.goto(pathToFileURL(path).href);
  await p.waitForSelector('html[data-ready]');
  return p;
}
async function download(page,selector,name) {
  const item=page.waitForEvent('download');
  await page.locator(selector).click();
  const dest=resolve(output,name);
  await (await item).saveAs(dest);
  return dest;
}
async function compare(page) {
  const value=await page.evaluate(()=>{
    const style=Number(document.getElementById('pick-trace').value);
    const report=JSON.parse(document.getElementById('samples').textContent)[style];
    const current=Number(document.getElementById('frame-chart').getAttribute('aria-valuenow'))-1;
    const first=Math.max(0,current-1);
    const times=[report.frames[first][0],report.frames[first+1][0]];
    const read=surface=>surface.getContext('2d').getImageData(0,0,372,258).data;
    // Reconstruct each surface afresh, including backward jumps. Compare its
    // color in premultiplied space so transparent borders have no influence.
    const expected=times.map(ms=>{
      const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(372,258):
        Object.assign(document.createElement('canvas'),{width:372,height:258});
      canvas.getContext('2d',{willReadFrequently:true});
      const fresh=new StudioCanvas(canvas);
      fresh.clear();
      fresh.translate(186,129);
      const scale=Math.min(372/181,258/124);
      fresh.scale(scale,scale);
      art.sample(style,ms,report.failureMs,report.retryMs,report.successMs,true);
      art.draw(fresh,style,true,0);
      return read(canvas);
    });
    const actual=['pair-before','pair-after'].map(id=>read(document.getElementById(id)));
    const mask=read(document.getElementById('pair-change'));
    let mismatch=0,wrongPixel=0,count=0;
    for(let i=0;i<mask.length;i+=4) {
      let different=false;
      for(let channel=0;channel<4;channel++) {
        const value=buffer=>buffer[i+channel]*(channel===3?255:buffer[i+3]);
        const a=value(expected[0]),b=value(expected[1]);
        if(Math.abs(value(actual[0])-a)>255 || Math.abs(value(actual[1])-b)>255) wrongPixel++;
        if(Math.abs(a-b)>=12*255) different=true;
      }
      if(different) count++;
      if((mask[i+3]===245)!==different) mismatch++;
    }
    return {style,current,wrongPixel,mismatch,count,times,caption:document.getElementById('pair-readout').textContent};
  });
  assert.equal(value.wrongPixel,0,JSON.stringify(value));
  assert.equal(value.mismatch,0,JSON.stringify(value));
  assert.ok(value.caption.includes('变化 '+value.count+' 像素'));
  return value;
}

try {
  const p=await open(resolve('build/pixel-motion.html'));
  const $=selector=>p.locator(selector);
  await $('#device').click();
  await $('#read-examples').click();
  const views=$('#compare-modes button');
  await views.nth(1).click();
  const divider=$('#pair-split');
  await divider.press('Home');
  await divider.press('ArrowRight');
  assert.equal(await divider.inputValue(),'1');
  await divider.press('End');
  assert.equal(await divider.inputValue(),'100');
  const box=await divider.boundingBox();
  await p.mouse.click(box.x+box.width*.36,box.y+box.height*.5);
  const portion=Number(await divider.inputValue());
  assert.ok(portion>=35 && portion<=37);
  await views.nth(2).click();
  await compare(p);
  let checks=0;
  for(const i of [0,1,2,3]) {
    await $('#pick-trace').selectOption(String(i));
    for(const key of ['Home','ArrowRight','PageUp','End','ArrowLeft']) {
      await $('#frame-chart').press(key);
      const diff=await compare(p);
      if(key==='End') assert.equal(diff.count,0,'settled success');
      checks++;
    }
    for(const button of await $('#phases button:enabled').all()) {
      await button.click();
      await compare(p);
      checks++;
    }
  }
  console.log('Independent comparison of both images and each mask pixel for',checks,'pairs');

  await $('#pick-trace').selectOption('2');
  await $('#frame-chart').press('Home');
  for(let j=0;j<4;j++) await $('#frame-chart').press('PageUp');
  await $('#zoom-axis').click();
  await $('#frame-chart').press('ArrowRight');
  const at=await compare(p);
  assert.ok(at.count>0);
  const preview=await download(p,'#pair-png','comparison.png');
  const png=await readFile(preview);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1440,720]);
  const before=await $('#frame-chart i').evaluate(el=>el.style.transform);
  const saved=await download(p,'#save','report.html');
  const q=await open(saved);
  assert.deepEqual(await compare(q),at);
  assert.equal(await q.locator('#frame-chart i').evaluate(el=>el.style.transform),before);
  await q.locator('#compare-modes button').nth(1).click();
  assert.equal(await q.locator('#pair-split').inputValue(),String(portion));
  await q.locator('#compare-modes button').first().click();
  assert.ok(await q.locator('#artworks button:visible').isVisible());
  await q.close();
  assert.deepEqual(errors,[]);
  console.log('PNG and saved report retained timestamps, zoom window, mask and split',at);
} finally { await browser.close(); }
