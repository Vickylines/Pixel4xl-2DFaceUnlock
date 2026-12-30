import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {launch,engine} from './support.mjs';

const require=createRequire(new URL('../../tools/playback/package.json',import.meta.url));
const sharp=require('sharp');
const browser=await launch(),errors=[];
const dir=resolve('reports',engine,'light');
await mkdir(dir,{recursive:true});
try {
  const p=await browser.newPage({offline:engine==='chromium',locale:'zh-CN',viewport:{width:1360,height:846}});
  await p.route(/^https?:/,route=>route.abort('internetdisconnected'));
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',req=>{if(/^https?:/.test(req.url())) errors.push(req.url());});
  p.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,180));});
  const item=s=>p.locator(s);
  const button=(name)=>p.getByRole('button',{name,exact:true});
  const ready=()=>item('#export:enabled').waitFor();
  const click=async s=>{await item(s).click();await ready();};
  async function shot(name) {await p.screenshot({path:dir+'/'+name+'.png',fullPage:true});}
  async function download(id) {
    const [file]=await Promise.all([p.waitForEvent('download'),item(id).click()]);
    const name=file.suggestedFilename();
    assert(!name.includes('private'));
    return {name,bytes:await readFile(await file.path())};
  }

  await p.goto(pathToFileURL(resolve('build/pixel-motion-light.html')).href);
  await ready();
  await shot('overview');
  const start=await item('#minimum').textContent();
  assert.match(start,/^\d+(\.\d+)?%$/);
  await click('#weak');
  await item('#detail').click();
  await item('#lens[open]').waitFor();
  await shot('lens');
  const red=()=>p.evaluate(()=>{
    const data=document.querySelector('#big-a').getContext('2d');
    const a=data.getImageData(0,0,data.canvas.width,data.canvas.height).data;
    let count=0;
    for(let i=0;i<a.length;i+=4) if(a[i]===255&&a[i+1]===25&&a[i+2]===87) count++;
    return count;
  });
  assert((await red())>0);
  await item('#mark').uncheck();
  assert.equal(await red(),0);
  await p.keyboard.press('Escape');
  await item('#lens').waitFor({state:'hidden'});
  await item('#x').press('Home');
  await item('#y').press('End');
  assert.match(await item('#coords').textContent(),/192.+1128/);
  await click('#auto');
  assert.equal(await item('#minimum').textContent(),start);

  await click('#crop');
  await shot('fixed');
  const paper=await download('#wallpaper');
  const report=await download('#export');
  const size=async bytes=>{const {width,height}=await sharp(bytes).metadata();return [width,height];};
  assert.deepEqual(await size(paper.bytes),[720,1440]);
  assert.deepEqual(await size(report.bytes),[1640,2056]);
  await item('#detail').click();
  const csv=await download('#csv');
  const rows=csv.bytes.toString('utf8').trim().split(/\r?\n/).slice(1).map(line=>line.split(','));
  assert.equal(rows.length,43);
  assert(rows.every(r=>r.length===16&&r[4]===r[6]&&r[5]===r[7]));
  assert(rows.some(r=>r[3]==='1922'));
  await p.keyboard.press('Escape');

  // Decode the exported PNG outside the browser. Rebuild the crop solely
  // from CSV offsets, then score all frames on the exported wallpaper.
  const [z,dx,dy]=rows[0].slice(13).map(Number);
  const expected=await p.evaluate(({z,dx,dy})=>{
    const c=document.createElement('canvas');c.width=720*z/100;c.height=1440*z/100;
    const g=c.getContext('2d',{willReadFrequently:true});
    g.imageSmoothingQuality='high';
    g.drawImage(document.querySelector('#papers canvas'),0,0,c.width,c.height);
    const crop=document.createElement('canvas');crop.width=720;crop.height=1440;
    crop.getContext('2d').drawImage(c,(c.width-720)/2+dx,(c.height-1440)/2+dy,720,1440,0,0,720,1440);
    return crop.toDataURL().split(',')[1];
  },{z,dx,dy});
  const raw=bytes=>sharp(bytes).ensureAlpha().raw().toBuffer();
  const pixels=await raw(paper.bytes);
  assert(pixels.equals(await raw(Buffer.from(expected,'base64'))),'the PNG must be the selected crop without the icon or clock');
  const counts=await p.evaluate(({b64,rows})=>{
    const bg=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    const s=v=>v<=10?v/3294.6:((v/255+.055)/1.055)**2.4;
    const level=(a,i)=>.05+.2126*s(a[i])+.7152*s(a[i+1])+.0722*s(a[i+2]);
    return rows.map(row=>{
      const art=LightFrames.paint(3,Number(row[3])).getContext('2d');
      const pix=art.getImageData(0,0,362,248).data;
      let total=0,pass=0;
      for(let y=1;y<247;y++)for(let x=1;x<361;x++) {
        const i=(362*y+x)*4;
        if(pix[i+3]!==255||Math.min(pix[i-1],pix[i+7],pix[i+3-1448],pix[i+3+1448])===255) continue;
        const a=level(pix,i),b=level(bg,((y+356)*720+x+179)*4);
        total++;
        if(Math.max(a,b)/Math.min(a,b)>=Number(row[2])) pass++;
      }
      return [total,pass];
    });
  },{b64:pixels.toString('base64'),rows});
  assert.deepEqual(counts,rows.map(row=>[Number(row[8]),Number(row[10])]));
  await writeFile(dir+'/harbor.png',paper.bytes);
  await writeFile(dir+'/comparison.png',report.bytes);
  await writeFile(dir+'/sample.csv',csv.bytes);
  console.log(engine,'PNG matches the CSV crop and all 43 measured frames',z,dx,dy);

  await item('#scale').selectOption('100');
  assert(await item('#x').isDisabled()&&await item('#y').isDisabled());
  assert.equal(await item('#baseline').textContent(),await item('#minimum').textContent());
  await item('#scale').selectOption('140');
  const box=await item('#move').boundingBox();
  await p.mouse.move(box.x+120,box.y+280);await p.mouse.down();
  await p.mouse.move(box.x+156,box.y+216,{steps:4});await p.mouse.up();
  assert(Number(await item('#x').inputValue())<0&&Number(await item('#y').inputValue())>0);
  await click('#auto');
  assert.equal(Number(await item('#scale').inputValue()),z);
  await click('#place');
  await item('#play').click();
  await button('暂停动画').waitFor();
  await p.waitForFunction(()=>Number(document.querySelector('#scrub').value)>=3);
  await item('#play').click();
  await button('播放动画').waitFor();
  assert.match(await item('#score-a').innerText(),/%/);
  await item('#scrub').press('End');
  assert.match(await item('#tick').innerText(),/4,880/);
  await item('#scrub').press('Home');
  assert.equal(await item('#tick').innerText(),'0 ms');
  await p.evaluate(()=>{
    for(const b of document.querySelectorAll('#styles button')) b.click();
    document.querySelectorAll('#papers button')[2].click();
    document.querySelectorAll('#styles button')[2].click();
    document.querySelector('#crop').click();
  });
  await ready();
  assert.equal(await item('#paper-name').textContent(),'月湾');
  assert.equal(await item('#styles [aria-pressed=true]').textContent(),'聚焦');
  await item('#target').selectOption('4.5');await ready();
  await click('#place');
  for(const width of [1440,1120,820,768,390,360,320]){
    await p.setViewportSize({width,height:width>720?920:710});
    for(const id of ['','#explain','#detail']) {
      if(id) await item(id).click();
      const overflow=await p.evaluate(()=>{
        const stage=document.querySelector('dialog[open]')||document.documentElement;
        return stage.scrollWidth-stage.clientWidth;
      });
      assert(overflow<=1,[width,id,overflow].join(' '));
      if(id)await p.keyboard.press('Escape');
      else if(width===390)await shot('mobile');
    }
  }
  const upload=buffer=>item('#file').setInputFiles({name:'river-private.png',mimeType:'image/png',buffer});
  await upload(Buffer.from('bad'));
  await item('#notice').filter({hasText:'图片读取失败'}).waitFor();
  const custom=await sharp({create:{width:1080,height:600,channels:3,background:'#284764'}}).png().toBuffer();
  await upload(custom);
  await item('#paper-name').filter({hasText:'本地图片'}).waitFor();await ready();
  const plain=await raw((await download('#wallpaper')).bytes);
  assert(plain.length===720*1440*4);
  for(let i=0;i<plain.length;i+=4)
    if(plain.readUInt32BE(i)!==0x284764ff)assert.fail('solid color changed at '+i);
  assert.deepEqual(errors,[]);
  console.log(engine,'7 widths, local upload, selection, keyboard, drag and animation passed');
}finally{await browser.close()}
