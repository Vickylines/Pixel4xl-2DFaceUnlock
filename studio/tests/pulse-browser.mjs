import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {launch,engine} from './support.mjs';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/pulse-model.js';

const out=resolve('reports',engine,'events');
const target=resolve('build/pixel-motion-events.html');
const path=name=>resolve(out,name);
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const runs=await Promise.all([1,2,3].map(round=>
  Promise.all(Array.from({length:17},(_,i)=>read('samples/pulse/'+round+'/'+String(i).padStart(2,'0')+'.json')))));
const rounds=runs.map(groups=>PulseStudy.series(groups,650));
const [groups]=runs,[columns]=rounds;
const browser=await launch();
const faults=[];
await mkdir(out,{recursive:true});

async function save(page,selector,name) {
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
  const file=path(name);
  await download.saveAs(file);
  return file;
}

async function layout(page,w,h) {
  await page.setViewportSize({width:w,height:h});
  const errors=await page.evaluate(async()=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const nodes=[document.documentElement,...document.querySelectorAll('main,header,.row,.controls,.caption,#selection,figure,button,.ruler,.times')];
    return nodes.filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.outerHTML.slice(0,75));
  });
  assert.deepEqual(errors,[],w+' × '+h+' '+JSON.stringify(errors));
}

// A full-width space after the tally used to hang outside the last line
// for certain font widths. Fit the legend independently of the platform font.
async function checkLegend(page) {
  const overflows=await page.locator('.caption').evaluate(caption=>{
    const bad=[];
    for(const font of [12,14,16]) {
      caption.style.fontSize=font+'px';
      for(let width=280;width<=500;width++) {
        caption.style.width=width+'px';
        if(caption.scrollWidth>width+2) bad.push([font,width]);
      }
    }
    caption.removeAttribute('style');
    return bad;
  });
  assert.deepEqual(overflows,[]);
}

async function checkReport(scope,shift,row,fps,style) {
  const column=columns[shift];
  const q=selector=>scope.locator(selector);
  await q('#event-check[open]').waitFor();
  assert.equal(await q('#event-fps').inputValue(),String(fps));
  assert.equal(await q('[data-event=retry]').getAttribute('aria-pressed'),'true');
  assert.equal(await q('#event-rows button').nth(row).getAttribute('aria-pressed'),'true');
  assert.equal(await q('#pick-trace').inputValue(),String(style));
  const {retry,success}=column.scene;
  assert.equal(await q('#event-window').innerText(),(retry/1000).toFixed(3)+' s 至 '+(success/1000).toFixed(3)+' s，共 8 ms');
  const samples=JSON.parse(await q('#samples').textContent());
  assert.deepEqual(samples,groups[shift].records);
}

try {
  const ctx=await browser.newContext({locale:'zh-CN',acceptDownloads:true,reducedMotion:'reduce',
    viewport:{width:1440,height:1024}});
  ctx.on('page',page=>{
    page.on('pageerror',e=>faults.push(e.message));
    page.on('console',msg=>{if(msg.type()==='error') faults.push(msg.text().slice(0,200));});
  });
  await ctx.route(/^https?:/,route=>{faults.push(route.request().url());return route.abort();});
  const page=await ctx.newPage();
  const q=selector=>page.locator(selector);
  const rows=q('#matrix .row:not(.heading):visible');
  const cell=(r,c)=>rows.nth(r).locator('button').nth(c);
  await page.goto(pathToFileURL(target).href);
  await q('html[data-ready=true]').waitFor();
  for(const [w,h] of [[1440,1024],[1160,850],[915,668],[800,900],[761,720],[760,610],
    [570,675],[420,844],[390,844],[360,740],[320,640]]) {
    await layout(page,w,h);
    assert.equal(await rows.count(),6);
    assert.equal(await q('#delay-note').isVisible(),w<=760);
    if(w===420) await checkLegend(page);
    if([1440,390,320].includes(w)) await page.screenshot({path:path('initial-'+w+'.png'),fullPage:true});
    await q('#round').selectOption('all');
    await layout(page,w,h);
    assert.equal(await q('#delay-note').isVisible(),false);
    assert.equal(await rows.count(),4);
    await q('#round').selectOption('0');
  }
  await q('#later').click();
  assert.equal(await cell(0,7).getAttribute('aria-pressed'),'true');
  assert.equal(await q('#choices button').count(),3);
  await q('#choices button').nth(1).click();
  assert.equal(await q('#round').inputValue(),'1');
  assert.equal(await cell(0,7).getAttribute('aria-pressed'),'true');
  await q('#round').selectOption('2');
  assert.equal(await q('#choices button').nth(2).getAttribute('aria-pressed'),'true');
  await q('#origin').click();
  assert.equal(await q('#round').inputValue(),'0');
  assert.equal(await q('#shift').inputValue(),'0');
  await q('#next').click();
  assert.equal(await q('#shift').inputValue(),'1');
  await q('#shift').fill('16');
  assert.ok(await q('#next').isDisabled());
  await q('#prev').click();
  assert.equal(await q('#shift').inputValue(),'15');
  await cell(2,15).focus();
  for(const key of ['Home','ArrowLeft','ArrowRight','ArrowDown','End','ArrowRight','ArrowUp'])
    await page.keyboard.press(key);
  assert.ok(await cell(2,16).evaluate(b=>b===document.activeElement && b.matches('[aria-pressed=true]')));
  assert.equal(await q('#matrix button[tabindex="0"]').count(),1);

  for(const [n,series] of rounds.entries()) for(const fps of [15,30]) {
    await q('#round').selectOption(String(n));
    await q('#rate').selectOption(String(fps));
    const actual=await page.evaluate(()=>{
      const buttons=[...document.querySelectorAll('#matrix .row:not([hidden]) button')];
      return buttons.map(button=>{
        button.click();
        if(!button.matches('[aria-pressed=true]')) throw Error('Selection drift');
        if(button.innerText!=='—' && !button.getAttribute('aria-label').includes(button.innerText))
          throw Error('Missing sample value in '+button.outerHTML);
        return {readout:button.innerText,missing:!!document.querySelector('.missing'),
          partial:!document.getElementById('matching').hidden,
          times:[...document.querySelectorAll('#plates strong')].map(s=>parseInt(s.textContent))};
      });
    });
    const expected=[];
    for(const r of [0,1,2,3,...(fps===15?[4,5]:[6,7])]) for(const column of series) {
      const {delay}=column.rows[r].match;
      const {before,during,after}=PulseStudy.detail(column,r);
      expected.push({readout:delay===null?'—':delay?'+'+delay:'0',
        partial:r<4&&column.traces[r].drawings!==column.traces[r].positions.length,
        missing:!during.frame,times:[before.at,during.at,after.at]});
    }
    assert.deepEqual(actual,expected);
  }
  await q('#rate').selectOption('15');
  assert.equal(await cell(5,16).getAttribute('aria-pressed'),'true');
  const csv=await readFile(await save(page,'#csv','all.csv'),'utf8');
  assert.equal(csv,PulseStudy.csv(rounds));
  const {changes:changed,histogram}=PulseStudy.repeatability(rounds);
  if(changed.length) {
    await q('#vary').click();
    const d=changed[0];
    assert.equal(await cell(d.row,d.index).getAttribute('aria-pressed'),'true');
    const outcomes=await q('#choices strong').allTextContents();
    assert.ok(outcomes.includes('跨过') && outcomes.some(label=>label!=='跨过'));
  }
  const third=await save(page,'#save','third.html');
  const data=await readFile(third,'utf8');
  const shift=Number(await q('#shift').inputValue());
  assert.deepEqual(JSON.parse(data.match(/<script id="samples"[^>]*>([^<]+)/)[1]),runs[2][shift].records);
  await q('#round').selectOption('all');
  assert.ok(await q('#rate').isHidden());
  assert.ok((await q('#tally').textContent()).includes(histogram[3]+' 格三次'));
  assert.equal(await q('button.mixed').count(),changed.length);
  const expectedCounts=[0,1,2,3].map(style=>columns.map((_,shift)=>
    runs.filter(group=>group[shift].records[style].frames.some(([t])=>
      t>=1920+shift&&t<1928+shift)).length));
  assert.deepEqual((await q('#matrix button').allTextContents()).map(Number),expectedCounts.flat());
  assert.deepEqual(await q('#matrix .row small').allTextContents(),
    expectedCounts.map(list=>list.reduce((a,b)=>a+b,0)+' / 51'));
  await cell(3,16).focus();
  await page.keyboard.press('ArrowDown');
  assert.ok(await cell(3,16).evaluate(b=>document.activeElement===b && b.matches('[aria-pressed=true]')));
  await q('#vary').click();
  const current=Number(await q('#shift').inputValue());
  for(const [i,group] of runs.entries()) {
    await q('#choices button').nth(i).click();
    assert.equal(await q('#round').inputValue(),'all');
    assert.ok((await q('#span').textContent()).startsWith('第 '+(i+1)+' 轮'));
    const html=await readFile(await save(page,'#save','combined-'+i+'.html'),'utf8');
    assert.deepEqual(JSON.parse(html.match(/<script id="samples"[^>]*>([^<]+)/)[1]),group[current].records);
  }
  for(const [w,h] of [[390,844],[1440,1024]]) {
    await layout(page,w,h);
    await page.screenshot({path:path('together-'+w+'.png'),fullPage:true});
  }
  const lanes=q('.ruler button');
  assert.equal(await lanes.count(),5);
  assert.ok((await q('#gaps').textContent()).includes('96 份'));
  await cell(2,6).click();
  for(const [i,group] of runs.entries()) {
    const times=group[6].records[2].frames.map(f=>f[0]).filter(t=>t>=1848 && t<=2008);
    await lanes.nth(i).click();
    assert.equal(await q('#round').inputValue(),'all');
    assert.equal(await q('#choices button').nth(i).getAttribute('aria-pressed'),'true');
    assert.deepEqual(await lanes.nth(i).locator('i').evaluateAll(ticks=>ticks.map(t=>parseInt(t.title.split('　')[1]))),times);
    assert.equal(await lanes.nth(i).locator('i.inside').count(),times.filter(t=>t>=1926 && t<1934).length);
  }
  await lanes.nth(3).focus();
  await page.keyboard.press('Enter');
  assert.equal(await q('#round').inputValue(),'2');
  assert.equal(await cell(4,6).getAttribute('aria-pressed'),'true');
  assert.ok((await q('#zoom .context').textContent()).includes('1933 ms'));
  await q('#rate').selectOption('30');
  await lanes.nth(4).click();
  assert.equal(await cell(5,6).getAttribute('aria-pressed'),'true');
  assert.ok((await q('#zoom .context').textContent()).includes('1926 ms'));
  await lanes.first().click();
  assert.equal(await q('#round').inputValue(),'0');
  assert.equal(await cell(2,6).getAttribute('aria-pressed'),'true');
  await q('#rate').selectOption('15');
  await q('#origin').click();
  await cell(3,15).click();
  await cell(4,10).click();
  await q('#round').selectOption('all');
  assert.equal(await cell(3,10).getAttribute('aria-pressed'),'true');
  await q('#round').selectOption('0');
  assert.ok(await q('#rate').isVisible());
  await layout(page,1440,1024);
  const chosen=columns.findIndex(c=>c.rows[2].match.count);
  assert.ok(chosen>=0);
  await cell(2,chosen).click();
  assert.equal(await q('#plates .missing').count(),0);
  assert.ok(await q('figure canvas').evaluateAll(nodes=>nodes.every(c=>
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3 && x))));
  await page.screenshot({path:path('sampled.png'),fullPage:true});
  await q('#inspect').click();
  const frame=page.frameLocator('#viewer iframe');
  await checkReport(frame,chosen,2,15,2);
  const hit=columns[chosen].rows[2].match;
  const time=columns[chosen].rows[2].positions[hit.index];
  await frame.getByRole('button',{name:'首帧 '+time+' ms'}).click();
  await frame.locator('#event-check').waitFor({state:'hidden'});
  assert.equal(await frame.locator('#device-stamp').textContent(),(time/1000).toFixed(3)+' s');
  await q('#back').click();
  await page.waitForFunction(()=>!document.getElementById('viewer').childElementCount);
  assert.equal(await cell(2,chosen).getAttribute('aria-pressed'),'true');
  await q('footer details:first-child > summary').click();
  assert.deepEqual(await read(await save(page,'#json','raw.json')),groups[chosen]);
  await q('#rate').selectOption('30');
  await cell(0,9).click();
  await cell(5,9).click();
  const file=await save(page,'#save','reopen.html');
  const report=await ctx.newPage();
  await report.setViewportSize({width:390,height:844});
  await report.goto(pathToFileURL(file).href);
  await checkReport(report,9,5,30,0);
  await report.locator('#event-jumps button').click();
  await report.locator('#output[open]').waitFor();
  assert.equal(await report.locator('#fps').inputValue(),'30');
  assert.equal(await report.locator('#aligned').getAttribute('aria-pressed'),'true');
  await report.close();
  assert.deepEqual(faults,[]);
  console.log('PASS',engine,'612 selections, three rounds, 11 widths, keyboard, JSON, all rows, frame jump and 30 fps handoff');
} catch(error) {
  console.error(faults);
  throw error;
} finally {await browser.close();}
