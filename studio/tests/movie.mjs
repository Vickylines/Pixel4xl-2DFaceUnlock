import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {launch,engine} from './support.mjs';

const custom=process.argv.includes('--scene');
const dir=resolve('reports',engine,custom?'custom':'.');
await mkdir(dir,{recursive:true});
const browser=await launch();
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',
  acceptDownloads:true,offline:engine==='chromium',locale:'zh-CN'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,200));console.log(errors.at(-1));}});
await page.route(/^https?:/,r=>r.abort());
try {
  await page.goto(new URL('../build/pixel-motion.html',import.meta.url).href);
  await page.waitForSelector('html[data-ready]');
  let expected;
  if(custom) {
    const document=JSON.parse(await readFile('tests/short-retry.json','utf8'));
    const scene={failure:document.failureMs,retry:document.retryMs,success:document.successMs,
      horizon:document.horizonMs,end:document.durationMs};
    expected={scene,at:scene.success,fps:15,columns:1,rate:.5};
    await page.locator('#rate select').selectOption('0.5');
    await page.locator('#device').click();
    await page.locator('#trace-files').setInputFiles('tests/short-retry.json');
    await page.waitForSelector('#previous-edit');
    assert.equal(await page.locator('#seek').inputValue(),String(scene.success));
  }
  await page.locator('#media').click();
  if(custom) await page.locator('#fps').selectOption('15');
  await page.locator('#encode').click();
  await page.waitForFunction(()=>document.querySelector('progress').value>1);
  console.log('cancelling at',await page.locator('progress').evaluate(el=>el.value));
  await page.locator('#abort').click({timeout:6000});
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
  await verify(page,file,expected);
  await page.locator('#change').click();
  await page.locator('#dismiss').click();
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
