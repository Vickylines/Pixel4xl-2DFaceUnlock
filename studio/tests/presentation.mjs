import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {launch,engine} from './support.mjs';
import '../web/timeline/model.js';

const folder=resolve('reports',engine,'timeline');
const file=resolve('build/pixel-motion-presentation.html');
const loads=async name=>JSON.parse(await readFile('samples/timeline/'+name+'.json','utf8'));
const runs=(await Promise.all(['45','60','90','120x60','120'].map(loads))).flat();
const study=Presentation.study(runs);
const trial=runs.find(r=>r.hz===90&&r.number===1);
const browser=await launch();
await mkdir(folder,{recursive:true});
const page=await browser.newPage({
  locale:'zh-CN',viewport:{width:1280,height:868},
  reducedMotion:'reduce',acceptDownloads:true,offline:engine==='chromium'
});
const issues=[];
page.on('pageerror',e=>issues.push(e.message));
page.on('console',e=>{if(e.type()==='error')issues.push(e.text().slice(0,120));});
await page.route(/^https?:/,r=>{issues.push(r.request().url().slice(0,120));return r.abort();});
const q=id=>page.locator('#'+id);
const click=id=>q(id).click();
const content=id=>q(id).innerText();
const textFile=(value,name='local-records.json')=>({
  name,mimeType:'application/json',buffer:Buffer.from(typeof value==='string'?value:JSON.stringify(value))
});
const active=id=>q(id).locator('button[aria-pressed="true"]');
const ready=async path=>{
  await page.goto(pathToFileURL(path).href);
  await q('position').waitFor();
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(r));});
};
const save=async(id,name)=>{
  const [download]=await Promise.all([page.waitForEvent('download'),click(id)]);
  const path=resolve(folder,name);
  await download.saveAs(path);
  return readFile(path,'utf8');
};
const upload=async value=>{
  await q('source').setInputFiles(textFile(value));
  await page.waitForFunction(()=>/本机文件/.test(document.getElementById('sample').textContent));
};
async function waitForLens(){
  // details has layout before the toggle event populates its canvases.
  await q('earlier').locator('strong').filter({hasText:'像素'}).waitFor();
  await q('later').locator('strong').filter({hasText:'像素'}).waitFor();
  await q('detail-value').filter({hasText:'框内'}).waitFor();
}
const frame=()=>page.evaluate(()=>[
  document.getElementById('group-title').textContent,
  document.getElementById('name').textContent,
  document.getElementById('position').textContent,
  document.getElementById('centre').textContent,
  document.getElementById('latency').textContent
]);
async function fit(width){
  await page.setViewportSize({width,height:844});
  const overflow=await page.evaluate(async()=>{
    await new Promise(r=>requestAnimationFrame(r));
    return document.documentElement.scrollWidth-innerWidth;
  });
  assert.ok(overflow<=1,'Unexpected overflow at '+width+' px: '+overflow);
}
try{
  await ready(file);
  assert.equal(await content('count'),'180 次播放');
  assert.equal(await q('matrix').locator('button').count(),15);
  assert.match(await content('story'),/1,911.*1,933/);
  await click('compare');
  assert.equal(await active('strips').count(),1);
  assert.equal(await active('strips').evaluate(n=>n===document.activeElement),true);
  await q('strips').getByRole('button',{name:/^90 Hz/}).click();
  assert.match(await content('story'),/1,922/);
  assert.match(await content('centre'),/重试/);
  assert.equal(await content('latency'),'35.58 ms');
  await page.locator('.viewer').screenshot({path:resolve(folder,'pair.png')});
  if(engine==='chromium'){
    await page.pdf({path:resolve(folder,'presentation.pdf'),preferCSSPageSize:true,printBackground:true});
  }
  await q('detail').locator('summary').click();
  await waitForLens();
  const {labels,reference}=await page.evaluate(()=>{
    // Compare raw channel differences on this renderer. Near-identical text
    // at 1,911 and 1,922 ms may rasterize to exactly the same pixels.
    const layers=[1911,1922,1933].map(ms=>{
      const target=rasterLayer();
      sampleFrame(target.drawing,2,{failure:1150,retry:1920,success:1928},ms,0);
      return target.ctx.getImageData(0,0,372,258).data;
    });
    function changed(a,b){
      let n=0;
      for(let k=0;k<a.length;k+=4){
        const left=a[k+3],right=b[k+3];
        if(Math.abs(left-right)>=12||
          [0,1,2].some(c=>Math.abs(a[k+c]*left-b[k+c]*right)>=12*255))n++;
      }
      return n;
    }
    return {labels:['earlier','later'].map(id=>document.querySelector('#'+id+' strong').textContent),
      reference:[changed(layers[0],layers[1]),changed(layers[1],layers[2])]};
  });
  console.log(engine,'retry and success pixel changes',labels,'reference',reference);
  const counts=labels.map(s=>{
    const result=s.match(/^([0-9,]+) 像素\s+([0-9.]+)%$/);
    assert.ok(result,s);
    const pixels=Number(result[1].replaceAll(',',''));
    assert.equal(result[2],(pixels*100/(372*258)).toFixed(2));
    return pixels;
  });
  assert.deepEqual(counts,reference);
  assert.ok(counts[1]>counts[0]&&counts[1]>8000);
  const home=await content('detail-value');
  await q('earlier').press('ArrowLeft');
  assert.notEqual(await content('detail-value'),home);
  await click('locate');
  assert.equal(await content('detail-value'),home);
  await click('later');
  assert.equal(await q('later').getAttribute('aria-pressed'),'true');
  await q('later').locator('canvas').click({position:{x:10,y:10}});
  assert.match(await content('detail-value'),/\(0, 0\)/);
  await q('later').press('Shift+ArrowDown');
  assert.match(await content('detail-value'),/\(0, 10\)/);
  await save('copy','lens.html');
  await ready(resolve(folder,'lens.html'));
  await waitForLens();
  assert.match(await content('detail-value'),/\(0, 10\)/);
  assert.equal(await q('later').getAttribute('aria-pressed'),'true');
  await click('earlier');
  assert.equal(await content('detail-value'),home);
  const [png]=await Promise.all([page.waitForEvent('download'),click('detail-save')]);
  await png.saveAs(resolve(folder,'changes.png'));
  const binary=await readFile(resolve(folder,'changes.png'));
  assert.deepEqual([binary.readUInt32BE(16),binary.readUInt32BE(20)],[1260,819]);
  await q('detail').locator('summary').click();
  const compare=await save('group-json','comparison.json');
  assert.deepEqual(JSON.parse(compare),Presentation.comparison(trial));
  const item=study.sheets.find(x=>x.run===trial&&x.style===2);
  assert.equal(await save('csv','current.csv'),Presentation.csv([item]));
  assert.equal(await save('all','all.csv'),Presentation.csv(study.sheets));
  await click('previous');
  assert.match(await content('centre'),/失败/);
  await click('right');
  assert.match(await content('centre'),/重试/);
  await click('next');
  assert.match(await content('centre'),/成功/);
  await click('left');
  assert.match(await content('centre'),/重试/);
  await q('seek').press('Home');
  assert.equal(await q('previous').isDisabled(),true);
  await q('seek').press('ArrowRight');
  assert.equal(await q('seek').inputValue(),'1');
  await q('seek').press('End');
  assert.equal(await q('next').isDisabled(),true);
  await click('long');
  assert.equal(await q('seek').inputValue(),String(item.slowest));
  await click('lag');
  assert.match(await content('description'),/按时完成.*延迟呈现/);
  await click('retry');
  assert.match(await content('centre'),/重试/);
  await q('raw').locator('summary').click();
  await q('row').locator('tr').first().waitFor();
  assert.equal(await q('row').locator('tr').count(),19);
  assert.match(await content('row'),/138388/);
  await click('pick-gap');
  assert.match(await content('latency'),/多条对应|系统丢弃|状态缺失/);
  await click('compare');
  await click('swap');
  assert.match(await content('group-title'),/^90 \/ 90/);
  await active('matrix').press('ArrowDown');
  assert.match(await content('group-title'),/^120 \/ 120/);
  await active('matrix').press('ArrowRight');
  assert.match(await content('group-title'),/1,926/);
  await active('grid').press('ArrowDown');
  assert.match(await content('name'),/第 2 轮/);
  await active('grid').press('ArrowRight');
  assert.match(await content('name'),/轻锁/);
  assert.equal(await active('grid').evaluate(n=>n===document.activeElement),true);
  await click('next');
  await q('detail').locator('summary').click();
  await waitForLens();
  const expected=await frame();
  await save('copy','reopen.html');
  await ready(resolve(folder,'reopen.html'));
  assert.deepEqual(await frame(),expected);
  await click('swap');
  assert.match(await content('group-title'),/^60 \/ 120/);
  assert.match(await content('name'),/轻锁.*第 2 轮/);
  for(const width of [1440,982,792,768,491,430,390,360,320])await fit(width);
  await q('swap').click();
  await page.screenshot({path:resolve(folder,'mobile.png')});
  await q('detail').locator('summary').click();
  const custom=structuredClone(trial);
  custom.privatePath='leave-out-of-saved-page';
  custom.labels.push('</script><div id="fake-label"></div>');
  await upload(custom);
  assert.equal(await content('count'),'4 次播放');
  assert.equal(await q('comparison').isVisible(),false);
  await q('grid').getByRole('button',{name:/聚焦/}).click();
  await click('next');
  const imported=await frame();
  const saved=await save('copy','imported.html');
  assert.equal(saved.includes('leave-out-of-saved-page'),false);
  assert.equal(saved.includes('local-records.json'),false);
  await click('restore');
  assert.deepEqual(await frame(),expected);
  await ready(resolve(folder,'imported.html'));
  assert.equal(await q('restore').isVisible(),false);
  assert.deepEqual(await frame(),imported);
  assert.equal(await q('fake-label').count(),0);
  await q('source').setInputFiles(textFile([runs[0],runs[1]]));
  await page.waitForFunction(()=>document.getElementById('count').textContent==='8 次播放');
  assert.equal(await content('restore'),'返回原记录');
  await click('restore');
  assert.deepEqual(await frame(),imported);
  for(const invalid of ['{',Presentation.comparison(trial)]){
    await q('source').setInputFiles(textFile(invalid));
    await q('error').waitFor();
    assert.deepEqual(await frame(),imported);
  }
  await fit(1280);
  await page.goto(pathToFileURL(resolve('build/pixel-motion.html')).href);
  await q('trace-files').setInputFiles(resolve(folder,'comparison.json'));
  await page.waitForFunction(()=>document.getElementById('pick-trace').length===4);
  assert.equal(await q('pick-trace').inputValue(),String(trial.selectedRecord-1));
  const roundTrip=JSON.parse(await save('save-comparison','editor.json'));
  assert.deepEqual(roundTrip,JSON.parse(compare));
  assert.deepEqual(issues,[]);
  console.log(engine,'180 playbacks, 60537 CSV rows, 9 widths, keyboard, export and editor round trip');
}finally{
  if(issues.length)console.log(issues.slice(0,3));
  await browser.close();
}
