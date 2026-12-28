import {launch,engine} from './support.mjs';
import {testEventCheck} from './event-check.mjs';
import {testAlignment,verifyAndroidExport} from './align.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';

const html=resolve('build/pixel-motion.html');
const folder=process.argv[2];
const out=resolve('reports',engine,'device');
await mkdir(out,{recursive:true});
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const scene=await read(folder?resolve(folder,'scene.json'):'tests/short-retry.json');
const samples=await Promise.all([0,1,2,3].map(i=>read(folder?resolve(folder,'trace-'+i+'.json'):'samples/'+i+'.json')));
const old=await read('../showcase/inspection/samples/1.json');
const native=samples.map(v=>MotionData.traceFrom(v,650));
assert.deepEqual(native.map(t=>t.style),[0,1,2,3]);
for(const t of native)
  assert.equal(MotionData.key(t.scene),MotionData.key(MotionData.sceneFrom(scene,650).scene));

const file=(value,name='trace.json')=>({
  name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))
});
const browser=await launch();
const errors=[],external=[];
let n=0;
const check=name=>console.log(++n,name);

async function open(path=html,width=1440,height=900) {
  const page=await browser.newPage({
    locale:'zh-CN',reducedMotion:'reduce',acceptDownloads:true,offline:engine==='chromium',
    viewport:{width,height}
  });
  page.setDefaultTimeout(24000);
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)});
  page.on('request',req=>{if(/^https?:/.test(req.url())) external.push(req.url())});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(path).href);
  await page.waitForSelector('html[data-ready=true]');
  return page;
}
async function save(page,button,name) {
  const queued=page.waitForEvent('download');
  await page.locator(button).click();
  const item=await queued,path=resolve(out,name);
  await item.saveAs(path);
  assert.equal(await item.failure(),null);
  return path;
}
async function expectFrame(page,t,index) {
  const row=t.frames[index];
  const [ms]=row;
  const info=await page.evaluate(()=>({
    count:document.getElementById('frame-count').textContent,
    title:document.querySelector('#artworks button:not([hidden]) strong').textContent,
    stamp:document.getElementById('device-stamp').textContent,
    selector:document.getElementById('frame-chart').getAttribute('aria-valuenow'),
    status:document.getElementById('status').textContent,
    values:[...document.querySelectorAll('#frame-values dd')].map(el=>el.firstChild.data),
    stage:document.querySelector('#phases tbody .current th').textContent,
    head:['median','percentile'].map(k=>document.getElementById(k).firstChild.data)
  }));
  assert.equal(info.count,index+1+' / '+t.frames.length);
  assert.equal(info.selector,String(index+1));
  assert.equal(info.title,['面容光环','灵动岛','聚焦','轻锁'][t.style]);
  assert.equal(info.stamp,(ms/1000).toFixed(3)+' s');
  assert.equal(info.status,MotionStory.caption(t.scene,ms,650));
  assert.deepEqual(info.values,[2,4,5,3,1].map(i=>MotionData.milliseconds(row[i])));
  const phase=MotionStory.phases(t.scene).filter(p=>p.start<=ms).at(-1);
  assert.equal(info.stage,phase.title);
  const totals=t.frames.map(row=>row[2]).sort((a,b)=>a-b);
  assert.deepEqual(info.head,[.5,.95].map(q=>(Math.round(totals[Math.ceil(totals.length*q)-1]/1e4)/100).toFixed(2)));
}
async function importBatch(page,files,count,selected) {
  await page.locator('#trace-files').setInputFiles(files);
  await page.waitForFunction(([length,index])=>{
    const list=document.querySelector('#pick-trace');
    return !document.querySelector('#profile').hidden && list.length===length && Number(list.value)===index;
  },[count,selected]);
}
async function reject(page,files,match) {
  await page.locator('#trace-files').setInputFiles(files);
  await page.waitForFunction(text=>{
    const toast=document.getElementById('toast');
    return !toast.hidden && toast.textContent.includes(text);
  },match);
}

async function fit(page,width,height) {
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const result=await page.evaluate(()=>{
    const problems=[];
    for(const el of document.querySelectorAll('header button,#device-panel button,.comparison table,.comparison button,.trace-actions button,#frame-values dd,.chart-foot,#frame-chart,#aligned-frames button,#align-plates figure,#alignment>div')) {
      const r=el.getBoundingClientRect();
      if(!r.width) continue;
      if(r.left<0 || r.right>innerWidth+.1 || el.scrollWidth>el.clientWidth+2) problems.push(el.id||el.outerHTML.slice(0,42));
      if(el.matches('button:enabled')) {
        const target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        if(r.top>=0 && r.bottom<=innerHeight && (!target || !el.contains(target))) problems.push('covered '+(el.id||el.textContent)+' by '+target?.outerHTML.slice(0,100));
      }
    }
    return [document.documentElement.scrollWidth>innerWidth,problems];
  });
  assert.deepEqual(result,[false,[]],'width '+width+' '+JSON.stringify(result));
}

const built=await Promise.all([0,1,2,3].map(async i=>MotionData.traceFrom(await read('samples/'+i+'.json'),650)));
async function testPlayer() {
  const p=await open();
  const $=selector=>p.locator(selector);
  const click=async selector=>$(selector).click();
  const press=async key=>$('#frame-chart').press(key);
  const choose=async i=>$('#pick-trace').selectOption(String(i));
  const active=async()=>Number(await $('#frame-chart').getAttribute('aria-valuenow'))-1;
  const start=await $('#seek').inputValue();
  await click('#device');
  assert.ok(await $('#handoff').isVisible());
  await $('#send-style').selectOption('3');
  const defaultFile=await save(p,'#send-scene','retry.json');
  assert.deepEqual(await read(defaultFile),MotionData.documentFor(MotionStory.repeat(),3));
  await click('#device');
  assert.equal(await $('#seek').inputValue(),start);
  assert.equal(await $('#artworks button:visible').count(),4);
  check('handoff exports the selected style and preserves the original edit');

  const titled=samples.map((v,i)=>file({...v,privateField:'</script>private-field-24680'},'device-name-24680-'+i+'.json'));
  await importBatch(p,titled,4,0);
  for(let i=0;i<4;i++) {
    await choose(i);
    const t=native[i];
    if(await $('#jump-peak').isEnabled()) await click('#jump-peak');
    await expectFrame(p,t,t.peak);
    assert.equal(await $('#matched').textContent(),String(t.frames.length));
    assert.equal(await $('#traces tbody tr').count(),4);
    for(const key of ['Home','End','ArrowLeft','Home','ArrowRight']) {
      await press(key);
      const expected=key==='Home'?0:key==='End'?t.frames.length-1:key==='ArrowLeft'?t.frames.length-2:1;
      await expectFrame(p,t,expected);
    }
    const stages=MotionData.analyze(t).segments;
    for(const [j,phase] of stages.entries()) {
      const button=$('#phases tbody button').nth(j);
      assert.equal(await button.isEnabled(),phase.count>0);
      if(!phase.count) continue;
      await button.click();
      await expectFrame(p,t,phase.peak);
    }
    const csvPath=await save(p,'#download-csv','style-'+i+'.csv');
    assert.equal(await readFile(csvPath,'utf8'),MotionData.csv(t));
  }
  check('four Android records, phase peaks, boundary keys, raw samples and CSV');
  await choose(0);
  const t=native[0];
  await press('Home');
  await click('#run-trace');
  await p.waitForFunction(()=>Number(document.querySelector('#frame-chart').getAttribute('aria-valuenow'))>1);
  if(await $('#run-trace').getAttribute('aria-label')==='暂停记录') await click('#run-trace');
  const frozen=await active();
  await expectFrame(p,t,frozen);
  await click('#zoom-axis');
  assert.equal(await $('#zoom-axis').getAttribute('aria-pressed'),'true');
  const box=await $('#frame-chart').boundingBox();
  await p.mouse.click(box.x+box.width-5,box.y+box.height/2);
  assert.ok(t.frames[await active()][0]>=t.frames[frozen][0]);
  await press('End');
  await expectFrame(p,t,t.frames.length-1);
  await press('Home');
  await expectFrame(p,t,0);
  await click('#zoom-axis');
  check('measured replay, pause, one-second zoom, chart pick and follow across zoom windows');

  for(const hz of [60,90,120,0]) {
    await $('#pick-budget').selectOption(String(hz));
    const info=MotionData.analyze(t,hz);
    assert.equal(await $('#count-late').textContent(),info.compared?info.late.length+' / '+info.compared:'—');
    if(info.late.length>0 && await $('#jump-late').isEnabled()) {
      const before=await active();
      await click('#jump-late');
      await expectFrame(p,t,info.late.find(i=>i>before)??info.late[0]);
    }
  }
  await choose(2);
  await $('#pick-budget').selectOption('90');
  await click('#zoom-axis');
  await press('Home');
  await press('PageUp');
  const savedIndex=await active();
  const savedCSV=await save(p,'#download-csv','simulated.csv');
  assert.equal(await readFile(savedCSV,'utf8'),MotionData.csv(native[2],90));
  const saved=await save(p,'#save','measurement.html');
  assert.doesNotMatch(await readFile(saved,'utf8'),/private-field-24680|device-name-24680/);
  const q=await open(saved);
  await expectFrame(q,native[2],savedIndex);
  assert.equal(await q.locator('#zoom-axis').getAttribute('aria-pressed'),'true');
  assert.equal(await q.locator('#pick-budget').inputValue(),'90');
  assert.equal(await q.locator('#traces tbody tr').count(),4);
  const round=await save(q,'#save-clip','scene.json');
  assert.deepEqual(await read(round),MotionData.documentFor(native[2].scene,2));
  const second=await save(q,'#save','repeated.html');
  assert.equal((await readFile(second)).length,(await readFile(saved)).length);
  await q.close();
  check('simulated rates, replayable reports, exact scene recovery, no imported identifiers');

  const api29={...old,api:29,frames:[[0,0,4000000,-1,350000,-1],[0,1,4400000,-1,310000,-1],[7100,2,5025000,-1,290000,-1]]};
  const legacy=MotionData.traceFrom(api29,650);
  await importBatch(p,[file(api29)],5,4);
  await $('#pick-budget').selectOption('0');
  assert.equal(await $('#traces tbody tr').count(),1);
  assert.equal(await $('#count-late').textContent(),'—');
  assert.equal(await $('#phases button:disabled').count(),2);
  await press('Home');
  await expectFrame(p,legacy,0);
  await click('#newer');
  await expectFrame(p,legacy,1);
  await reject(p,[file(old),file({...old,durationMs:4})],'请选择锁屏动画');
  assert.equal(await $('#pick-trace option').count(),5);
  await expectFrame(p,legacy,1);
  await reject(p,[file(scene),file(old)],'单独');
  await reject(p,Array(9).fill(file(old)),'八份');
  assert.equal(await $('#pick-trace option').count(),5);
  await importBatch(p,[file(api29)],5,4);
  await click('#remove-trace');
  assert.equal(await $('#pick-trace option').count(),4);
  await choose(0);
  await press('Home');
  await click('#edit-clip');
  assert.equal(await $('#seek').inputValue(),String(t.frames[0][0]));
  assert.equal(await $('#counter output').textContent(),(scene.durationMs/1000).toFixed(3)+' s');
  await click('#recover-edit');
  assert.equal(await $('#seek').inputValue(),start);
  assert.equal(await $('#artworks button:visible').count(),4);
  await click('#device');
  assert.ok(await $('#back-to-results').isVisible());
  await click('#back-to-results');
  await expectFrame(p,t,0);
  await click('#clear-traces');
  assert.ok(await $('#handoff').isVisible());
  check('API 29, missing metrics, repeated times, batch validation, grouping, undo and clear');

  await $('#trace-files').setInputFiles(file(scene));
  await p.waitForSelector('#previous-edit');
  assert.equal(await $('#seek').inputValue(),String(scene.successMs));
  assert.equal(await $('#artworks button:visible strong').textContent(),['面容光环','灵动岛','聚焦','轻锁'][MotionTrace.ids.indexOf(scene.style)]);
  await click('#recover-edit');
  await click('#custom');
  assert.ok(await $('#device').isDisabled());
  await click('#cancel');
  assert.ok(await $('#device').isEnabled());
  await p.evaluate(value=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([JSON.stringify(value)],'local.json',{type:'application/json'}));
    for(const type of ['dragenter','dragover','drop'])
      document.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));
  },samples[0]);
  await p.waitForSelector('#profile');
  await expectFrame(p,t,t.peak);
  await click('#device');
  assert.equal(await $('#seek').inputValue(),start);
  check('single-file import, recording isolation, native drop and return to editor');
  await p.close();

  const r=await open();
  await r.locator('#device').click();
  await r.locator('#read-examples').click();
  await expectFrame(r,built[0],built[0].peak);
  for(const width of [1440,1010,850,768,517,439,390,360,320]) {
    const height=width>=768?900:796;
    await fit(r,width,height);
    if(width===390) {
      const phase=r.locator('#phases tbody button').last();
      await phase.click();
      await r.waitForFunction(()=>document.querySelector('.preview').getBoundingClientRect().top>=-16);
      assert.equal(await r.locator('#frame-chart').evaluate(el=>el===document.activeElement),true);
    }
  }
  await r.close();
  check('bundled measurements, nine widths and visible animation after a narrow-screen jump');
}

try {
  await testPlayer();
  const kit={open,read,file,save,fit,expectFrame,importBatch,reject,out,built,check};
  await testAlignment(kit);
  await testEventCheck(kit);
  if(folder) await verifyAndroidExport(kit,resolve(folder,'comparison.json'));
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  check('offline and free of runtime errors');
} finally { await browser.close(); }
