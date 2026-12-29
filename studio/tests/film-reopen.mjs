import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,launch} from './support.mjs';
import {reference,checkCSV} from './film-reference.mjs';

const base=resolve('reports',engine,'film');
const folder=resolve(base,'review');
const source=resolve('reports',process.env.SOURCE_ENGINE||engine,'film');
const browser=await launch();
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900},reducedMotion:'reduce',
  offline:engine==='chromium',acceptDownloads:true});
const q=id=>page.locator('#'+id);
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.route(/^https?:/,route=>{errors.push(route.request().url().slice(0,90));route.abort();});

async function ready() {
  await page.waitForFunction(()=>!document.getElementById('diff-error').hidden ||
    document.querySelector('#diff-report:not([hidden]) .diff-gallery[aria-busy=false][data-pair]'),
    null,{timeout:150000});
  assert.ok(await q('diff-error').isHidden(),await q('diff-error').textContent());
}
async function save(id,name) {
  const download=page.waitForEvent('download');
  await q(id).click();
  const dest=resolve(folder,name);
  await (await download).saveAs(dest);
  return readFile(dest);
}
async function load(path) {
  await page.goto(pathToFileURL(resolve(path)).href);
  await page.locator('html[data-ready=true]').waitFor();
}
async function check(tag,cell,at) {
  const data=resolve(source,'comparison');
  const a=await readFile(resolve(data,tag+'-a.png')),b=await readFile(resolve(data,tag+'-b.png'));
  const rows=reference(a,b).report(cell);
  const target=rows.find(row=>row.from<=at && at<row.until);
  const out=tag+'.html';
  if(!process.env.SOURCE_ENGINE) {
    await load('build/pixel-motion.html');
    await q('trace-files').setInputFiles([a,b].map((buffer,i)=>({name:'private-name-'+i+'.png',mimeType:'image/png',buffer})));
    await ready();
    if(tag!=='single') await q('diff-panel').selectOption(String(cell));
    await page.locator('#diff-events [data-cue=success]').click();
    await q('diff-zoom').click();
    await q('diff-seek').evaluate((input,t)=>{
      input.value=t;
      input.dispatchEvent(new Event('input'));
    },at);
    const html=(await save('diff-archive',out)).toString();
    assert.ok(!html.includes('private-name-'));
    assert.ok(html.includes('data-motion-png="0"'));
    assert.ok(html.includes('data-motion-png="1"'));
  }
  await load(resolve(source,'review',out));
  await ready();
  assert.equal(await q('diff-time').innerText(),at+' ms');
  assert.equal(await q('diff-seek').getAttribute('min'),'1808');
  assert.equal(await q('diff-seek').getAttribute('max'),'2047');
  assert.equal(await page.locator('.diff-gallery').getAttribute('data-pair'),target.pair);
  assert.ok(await q('diff-changed').innerText().then(t=>t.includes(target.changed.toLocaleString('en-US'))));
  assert.match(await q('diff-origin').innerText(),/报告/);
  assert.equal(await page.locator('script[data-motion-png]').count(),0);
  if(tag!=='single') assert.equal(await q('diff-panel').inputValue(),String(cell));
  for(const [button,png] of [['original',a],['download',b]]) {
    const bytes=await save('diff-'+button,tag+'-'+button+'.png');
    assert.ok(bytes.equals(png),button+' PNG bytes changed');
  }
  checkCSV(await save('diff-csv',tag+'.csv'),rows);
  await page.mouse.move(0,0);
  await page.screenshot({path:resolve(folder,tag+'-open.png')});
  await q('diff-seek').press('ArrowRight');
  const again=(await save('diff-archive',tag+'-again.html')).toString();
  const count=str=>str.match(/<script type="application\/octet-stream" data-motion-png="\d">/g)?.length;
  assert.equal(count(again),Math.ceil(a.length/393216)+Math.ceil(b.length/393216));
  await load(resolve(folder,tag+'-again.html'));
  await ready();
  assert.equal(await q('diff-time').innerText(),at+1+' ms');
  await q('diff-exit').click();
  await q('film-exit').click();
  const plain=await save('save',tag+'-plain.html');
  assert.equal(count(plain.toString()),undefined);
  assert.ok(plain.length<a.length,'plain clip should not include APNG data');
  await load(resolve(folder,tag+'-plain.html'));
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.deepEqual(errors,[]);
  console.log(engine,tag,'reopened',at+' ms and '+(at+1)+' ms, retained both original files and',rows.length,'rows');
}
async function checkPointer() {
  const range=q('diff-seek');
  for(const width of [320,390,768,1366]) {
    await page.setViewportSize({width,height:850});
    for(const local of [true,false]) {
      if((await q('diff-zoom').getAttribute('data-local')!==null)!==local) await q('diff-zoom').click();
      await range.scrollIntoViewIfNeeded();
      const box=await range.boundingBox();
      const [from,stop]=await range.evaluate(el=>[+el.min,+el.max+1]);
      for(const f of [.01,.05,.1,.22,.31,.4,.45,.48,.53,.68,.72,.87,.94,.97,.99]) {
        const x=Math.round(box.x+f*box.width);
        const want=from+Math.floor((x-box.x)*(stop-from)/box.width);
        await page.mouse.click(x,Math.round(box.y+box.height/2));
        assert.equal(Number(await range.inputValue()),want,width+' px at '+f+' of '+(stop-from)+' ms');
      }
    }
  }
}

async function checkBundledProof() {
  const a=await readFile('samples/film/uniform.png'),b=await readFile('samples/film/aligned.png');
  const rows=reference(a,b).report(0);
  assert.equal(rows.length,144);
  assert.equal(rows.reduce((sum,row)=>sum+(row.changed?row.until-row.from:0),0),3140);
  const peak=rows.reduce((x,y)=>x.changed>y.changed?x:y);
  assert.deepEqual([peak.from,peak.until,peak.changed,peak.strong],[1928,1933,34649,27171]);
  await load('build/pixel-motion-proof.html');
  await ready();
  assert.equal(await q('diff-time').innerText(),'1928 ms');
  assert.equal(await page.locator('.diff-gallery').getAttribute('data-pair'),'29/31/0');
  assert.ok(await q('diff-baseline').isHidden());
  checkCSV(await save('diff-csv','bundled.csv'),rows);
  for(const [button,png] of [['original',a],['download',b]]) {
    const bytes=await save('diff-'+button,'bundled-'+button+'.png');
    assert.ok(png.equals(bytes),'bundled '+button+' changed');
  }
  await page.mouse.move(0,0);
  await page.screenshot({path:resolve(folder,'bundled.png')});
  await checkPointer();
  console.log(engine,'bundled sample matched both original APNGs, 144 intervals and 120 pointer hits');
}

try {
  await mkdir(folder,{recursive:true});
  await checkBundledProof();
  await check('single',0,1928);
  await check('grid-4',2,1924);
} catch(error) {
  await page.screenshot({path:resolve(folder,'failure.png')});
  console.log(errors);
  throw error;
} finally {
  await browser.close();
}
