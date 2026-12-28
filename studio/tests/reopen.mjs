import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {launch,engine} from './support.mjs';
import {verify} from './verify-png.mjs';

const folder=resolve('reports',engine,'reopen');
await mkdir(folder,{recursive:true});
const browser=await launch(),errors=[];
const app=resolve('build/pixel-motion.html');

async function editor(width,path=app) {
  const page=await browser.newPage({viewport:{width,height:844},locale:'zh-CN',
    offline:engine==='chromium',acceptDownloads:true,reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>{errors.push(route.request().url().slice(0,90));route.abort();});
  await page.goto(pathToFileURL(path).href);
  await page.locator('html[data-ready]').waitFor();
  return page;
}

async function download(page,id,name) {
  const done=page.waitForEvent('download');
  await page.locator(id).click();
  const path=resolve(folder,name);
  await (await done).saveAs(path);
  return path;
}

async function generate(page,name,expected) {
  await page.locator('#encode').click();
  await page.locator('#apng').waitFor({timeout:150000});
  const path=await download(page,'#apng',name);
  const file=await readFile(path);
  const starts=await verify(page,file,expected);
  await page.locator('#dismiss').click();
  return {file,starts,path};
}

async function pick(page,path) {
  const chooser=page.waitForEvent('filechooser');
  await page.locator('#open-files').click();
  await (await chooser).setFiles(path);
}
async function drop(page,path) {
  await page.evaluate(()=>{
    const loader=document.createElement('input');
    loader.type='file';
    loader.id='sample-file';
    loader.hidden=true;
    document.body.append(loader);
  });
  await page.locator('#sample-file').setInputFiles(path);
  await page.evaluate(()=>{
    const input=document.querySelector('#sample-file');
    const transfer=new DataTransfer();
    transfer.items.add(input.files[0]);
    input.remove();
    for(const type of ['dragenter','dragover','drop'])
      document.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));
  });
}

const expectPosition=async (page,ms,speed)=>{
  assert.equal(await page.locator('#seek').inputValue(),String(ms));
  assert.equal(await page.locator('#rate select').inputValue(),String(speed));
};

try {
  const phone=await editor(390);
  await pick(phone,'tests/short-retry.json');
  await phone.locator('#previous-edit').waitFor();
  await phone.locator('#all').click();
  await phone.locator('#rate select').selectOption('0.5');
  await phone.locator('#media').click();
  await phone.locator('#fps').selectOption('15');
  await phone.locator('[data-cue=retry]').click();
  const scene={failure:1150,retry:1920,success:3100,horizon:4500,end:4880};
  const settings={scene,at:1920,rate:.5,fps:15,columns:2};
  await phone.locator('#output').screenshot({path:resolve(folder,'phone.png')});
  const original=await generate(phone,'phone-loop.png',settings);
  await expectPosition(phone,3100,.5);
  await phone.close();

  const desk=await editor(1376);
  await desk.locator('#media').click();
  await desk.locator('#uniform').click();
  const still=await download(desk,'#png','still.png');
  await desk.locator('#dismiss').click();
  await pick(desk,still);
  await desk.locator('#toast').filter({hasText:'原始动图'}).waitFor();
  await expectPosition(desk,1100,1);
  await drop(desk,original.path);
  await desk.locator('#previous-edit').waitFor();
  await expectPosition(desk,1920,.5);
  assert.equal(await desk.locator('#artworks button:visible').count(),4);
  await desk.locator('#media').click();
  assert.equal(await desk.locator('#aligned').getAttribute('aria-pressed'),'true');
  assert.equal(await desk.locator('#fps').inputValue(),'15');
  assert.match(await desk.locator('#print-info').innerText(),/1200 × 1222.*1\.920/);
  await desk.locator('#output').screenshot({path:resolve(folder,'desktop.png')});
  const copy=await generate(desk,'desktop-loop.png',settings);
  assert.deepEqual(copy.starts,original.starts);
  console.log('Reopened',original.file.length,copy.file.length,'same bytes',original.file.equals(copy.file));
  const html=await download(desk,'#save','reopened.html');
  await desk.locator('#recover-edit').click();
  await expectPosition(desk,1100,1);
  await desk.locator('#media').click();
  assert.equal(await desk.locator('#uniform').getAttribute('aria-pressed'),'true');
  assert.equal(await desk.locator('#fps').inputValue(),'30');
  assert.match(await desk.locator('#print-info').innerText(),/2320 × 682/);
  await desk.locator('#dismiss').click();
  await desk.close();

  const saved=await editor(1160,html);
  await expectPosition(saved,1920,.5);
  const cue=saved.getByRole('slider',{name:'成功时刻'});
  await cue.press('ArrowRight');
  assert.equal(await cue.getAttribute('aria-valuenow'),'3110');
  await saved.locator('#media').click();
  assert.equal(await saved.locator('#fps').inputValue(),'15');
  assert.match(await saved.locator('#print-info').innerText(),/1200 × 1222.*3\.110/);
  const edited=await generate(saved,'edited.png',{...settings,at:3110,scene:{...scene,success:3110,end:4890}});
  await saved.close();
  const restored=await editor(320);
  await pick(restored,edited.path);
  await restored.locator('#previous-edit').waitFor();
  await expectPosition(restored,3110,.5);
  assert.equal(await restored.getByRole('slider',{name:'成功时刻'}).getAttribute('aria-valuenow'),'3110');
  await restored.close();
  assert.deepEqual(errors,[]);
  console.log(engine,'APNG cover, layout, timing, speed, drag, undo and editing after offline HTML passed');
} finally {await browser.close();}
