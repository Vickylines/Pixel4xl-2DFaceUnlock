import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,launch} from './support.mjs';

const data=JSON.parse(await readFile('samples/film/callbacks.json','utf8'));
const folder=resolve('reports',engine,'film','hold');
await mkdir(folder,{recursive:true});
const browser=await launch(),issues=[];
const page=await browser.newPage({viewport:{width:1440,height:960},locale:'zh-CN',acceptDownloads:true,offline:engine==='chromium'});
page.on('pageerror',e=>issues.push(e.message));
await page.route(/^https?:/,r=>{issues.push(r.request().url().slice(0,110));return r.abort();});
const load=path=>page.goto(pathToFileURL(resolve(path)).href);
const q=id=>page.locator('#'+id);
const count=()=>q('number').innerText();
const click=id=>q(id).click();
async function save(key,file) {
  const done=page.waitForEvent('download');
  await click(key);
  const download=await done;
  const path=resolve(folder,file);
  await download.saveAs(path);
  return readFile(path,'utf8');
}
const truth=(start,duration)=>data.series.map(({browser,tab,pass,times})=>{
  const hits=times.filter(t=>t>=start*1000&&t<(start+duration)*1000).length;
  const first=times.find(t=>t>=start*1000);
  const wait=first-start*1000;
  const original=times.some(t=>t>=1920000&&t<1928000);
  return [...data.browsers[browser],tab,pass,start,duration,times.findLast(t=>t<start*1000),
    first,wait,Math.floor(wait/1000)+1,hits,+!!hits,+original,+!!hits-Number(original)];
});
async function verify(t,d,label) {
  const expected=truth(t,d);
  const report=await save('export',label+'.csv');
  assert.deepEqual(report.trim().split('\r\n').slice(1),expected.map(row=>row.join(',')));
  const total=expected.filter(r=>r[11]).length;
  assert.equal(await count(),String(total));
  const cells=await page.locator('[data-run]').evaluateAll(all=>all.map(b=>[b.textContent,b.dataset.outcome]));
  assert.deepEqual(cells,expected.map(r=>[String(r[8]/1000),r[13]>0?'gain':r[13]<0?'loss':r[11]?'hit':'miss']));
  assert.equal(await q('grid').locator('[aria-pressed=true]').count(),1);
  if(engine==='chromium'){
    const base=resolve(folder,label);
    await page.pdf({path:base+'.pdf',printBackground:true,preferCSSPageSize:true});
    const report=await page.evaluate(()=>({
      values:Array.from(document.querySelectorAll('.group button'),b=>b.textContent),
      ticks:Array.from(document.querySelectorAll('#print-plot text'),t=>t.textContent),
      selected:document.querySelector('#run').textContent,
      finding:document.querySelector('#finding').textContent,
      details:Array.from(document.querySelectorAll('#pair strong'),b=>b.textContent),
    }));
    assert.equal(report.ticks.at(-1),d+' ms / '+total+' 轮');
    assert.deepEqual(report.ticks.slice(0,5),['0','9','18','27','36']);
    assert.equal(report.values.length,36);
    await writeFile(base+'.json',JSON.stringify(report,null,2));
  }
}
async function set(key,n) {
  await q(key).evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},n);
}
try {
  await load('build/pixel-motion-hold.html');
  await page.locator('#grid button').first().waitFor();
  await verify(1920,8,'original');
  assert.match(await q('explain').innerText(),/成功的起点/);
  await page.screenshot({path:resolve(folder,'original.png'),fullPage:true});
  await click('near');
  await click('change');
  await verify(1920,9,'ninth');
  await page.screenshot({path:resolve(folder,'ninth.png'),fullPage:true});
  assert.match(await q('explain').innerText(),/1 次回调选中/);
  await page.locator('[data-run="0"]').press('ArrowDown');
  assert.match(await q('run').innerText(),/Firefox/);
  await page.keyboard.press('End');
  assert.match(await q('run').innerText(),/Chrome.*3 页.*4 轮/);
  await click('all');
  await verify(1920,66,'all');
  await click('reset');
  await q('start').press('ArrowRight');
  await verify(1921,8,'next');
  const saved=await save('save','review.html');
  assert.equal((saved.match(/id="source"/g)||[]).length,1);
  await load(resolve(folder,'review.html'));
  await verify(1921,8,'reopened');
  await page.locator('summary').click();
  assert.deepEqual(JSON.parse(await save('raw','times.json')),data);
  await page.locator('summary').click();
  await set('start',1800);
  await set('hold',1);
  await verify(1800,1,'left');
  await set('start',2040);
  await set('hold',400);
  await verify(2040,400,'right');
  await click('reset');
  const rect=await q('plot').boundingBox();
  await page.mouse.move(rect.x+30,rect.y+22);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width-18,rect.y+35,{steps:12});
  await page.mouse.up();
  assert.ok(Number(await q('hold').inputValue())>=390);
  for(const w of [320,375,390,550,768,850,920,930,1030,1200,1440]){
    await page.setViewportSize({width:w,height:900});
    await click('reset');
    await click('near');
    await page.locator('[data-run="0"]').focus();
    await page.keyboard.press('ArrowDown');
    const width=w<391?4:w<921?6:12;
    assert.equal(await page.locator('[data-run][aria-pressed=true]').getAttribute('data-run'),String(width));
    if(w===390){
      await verify(1920,9,'mobile');
      await page.screenshot({path:resolve(folder,'phone.png'),fullPage:true});
    }
    await set('hold',400);
    await set('start',1933);
    const over=await page.evaluate(()=>[...document.querySelectorAll('body,button,p,main,section,header,.group,svg,.pair,div')]
      .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className||el.tagName));
    assert.deepEqual(over,[],'overflow at '+w+' '+over);
  }
  assert.deepEqual(issues,[]);
  console.log(engine,'36 trials, 288 CSV rows, raw data, keyboard, pointer, 11 widths and saved report passed');
}finally{await browser.close()}
