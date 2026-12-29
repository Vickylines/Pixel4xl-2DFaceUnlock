import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {launch,engine} from './support.mjs';

const pulse=process.argv.includes('--pulse'),fixed=process.argv.includes('--uniform');
const custom=pulse || process.argv.includes('--scene');
const dir=resolve('reports',engine,pulse?'pulse':custom?'custom':'.',fixed?'uniform':'.');
await mkdir(dir,{recursive:true});
const browser=await launch();
const page=await browser.newPage({viewport:pulse?{width:390,height:844}:{width:1440,height:900},reducedMotion:'reduce',
  acceptDownloads:true,offline:engine==='chromium',locale:'zh-CN'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,200));console.log(errors.at(-1));}});
await page.route(/^https?:/,r=>r.abort());
try {
  const app=pulse?'pixel-motion-sampling.html':'pixel-motion.html';
  await page.goto(new URL('../build/'+app,import.meta.url).href);
  await page.waitForSelector('html[data-ready]');
  let expected={aligned:!fixed};
  if(custom) {
    const document=JSON.parse(await readFile('tests/short-retry.json','utf8'));
    if(pulse) {document.successMs=1928;document.horizonMs=4880;}
    const scene={failure:document.failureMs,retry:document.retryMs,success:document.successMs,
      horizon:document.horizonMs,end:document.durationMs};
    expected={...expected,scene,at:scene.success,fps:15,columns:1,rate:.5};
    if(!pulse) {
      await page.locator('#rate select').selectOption('0.5');
      await page.locator('#device').click();
      await page.locator('#trace-files').setInputFiles('tests/short-retry.json');
      await page.waitForSelector('#previous-edit');
    }
    assert.equal(await page.locator('#rate select').inputValue(),'0.5');
    assert.equal(await page.locator('#seek').inputValue(),String(scene.success));
  }
  await page.locator('#media').click();
  if(custom && !pulse) await page.locator('#fps').selectOption('15');
  const retry=page.locator('[data-cue=retry]');
  if(fixed && !pulse) await page.locator('#uniform').click();
  if(pulse) {
    assert.equal(await page.locator('#uniform').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#fps').inputValue(),'15');
    assert.ok(await retry.isDisabled());
    assert.match(await page.locator('#cue-hint').innerText(),/重试已跳过/);
    if(!fixed) {
      await page.locator('#aligned').click();
      assert.ok(await retry.isEnabled());
      await retry.click();
      assert.match(await page.locator('#print-info').innerText(),/1\.920/);
      expected.at=1920;
    }
  }
  // Keep the cancel click on the same event loop as the counter. A short
  // clip can finish between Playwright's progress read and its pointer click.
  const cancelled=await page.evaluate(()=>new Promise(resolve=>{
    const counter=document.querySelector('#output progress');
    const observer=new MutationObserver(()=>{
      if(counter.value<3) return;
      observer.disconnect();
      document.querySelector('#abort').click();
      resolve(counter.value);
    });
    observer.observe(counter,{attributes:true,attributeFilter:['value']});
    document.querySelector('#encode').click();
  }));
  assert.equal(cancelled,3);
  assert.ok(await page.locator('#encode').isVisible());
  await page.locator('#output').screenshot({path:resolve(dir,'export.png')});
  const start=Date.now();
  await page.locator('#encode').click();
  await page.waitForFunction(()=>!document.querySelector('#rendered').hidden || !document.querySelector('#prepare').hidden,
    null,{timeout:150000});
  assert.deepEqual(errors,[]);
  assert.ok(await page.locator('#apng').isVisible());
  console.log('encoded',Date.now()-start,'ms');
  const done=page.waitForEvent('download');
  await page.locator('#apng').click();
  const path=resolve(dir,'animation.png');
  await (await done).saveAs(path);
  const file=await readFile(path);
  console.log('APNG',file.length,'bytes');
  await page.locator('#output').screenshot({path:resolve(dir,'loop.png')});
  const {verify}=await import('./verify-png.mjs');
  const starts=await verify(page,file,expected);
  if(pulse) {
    if(fixed) assert.deepEqual(starts.filter(t=>t>=1920 && t<1928),[]);
    else assert.deepEqual(starts.slice(29,31),[1920,1928]);
  }
  await page.locator('#change').click();
  if(pulse && !fixed) {
    assert.equal(await retry.getAttribute('aria-pressed'),'true');
    await page.locator('#poster-reset').click();
    assert.match(await page.locator('#print-info').innerText(),/1\.928/);
  }
  await page.locator('#dismiss').click();
  if(pulse) assert.equal(await page.locator('#seek').inputValue(),'1928');
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
