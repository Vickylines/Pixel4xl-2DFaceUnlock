import {launch,engine} from './support.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const file=resolve(process.argv[2]||'build/pixel-motion.html');
const output=resolve('reports',engine);
await mkdir(output,{recursive:true});
const browser=await launch();
const errors=[],network=[];
let completed=0;
function checked(message) {console.log(++completed,message);}
async function open(width,height,reducedMotion='reduce',path=file) {
  // Playwright's Windows WebKit blocks file: as well as network URLs when
  // offline. Allow only local files and intercept every attempt to go online.
  const p=await browser.newPage({locale:'zh-CN',reducedMotion,offline:engine==='chromium',
    viewport:{width,height},acceptDownloads:true});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>{ errors.push(e.message);console.error(e.message); });
  p.on('request',req=>{if(/^https?:/.test(req.url())) network.push(req.url());});
  await p.route(/^https?:/,route=>route.abort());
  await p.goto(pathToFileURL(path).href);
  await p.waitForSelector('html[data-ready=true]');
  return p;
}
async function tick(p) {
  await p.evaluate(()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res))));
}
async function download(p,selector,filename) {
  const promise=p.waitForEvent('download');
  await p.locator(selector).click();
  const transfer=await promise,path=resolve(output,filename);
  await transfer.saveAs(path);
  assert.equal(await transfer.failure(),null);
  return path;
}
async function layout(p) {
  await tick(p);
  const result=await p.evaluate(()=>{
    const boxes=[...document.querySelectorAll('#cues button')].map(b=>b.getBoundingClientRect()).filter(r=>r.width);
    return {
      clipped:document.documentElement.scrollWidth>innerWidth,
      overlap:boxes.some((r,i)=>r.x<0 || r.right>innerWidth || (i>0 && boxes[i-1].right>r.x)),
      canvases:[...document.querySelectorAll('#artworks button:not([hidden]) canvas')].length
    };
  });
  const names=await p.locator('#artworks button:not([hidden])').evaluateAll(buttons=>
    buttons.every(button=>button.getAttribute('aria-label').includes(
      button.querySelector('strong').textContent+' '+button.querySelector('small').textContent)));
  assert.ok(names,'Style names include the visible timing in every layout');
  assert.equal(result.clipped,false);
  assert.equal(result.overlap,false);
  return result.canvases;
}

try {
  const p=await open(1440,900);
  const at=async key=>Number(await p.getByRole('slider',{name:key+'时刻'}).getAttribute('aria-valuenow'));
  const position=()=>p.locator('#seek').evaluate(el=>Number(el.value));
  assert.equal(await position(),1100);
  assert.equal(await layout(p),4);
  assert.equal(await p.locator('#play').getAttribute('aria-label'),'播放');
  await p.screenshot({path:resolve(output,'workbench.png'),fullPage:true});
  assert.equal(await p.locator('#status').textContent(),'扫描中');
  await p.locator('#prevFrame').click();
  assert.equal(await position(),1067);
  await p.locator('#nextFrame').click();
  assert.equal(await position(),1100);
  checked('reduced motion, four views and frame stepping');

  await p.evaluate(()=>{
    const button=document.querySelector('#play');
    const schedule=window.requestAnimationFrame,prior=performance.now()-16;
    let tick;
    window.requestAnimationFrame=callback=>{tick=callback;return 0;};
    try {
      button.click();
      tick(prior);
      button.click();
    } finally { window.requestAnimationFrame=schedule; }
  });
  assert.equal(await position(),1100);
  checked('resume after a refresh timestamp that predates the click');

  const success=p.getByRole('slider',{name:'成功时刻'});
  const box=await success.boundingBox(),center=box.x+box.width/2;
  await p.mouse.move(center,box.y+10);
  await p.mouse.down();
  await p.mouse.move(center+35,box.y+10,{steps:5});
  await p.mouse.up();
  const late=await at('成功');
  assert.ok(late>5320);
  assert.equal(await p.locator('#seek').evaluate(el=>+el.max),late+1780);
  assert.equal(await position(),late);
  assert.equal(await p.locator('#status').textContent(),'识别成功');
  await success.press('Shift+ArrowLeft');
  assert.equal(await at('成功'),late-100);
  await success.press('Home');
  assert.equal(await at('成功'),3520);
  assert.equal(await layout(p),4);
  await p.getByRole('slider',{name:'失败时刻'}).press('End');
  assert.equal(await at('失败'),3520-650);
  assert.equal(await p.locator('#status').textContent(),'识别失败');
  checked('dragging, extension, clamping and simultaneous events');

  await p.locator('#analysis summary').click();
  await p.waitForFunction(()=>document.querySelector('#legend b').textContent.length>0);
  assert.equal(await p.locator('#legend b').nth(1).textContent(),'1660 ms');
  assert.equal(await p.locator('#legend b').nth(2).textContent(),'1351 ms');
  const chart=p.getByRole('slider',{name:'扫描至成功的间隔'});
  await chart.press('End');
  assert.equal(await at('成功'),7100);
  assert.equal(await p.locator('#legend b').nth(1).textContent(),'1080 ms');
  await p.getByRole('slider',{name:'重试时刻'}).press('End');
  assert.equal(await chart.isVisible(),false);
  await p.getByRole('slider',{name:'重试时刻'}).press('Home');
  assert.equal(await chart.isVisible(),true);
  await p.locator('#analysis summary').click();
  await p.locator('#reset').click();
  assert.equal(await at('成功'),5320);
  checked('interactive timing chart, zero span and reset');

  await p.locator('#direct').click();
  assert.equal(await p.locator('#cues button:visible').count(),1);
  assert.equal(await at('成功'),320);
  await p.locator('#again').click();
  await p.locator('#custom').click();
  await p.locator('#cancel').click();
  assert.equal(await position(),0);
  assert.equal(await at('重试'),3520);
  checked('preset switch and cancellation');

  await p.locator('#custom').click();
  assert.equal(await p.locator('#save').isDisabled(),true);
  await p.locator('[data-send=failure]').click();
  await p.waitForSelector('#artworks.swipe');
  const area=await p.locator('#artworks').boundingBox();
  const x=area.x+area.width/3,y=area.y+area.height*.67;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x,y-14,{steps:2});
  await p.mouse.up();
  assert.equal(await p.locator('#status').textContent(),'上滑重试');
  await p.mouse.down();
  await p.mouse.move(x,y-105,{steps:5});
  await p.mouse.up();
  assert.equal(await p.locator('#status').textContent(),'重新扫描');
  await p.locator('[data-send=success]').click();
  await p.locator('#play').click();
  assert.ok(await at('重试')>=await at('失败')+650);
  assert.ok(await at('成功')>=await at('重试'));
  assert.equal(await p.locator('#save').isEnabled(),true);
  checked('recording, short swipe, retry and success');

  await p.locator('#rate select').selectOption('0.5');
  await p.locator('#repeat').click();
  await p.getByRole('button',{name:'放大聚焦'}).click();
  assert.equal(await layout(p),1);
  const expected=await position(),result=await at('成功');
  const html=await download(p,'#save','edited.html');
  const q=await open(1280,720,'no-preference',html);
  assert.equal(await q.locator('#seek').inputValue(),String(expected));
  assert.equal(await q.getByRole('slider',{name:'成功时刻'}).getAttribute('aria-valuenow'),String(result));
  assert.equal(await q.locator('#repeat').getAttribute('aria-pressed'),'false');
  assert.equal(await q.locator('#rate select').inputValue(),'0.5');
  assert.equal(await q.locator('#artworks button:visible strong').textContent(),'聚焦');
  await q.locator('#media').click();
  const png=await readFile(await download(q,'#png','still.png'));
  await q.locator('#dismiss').click();
  assert.equal(png.readUInt32BE(0),0x89504e47);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,902]);
  await q.locator('#all').click();
  assert.equal(await layout(q),4);
  await q.close();
  await p.bringToFront();
  checked('standalone HTML round trip and PNG download');

  await p.locator('#all').click();
  await p.locator('#again').click();
  await p.keyboard.press('2');
  assert.equal(await layout(p),1);
  await p.keyboard.press('Escape');
  assert.equal(await layout(p),4);
  await p.locator('#guide').click();
  assert.equal(await p.locator('#instructions').isVisible(),true);
  await p.keyboard.press('Escape');
  await p.locator('#about').click();
  assert.equal(await p.locator('#license details').count(),3);
  await p.keyboard.press('Escape');
  checked('keyboard, help and license');

  for (const [width,height] of [[1280,720],[760,880],[390,844],[320,668]]) {
    await p.setViewportSize({width,height});
    await p.locator('#again').click();
    assert.equal(await layout(p),4);
    await success.press('Home');
    await p.getByRole('slider',{name:'失败时刻'}).press('End');
    assert.equal(await layout(p),4);
    await p.locator('#analysis summary').click();
    assert.equal(await layout(p),4);
    await p.locator('#analysis summary').click();
    if(width===390) {
      await p.locator('#again').click();
      await p.locator('#seek').evaluate(el=>{el.value=1100;el.dispatchEvent(new Event('input'));el.blur();});
      await p.evaluate(()=>scrollTo(0,0));
      await p.screenshot({path:resolve(output,'phone.png'),fullPage:true});
    }
  }
  await p.close();
  checked('five screen widths, both regular and overlapping cues');

  const live=await open(1024,768,'no-preference');
  await live.waitForFunction(()=>Number(document.querySelector('#seek').value)>60);
  await live.locator('#play').click();
  await live.locator('#repeat').click();
  await live.locator('#seek').evaluate(el=>{el.value=+el.max-80;el.dispatchEvent(new Event('input'));});
  await live.locator('#play').click();
  await live.waitForSelector('#play[aria-label="播放"]');
  assert.equal(await live.locator('#seek').inputValue(),'7100');
  await live.locator('#play').click();
  await live.waitForFunction(()=>Number(document.querySelector('#seek').value)<7100);
  checked('autoplay, end stop and restart');
  await live.setContent('<iframe style="border:0;width:940px;height:710px"></iframe>');
  const frame=live.locator('iframe');
  await frame.evaluate((el,html)=>{el.srcdoc=html;},await readFile(file,'utf8'));
  const scene=frame.contentFrame();
  await scene.locator('html[data-ready=true]').waitFor();
  await scene.locator('#seek').evaluate(el=>{
    el.value=1960;
    el.dispatchEvent(new Event('input'));
  });
  await tick(live);
  const pixels=()=>scene.locator('#artworks canvas').evaluateAll(items=>items.map(c=>c.toDataURL()));
  const frozen=await pixels();
  await frame.evaluate(el=>{el.style.width='0px';});
  await tick(live);
  assert.ok(await scene.locator('#artworks canvas').evaluateAll(items=>items.every(c=>c.width>0)));
  await frame.evaluate(el=>{el.style.width='940px';});
  await tick(live);
  assert.equal(await scene.locator('#seek').inputValue(),'1960');
  const restored=await pixels();
  assert.ok(restored.every((image,i)=>image===frozen[i]));
  await scene.locator('#play').click();
  await frame.evaluate(el=>{el.style.width='0px';});
  await tick(live);
  await frame.evaluate(el=>{el.style.width='940px';});
  await tick(live);
  assert.equal(await scene.locator('#play').getAttribute('aria-label'),'播放');
  await live.close();
  checked('embedded preview keeps the frame and pauses across zero-width resizes');
  assert.deepEqual(errors,[]);
  assert.deepEqual(network,[]);
  checked('no network requests or runtime errors');
} finally {
  await browser.close();
}
