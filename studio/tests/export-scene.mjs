import {launch,engine} from './support.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const output=resolve('reports',engine);
await mkdir(output,{recursive:true});
const browser=await launch();
try {
  const page=await browser.newPage({offline:engine==='chromium',reducedMotion:'reduce',locale:'zh-CN'});
  const failures=[];
  page.on('pageerror',error=>failures.push(error.message));
  await page.route(/^https?:/,request=>request.abort());
  await page.goto(pathToFileURL(resolve('build/pixel-motion.html')).href);
  await page.waitForSelector('html[data-ready=true]');
  // Drive the normal record buttons with deterministic elapsed times.
  await page.clock.install({time:new Date('2026-01-01T08:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T08:00:03Z'));
  await page.locator('#custom').dispatchEvent('click');
  for(const [event,delta] of [['failure',1150],['retry',770],['success',800]]) {
    await page.clock.fastForward(delta);
    const button=page.locator('[data-send='+event+']');
    assert.ok(await button.isVisible() && await button.isEnabled(),event);
    await button.dispatchEvent('click');
  }
  await page.locator('#play').dispatchEvent('click');
  assert.equal(await page.locator('#counter output').textContent(),'4.500 s');
  await page.clock.resume();
  const cue=page.getByRole('slider',{name:'成功时刻'});
  for(let i=0;i<4;i++) await cue.press('Shift+ArrowRight');
  for(let i=0;i<2;i++) await cue.press('ArrowLeft');
  assert.equal(await cue.getAttribute('aria-valuenow'),'3100');
  assert.equal(await page.locator('#counter output').textContent(),'4.880 s');
  await page.getByRole('button',{name:'放大聚焦'}).click();
  await page.locator('#device').click();
  assert.equal(await page.locator('#send-style').inputValue(),'2');
  assert.equal(await page.locator('#send-duration').textContent(),'4.880 s');
  const incoming=page.waitForEvent('download');
  await page.locator('#send-scene').click();
  const transfer=await incoming;
  const path=resolve(output,'scene.json');
  await transfer.saveAs(path);
  assert.equal(await transfer.failure(),null);
  assert.equal(await readFile(path,'utf8'),await readFile('tests/short-retry.json','utf8'));
  assert.deepEqual(failures,[]);
  console.log('Recorded, edited and downloaded',path);
} finally { await browser.close(); }
