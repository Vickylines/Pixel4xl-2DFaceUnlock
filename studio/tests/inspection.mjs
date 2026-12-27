import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile,mkdir} from 'node:fs/promises';
import {launch,engine} from './support.mjs';
import {measurements,verifyScores} from './measurements.mjs';

const report=resolve(process.argv[2] || 'reports/inspection.html');
const output=resolve('reports',engine,'inspection');
await mkdir(output,{recursive:true});
const browser=await launch();
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:1440,height:930},acceptDownloads:true,
    locale:'zh-CN',offline:engine==='chromium'});
  page.on('pageerror',err=>errors.push(err.message));
  await page.route(/^https?:/,route=>{errors.push(route.request().url()); return route.abort();});
  await page.goto(pathToFileURL(report).href);
  const $=s=>page.locator(s);
  await $('html[data-frame]').waitFor();
  const sets=await page.evaluate(()=>JSON.parse(document.getElementById('recording').textContent).sets);
  const paired=!!sets[0].previous;
  const frame=async()=>page.evaluate(()=>document.documentElement.dataset.frame.split('/'));
  const wait=async(name,style,index,mode)=>{
    const key=[name,style,index,mode].join('/');
    await page.waitForFunction(k=>document.documentElement.dataset.frame===k &&
      !document.getElementById('save').disabled,key);
  };
  const compare=async row=>{
    assert.equal(await $('#elapsed').textContent(),(row.ms/1000).toFixed(3)+' s');
    assert.equal(await $('figure b').last().textContent(),(100*row.overlap/row.union).toFixed(2)+'%');
    assert.equal(await $('#rail').getAttribute('aria-valuenow'),String(row.index+1));
  };
  assert.equal(await $('figure').count(),paired?3:2);
  assert.equal(await $('#gain').isVisible(),paired);
  const [name,style,index]=await frame();
  await compare(sets[0].results[style].rows[index]);
  await page.screenshot({path:resolve(output,'overview.png'),fullPage:true});
  const promised=page.waitForEvent('download');
  await $('#save').click();
  const file=await promised;
  assert.equal(await file.failure(),null);
  const proof=resolve(output,'comparison.png');
  await file.saveAs(proof);
  const png=await readFile(proof);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1440,760]);
  const assertTiming=async row=>{
    const format=ns=>ns<0?'—':(Math.round(ns/10_000)/100).toFixed(2)+' ms';
    const [ms,offset,total,budget,draw,gpu]=row;
    assert.equal(await $('#elapsed').textContent(),(ms/1000).toFixed(3)+' s');
    assert.deepEqual(await $('#timing dd').allTextContents(),[total,draw,gpu,budget,offset].map(format));
  };
  const start=sets[0].results[style];
  const raw=start.trace.frames[index];
  await $('#cost').click();
  await assertTiming(raw);
  assert.equal(await $('#frame-chart').getAttribute('aria-valuenow'),String(+index+1));
  const saved=page.waitForEvent('download');
  await $('#download').click();
  const html=await saved;
  const nameOfFile=resolve(output,'measurement.html');
  await html.saveAs(nameOfFile);
  assert.equal(await html.failure(),null);
  assert.ok((await readFile(nameOfFile)).length<(await readFile(report)).length);
  await page.screenshot({path:resolve(output,'timing.png'),fullPage:true});
  const back=await browser.newPage({viewport:{width:1360,height:910},reducedMotion:'reduce',
    offline:engine==='chromium',locale:'zh-CN',acceptDownloads:true});
  await back.route(/^https?:/,route=>{errors.push(route.request().url());return route.abort();});
  back.on('pageerror',err=>errors.push(err.message));
  await back.goto(pathToFileURL(nameOfFile).href);
  await back.waitForSelector('html[data-ready=true]');
  assert.equal(await back.locator('#pick-trace').inputValue(),style);
  assert.equal(await back.locator('#frame-chart').getAttribute('aria-valuenow'),String(+index+1));
  assert.equal(await back.locator('#pick-budget').inputValue(),'0');
  assert.deepEqual(await back.evaluate(()=>JSON.parse(document.getElementById('samples').textContent)),
    sets[0].results.map(item=>item.trace));
  await back.screenshot({path:resolve(output,'reopened.png'),fullPage:true});
  const requested=back.waitForEvent('download');
  await back.locator('#download-csv').click();
  const csv=resolve(output,'sample.csv');
  await (await requested).saveAs(csv);
  const selected=(await readFile(csv,'utf8')).split(/\r?\n/)[+index+1];
  assert.deepEqual(selected.split(',').slice(0,6).map(Number),raw);
  await back.close();
  await $('#zoom-axis').click();
  assert.equal(await $('#zoom-axis').getAttribute('aria-pressed'),'true');
  await $('#frame-chart').press('Home');
  await wait(name,style,0,1);
  await assertTiming(start.trace.frames[0]);
  const firstLate=start.trace.frames.findIndex((r,i)=>i>0 && r[3]>0 && r[2]>=r[3]);
  if(firstLate>0) {
    await $('#skip').click();
    await wait(name,style,firstLate,1);
    await assertTiming(start.trace.frames[firstLate]);
  }
  await $('#frame-chart').press('End');
  await wait(name,style,start.count-1,1);
  await assertTiming(start.trace.frames.at(-1));
  for(const width of [390,320,1440]) {
    await page.setViewportSize({width,height:920});
    await $('#frame-chart').scrollIntoViewIfNeeded();
    if(width===390) await page.screenshot({path:resolve(output,'timing-phone.png'),fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('#timing dd')].every(el=>el.scrollWidth<=el.clientWidth+1)));
  }
  await $('#metric').click();
  await compare(start.rows.at(-1));
  console.log('timing, zoom, live sample, standalone HTML and raw CSV');
  await $('#zoom').selectOption('1');
  await $('figure canvas').first().click();
  assert.equal(await $('#pin').getAttribute('aria-pressed'),'true');
  assert.equal(await $('figure output:visible').count(),paired?3:2);
  await page.keyboard.press('Escape');
  assert.equal(await $('#pin').getAttribute('aria-pressed'),'false');
  for(const [n,set] of sets.entries()) {
    if(n) {
      const [,at,id,state]=await frame();
      await $('#engine').selectOption(String(n));
      await wait(set.engine,at,id,state);
    }
    const values=await measurements(page,resolve(output,'comparison-'+set.engine+'.csv'));
    verifyScores(values,set);
    for(const [i,item] of set.results.entries()) {
      await $('#styles button').nth(i).click();
      await $('#peak').click();
      await wait(set.engine,i,item.slowest.index,1);
      await compare(item.rows[item.slowest.index]);
      await assertTiming(item.trace.frames[item.slowest.index]);
      await $('#worst').click();
      await wait(set.engine,i,item.minimum.index,1);
      await compare(item.rows[item.minimum.index]);
      if(paired) {
        const diff=item.rows.map((row,j)=>{
          const old=set.previous[i].rows[j];
          return (1-old.overlap/old.union)-(1-row.overlap/row.union);
        });
        const max=Math.max(...diff);
        assert.equal(await $('#gain').isEnabled(),max>0);
        if(max>0) {
          await $('#gain').click();
          await wait(set.engine,i,diff.indexOf(max),1);
        }
      }
      await $('#modes button').last().click();
      await $('#worst').click();
      await wait(set.engine,i,item.maximumError.index,2);
      assert.equal(await $('figure b').last().textContent(),item.maximumError.mae.toFixed(3));
      await $('#modes button').first().click();
      await wait(set.engine,i,item.maximumError.index,0);
      await $('#modes button').nth(1).click();
      await wait(set.engine,i,item.maximumError.index,1);
      console.log('passed',set.engine,item.id,item.count,'rows');
    }
  }
  const last=sets.at(-1),item=last.results[3],rail=$('#rail');
  for(const [key,expected] of [['Home',0],['ArrowRight',1],['PageUp',Math.min(11,item.count-1)],
    ['End',item.count-1],['ArrowLeft',item.count-2]]) {
    await rail.press(key);
    await wait(last.engine,3,expected,1);
    await compare(item.rows[expected]);
  }
  // Schedule seeks faster than a decompressor can finish and check the
  // final rendered sample, rather than just the immediately updated label.
  await rail.evaluate(el=>{
    for(let i=0;i<25;i++) el.dispatchEvent(new KeyboardEvent('keydown',{key:i%2?'End':'Home'}));
    el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
  });
  await wait(last.engine,3,1,1);
  await compare(item.rows[1]);
  for(const width of [1024,921,880,760,601,540,412,390,360,320,1440]) {
    await page.setViewportSize({width,height:820});
    const bad=await page.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
      return [...document.querySelectorAll('body,header,h1,button,.tools,figure,td,th,output')]
        .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+2).map(el=>el.id || el.tagName);
    });
    assert.deepEqual(bad,[],width+' px');
    if(width===390) await page.screenshot({path:resolve(output,'phone.png'),fullPage:true});
  }
  const ms=item.rows[1].ms;
  for(const i of [1,0,2]) {
    const other=last.results[i];
    const nearest=other.rows.reduce((a,b)=>Math.abs(a.ms-ms)<=Math.abs(b.ms-ms)?a:b);
    await $('#styles button').nth(i).click();
    await wait(last.engine,i,nearest.index,1);
    await compare(nearest);
    assert.match(await $('#reference span').textContent(),/轻锁第 2 帧/);
  }
  await $('#modes button').first().click();
  await $('#cost').click();
  const exporting=page.waitForEvent('download');
  await $('#download').click();
  const alternate=resolve(output,'paired.html');
  await (await exporting).saveAs(alternate);
  const config=JSON.parse((await readFile(alternate,'utf8')).match(/<script id="setting"[^>]*>([^<]+)/)[1]);
  assert.equal(config.report.referenceRecord,4);
  assert.equal(config.report.referenceFrame,2);
  assert.equal(config.report.selection,2);
  await $('#reference button').click();
  await wait(last.engine,3,1,0);
  assert.ok(await $('#reference').isHidden());
  await assertTiming(item.trace.frames[1]);
  console.log('switch styles, change the metric and save with the original frame as reference');
  assert.deepEqual(errors,[]);
  console.log(engine,name,'single file, peak, contour, color, keys, pixels, export, 11 widths');
} finally { await browser.close(); }
