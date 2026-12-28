import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,launch} from './support.mjs';
import {filmEvidence} from './verify-png.mjs';

const folder=resolve('reports',engine,'film');
await mkdir(folder,{recursive:true});
const browser=await launch(),errors=[];
const page=await browser.newPage({viewport:{width:1380,height:920},offline:engine==='chromium',
  reducedMotion:'reduce',locale:'zh-CN',acceptDownloads:true});
const q=selector=>page.locator(selector);
page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:/,route=>{errors.push(route.request().url().slice(0,80));route.abort();});

async function take(id,name) {
  const pending=page.waitForEvent('download');
  await q(id).click();
  const path=resolve(folder,name);
  await (await pending).saveAs(path);
  return readFile(path);
}
async function digest(canvas) {
  const bytes=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function visible(n) {
  const locator=q('#film-screen[data-frame="'+n+'"][aria-busy=false]');
  await locator.waitFor();
  return locator.evaluate(digest);
}
async function generate(name) {
  await q('#encode').click();
  await q('#apng').waitFor({timeout:150000});
  const bytes=await take('#apng',name+'.png');
  const expected=filmEvidence(bytes);
  await q('#film-check').click();
  await q('#film-bench').waitFor();
  const rows=(await take('#film-csv',name+'.csv')).toString().trim().split('\r\n').slice(1);
  assert.deepEqual(rows.map(row=>row.split(',').map(Number)),expected.csv);
  return {bytes,...expected};
}
async function pick(buffer) {
  const chooser=page.waitForEvent('filechooser');
  await q('#open-files').click();
  await (await chooser).setFiles({name:'example.png',mimeType:'image/png',buffer});
  await q('#film-original').click();
}
async function capture(w,h,name) {
  await page.setViewportSize({width:w,height:h});
  await q('#film').evaluate(el=>{el.scrollTop=0;});
  const clip=await page.evaluate(()=>[...document.querySelectorAll('#film,#film-bench,.film-step,.film-data,.film-modes,#film-events,#film-facts dd')]
    .filter(el=>el.scrollWidth>el.clientWidth+1)
    .map(el=>[el.id||el.className,el.scrollWidth,el.clientWidth]));
  assert.deepEqual(clip,[],w+' × '+h);
  await page.screenshot({path:resolve(folder,name+'-'+w+'.png')});
}

try {
  await page.goto(pathToFileURL(resolve('build/pixel-motion-sampling.html')).href);
  await q('html[data-ready=true]').waitFor();
  await q('#media').click();
  const skipped=await generate('uniform');
  assert.equal(await visible(29),skipped.full[29]);
  assert.match(await q('#film-event').innerText(),/跨过.*1867 ms.*1933 ms/);
  await q('#film-later').click();
  assert.equal(await visible(30),skipped.full[30]);
  await q('#film-exit').click();
  await q('#change').click();
  await q('#aligned').click();
  await q('[data-cue=retry]').click();
  const film=await generate('aligned');
  assert.equal(await visible(30),film.full[30]);
  assert.match(await q('#film-event').innerText(),/起点命中/);
  assert.match(await q('#film-hold').innerText(),/1920 至 1928 ms，共 8 ms/);
  assert.match(await q('#film-duration').innerText(),/0.5 倍速，16 ms/);
  assert.equal(film.full[0],film.full[30]);
  for(const [w,h] of [[320,620],[375,667],[390,844],[480,840],[600,740],[768,1024],
    [781,640],[844,390],[1024,768],[1366,768],[1440,960]]) await capture(w,h,'composite');
  await q('#film-patch').click();
  assert.equal(await visible(30),film.tiles[29]);
  assert.ok(await q('#film-area').isVisible());
  await capture(1440,960,'delta');
  const saved=await take('#film-save','delta.png');
  const png=await page.evaluateHandle(async b=>{
    const img=new Image();
    img.src='data:image/png;base64,'+b;
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=img.width;
    canvas.height=img.height;
    canvas.getContext('2d').drawImage(img,0,0);
    return canvas;
  },saved.toString('base64'));
  assert.equal(await png.evaluate(digest),film.tiles[29]);
  await png.dispose();
  await q('#film-cover').click();
  assert.equal(await visible(0),film.full[0]);
  assert.ok(await q('#film-patch').isDisabled());
  await q('#film-later').click();
  assert.equal(await visible(1),film.full[1]);
  await q('#film-peak').click();
  const peak=film.csv.slice(1).reduce((a,b)=>a[11]>=b[11]?a:b)[0];
  assert.equal(await visible(peak),film.full[peak]);
  await q('#film-seek').focus();
  await page.keyboard.press('End');
  assert.equal(await visible(73),film.full[73]);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await visible(72),film.full[72]);
  await page.keyboard.press('Home');
  assert.equal(await visible(1),film.full[1]);
  await q('#film-seek').evaluate(el=>{
    for(const n of [2,10,27,49,2,67,73,1,44]) {
      el.value=n;
      el.dispatchEvent(new Event('input'));
    }
  });
  assert.equal(await visible(44),film.full[44]);
  await page.keyboard.press('Escape');
  await q('#film').waitFor({state:'hidden'});
  assert.ok(await q('#output').isVisible());
  await q('#dismiss').click();

  await pick(film.bytes);
  assert.equal(await visible(30),film.full[30]);
  for(const [control,hashes] of [['full',film.full.slice(1)],['patch',film.tiles]]) {
    await q('#film-'+control).click();
    for(let i=0;i<73;i++) {
      const frame=(i*31)%73+1; // cross checkpoints in both directions
      await q('#film-seek').evaluate((el,n)=>{
        el.value=n;
        el.dispatchEvent(new Event('input'));
      },frame);
      assert.equal(await visible(frame),hashes[frame-1],control+' frame '+frame);
    }
  }
  await q('#film-exit').click();
  await q('#recover-edit').click();
  assert.ok(await q('#film-original').isHidden());
  const broken=Buffer.from(film.bytes);
  broken[broken.indexOf('fdAT')+9]^=1;
  await pick(broken);
  await q('#film-state').filter({hasText:/第 1 帧.*校验失败/}).waitFor();
  assert.ok(await q('#film-bench').isHidden());
  await q('#film-exit').click();
  await q('#recover-edit').click();
  await pick(skipped.bytes);
  await q('#film-exit').click();
  await q('#film-original').click();
  assert.equal(await visible(29),skipped.full[29]);
  assert.deepEqual(errors,[]);
  console.log(engine,'film matched all 73 composites and deltas, poster, PNG, two CSVs, interrupted seek, damaged frame and 11 layouts');
} finally { await browser.close(); }
