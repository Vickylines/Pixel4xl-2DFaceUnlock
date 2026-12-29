import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {engine,launch} from './support.mjs';
import {reference,checkCSV} from './film-reference.mjs';

const directory=resolve('reports',engine,'film','comparison');
await mkdir(directory,{recursive:true});
const browser=await launch(),errors=[];
const page=await browser.newPage({viewport:{width:1366,height:900},offline:engine==='chromium',
  reducedMotion:'reduce',locale:'zh-CN',acceptDownloads:true});
const q=id=>page.locator('#'+id);
page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:/,route=>{errors.push(route.request().url().slice(0,80));route.abort();});

const file=(buffer,name='review.png')=>({name,mimeType:'image/png',buffer});
const gallery=page.locator('.diff-gallery[aria-busy="false"][data-pair]');
async function open() {
  await page.goto(pathToFileURL(resolve('build/pixel-motion-sampling.html')).href);
  await page.locator('html[data-ready=true]').waitFor();
}
async function take(id,name) {
  const pending=page.waitForEvent('download');
  await q(id).click();
  const path=resolve(directory,name);
  await (await pending).saveAs(path);
  return readFile(path);
}
async function loaded() {
  await page.waitForFunction(()=>!document.getElementById('diff-error').hidden ||
    document.querySelector('#diff-report:not([hidden]) .diff-gallery[aria-busy=false][data-pair]'),null,{timeout:150000});
  assert.ok(await q('diff-error').isHidden(),await q('diff-error').textContent());
}
async function exportA(tag) {
  await q('media').click();
  await q('encode').click();
  await q('apng').waitFor({timeout:150000});
  const a=await take('apng',tag+'-a.png');
  await q('film-check').click();
  await q('film-compare').click();
  await loaded();
  assert.match(await q('diff-origin').innerText(),/重新采样/);
  const b=await take('diff-download',tag+'-b.png');
  const pair=reference(a,b);
  const [s,t]=pair.settings;
  assert.deepEqual(t,{...s,aligned:!s.aligned});
  return {a,b,...pair};
}

// Read what was painted, including every selected artwork and both colours
// of the mask. Use the same assertions on the PNG card after saving it.
async function visible(row,card) {
  await gallery.waitFor();
  assert.equal(await gallery.getAttribute('data-pair'),row.pair);
  const result=await page.evaluate(async ({bytes,count,small})=>{
    const views=['a','b','map'].map(id=>document.getElementById('diff-'+id));
    const {width,height}=views[0],scale=width<400?2:1;
    let image;
    if(bytes) {
      const img=new Image();
      img.src='data:image/png;base64,'+bytes;
      await img.decode();
      const surface=document.createElement('canvas');
      surface.width=img.naturalWidth;
      surface.height=img.naturalHeight;
      image=surface.getContext('2d');
      image.drawImage(img,0,0);
    }
    const w=small?280:560,h=small?206:316,panels=[];
    for(let i=0;i<count;i++) {
      const x=(i%2)*(w+4),y=Math.floor(i/2)*(h+4);
      const region=k=>{
        if(!image) return views[k].getContext('2d').getImageData(x,y,w,h).data;
        const data=image.getImageData(38+k*(width*scale+20)+x*scale,186+y*scale,w*scale,h*scale).data;
        if(scale===1) return data;
        const copy=new Uint8Array(w*h*4);
        for(let p=0;p<w*h;p++) {
          const offset=(Math.floor(p/w)*w*4+(p%w)*2)*4;
          copy.set(data.subarray(offset,offset+4),p*4);
        }
        return copy;
      };
      const hashes=[];
      for(const k of [0,1]) {
        const hash=await crypto.subtle.digest('SHA-256',region(k));
        hashes.push(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''));
      }
      const mask=region(2);
      let changed=0,strong=0;
      for(let p=0;p<mask.length;p+=4) {
        if(mask[p]===116 && mask[p+1]===224 && mask[p+2]===210) changed++;
        if(mask[p]===255 && mask[p+1]===183 && mask[p+2]===106) {strong++;changed++;}
      }
      panels.push({hashes,changed,strong});
    }
    return panels;
  },{bytes:card?.toString('base64'),count:row.panels.length,small:row.data[17]!==176960});
  assert.deepEqual(result,row.panels,(card?'card':'screen')+' at '+row.from+' ms');
}
async function layout(width,height,save) {
  await page.setViewportSize({width,height});
  await q('film-diff').evaluate(el=>{el.scrollTop=0;});
  const clipped=await q('film-diff').evaluate(root=>[root,...root.querySelectorAll('div,p,figure,figcaption,button,span,select')]
    .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1)
    .map(el=>[el.id||el.className,el.scrollWidth,el.clientWidth]));
  assert.deepEqual(clipped,[],width+' × '+height);
  if(save) {
    await page.mouse.move(0,0);
    await page.screenshot({path:resolve(directory,save+'-'+width+'.png')});
  }
}
async function seek(points) {
  await q('diff-seek').evaluate((element,times)=>{
    for(const t of times) {
      element.value=t;
      element.dispatchEvent(new Event('input'));
    }
  },points);
}
const rowAt=(rows,t)=>rows.find(row=>row.from<=t && t<row.until);
const peak=rows=>rows.reduce((best,row)=>row.changed>best.changed?row:best);
async function sample() {
  await open();
  const {a,b,report,settings}=await exportA('single');
  assert.equal(settings[0].columns,1);
  const rows=report(0);
  assert.equal(rows.length,144);
  assert.ok(await q('diff-panel').isHidden());
  await visible(rowAt(rows,1920));
  assert.match(await q('diff-note').innerText(),/重试.*1920–1928.*A 取自「可上滑」/);
  checkCSV(await take('diff-csv','single.csv'),rows);
  await q('diff-peak').click();
  assert.equal(await q('diff-time').innerText(),peak(rows).from+' ms');
  await visible(peak(rows));
  await page.locator('#diff-events [data-cue=success]').click();
  const success=rowAt(rows,1928);
  await visible(success,await take('diff-png','success.png'));
  await q('diff-zoom').click();
  assert.equal(await q('diff-seek').getAttribute('min'),'1808');
  assert.equal(await q('diff-seek').getAttribute('max'),'2047');
  await q('diff-seek').press('ArrowLeft');
  assert.equal(await q('diff-time').innerText(),'1927 ms');
  await visible(rowAt(rows,1927));
  await q('diff-next').click();
  assert.equal(await q('diff-time').innerText(),'1928 ms');
  for(const size of [[1366,900],[1024,768],[851,600],[780,640],[681,672],[680,570],[544,720],[390,844],[320,520]])
    await layout(...size,[1366,390].includes(size[0])?'success':null);
  await layout(1366,900);
  await q('diff-zoom').click();
  await q('diff-peak').press('Home');
  assert.ok(await q('diff-prev').isDisabled());
  await visible(rows[0]);
  await q('diff-peak').press('End');
  assert.ok(await q('diff-next').isDisabled());
  await visible(rows.at(-1));
  for(const row of rows.filter((_,i)=>i%11===0)) {
    await seek([...Array.from({length:72},(_,i)=>(i*1571)%4880),row.from]);
    await visible(row);
  }
  const checkpoint=Number(await q('diff-seek').inputValue());
  const chosen=rowAt(rows,checkpoint);
  await q('diff-exit').click();
  assert.ok(await q('film-bench').isVisible());
  await page.locator('#film-screen[data-frame="'+chosen.data[5]+'"][aria-busy=false]').waitFor();
  assert.equal(await q('film-compare').innerText(),'继续对照');
  await page.evaluate(()=>{
    const compare=document.getElementById('film-compare');
    compare.click();
    document.getElementById('diff-stop').click();
    compare.click();
  });
  await loaded();
  await visible(chosen);
  assert.equal(Number(await q('diff-seek').inputValue()),checkpoint);
  await page.keyboard.press('Escape');
  await q('film-diff').waitFor({state:'hidden'});
  await q('film-exit').click();
  await q('dismiss').click();
  return {a,b,rows};
}

async function compareFiles({a,b,rows}) {
  const before=await q('counter').innerText();
  await q('trace-files').setInputFiles([file(a,'A.png'),file(b,'B.png')]);
  await loaded();
  assert.match(await q('diff-origin').innerText(),/本地文件/);
  await visible(rowAt(rows,1920));
  checkCSV(await take('diff-csv','two-originals.csv'),rows);
  const damaged=Buffer.from(b);
  damaged[damaged.indexOf('fdAT')+12]^=1;
  await q('diff-file').setInputFiles(file(damaged));
  await q('diff-error').filter({hasText:/校验失败/}).waitFor();
  await visible(rowAt(rows,1920));
  assert.equal((await take('diff-download','retained.png')).equals(b),true);

  // Cancel between dispatch and the first async read. Restore the previous
  // comparison, and ignore any pending load if a new one wins the race.
  await page.evaluate(()=>{
    const input=document.getElementById('diff-file'),transfer=new DataTransfer();
    transfer.items.add(new File(['discarded'],'cancel.png',{type:'image/png'}));
    input.files=transfer.files;
    input.dispatchEvent(new Event('change'));
    document.getElementById('diff-stop').click();
  });
  await visible(rowAt(rows,1920));
  await q('diff-file').setInputFiles(file(a));
  await loaded();
  assert.ok(await q('diff-peak').isDisabled());
  assert.match(await q('diff-aggregate').innerText(),/全段差异 0 ms/);
  const same=reference(a,a).report(0);
  await visible(rowAt(same,1920));
  checkCSV(await take('diff-csv','same.csv'),same);
  await q('diff-exit').click();
  await q('film-exit').click();
  assert.equal(await q('counter').innerText(),before);
  assert.ok(await q('recover-edit').isHidden());

  await q('rate').locator('select').selectOption('2');
  await q('media').click();
  await q('fps').selectOption('30');
  await q('aligned').click();
  await q('encode').click();
  await q('apng').waitFor({timeout:150000});
  const fast=await take('apng','fast.png');
  await q('dismiss').click();
  await q('trace-files').setInputFiles([file(a,'A.png'),file(fast,'fast.png')]);
  await loaded();
  const mixed=reference(a,fast).report(0);
  assert.match(await q('diff-subtitle').innerText(),/A 0.5 倍速，B 2 倍速/);
  assert.match(await q('diff-b-name').innerText(),/30 fps/);
  checkCSV(await take('diff-csv','mixed.csv'),mixed);
  await visible(rowAt(mixed,1920));
  await q('diff-exit').click();
  await q('film-exit').click();
  return same.length+mixed.length+rows.length;
}

async function grid(columns,single) {
  await page.setViewportSize(columns===2?{width:390,height:844}:{width:1480,height:900});
  await open();
  await q('all').click();
  const tag='grid-'+columns,{settings,report}=await exportA(tag);
  assert.equal(settings[0].columns,columns);
  assert.equal(await q('diff-panel').inputValue(),'-1');
  let checked=0;
  for(const k of [-1,0,1,2,3]) {
    const rows=report(k);
    if(k>=0) await q('diff-panel').selectOption(String(k));
    await q('diff-peak').click();
    const point=peak(rows);
    assert.equal(await q('diff-time').innerText(),point.from+' ms');
    await visible(point);
    checkCSV(await take('diff-csv',tag+'-'+k+'.csv'),rows);
    checked+=rows.length;
    if(k===-1||k===2) await visible(point,await take('diff-png',tag+'-'+k+'.png'));
    if(k===-1) {
      await layout(320,600,tag);
      await layout(1380,920,tag);
    }
  }
  await q('diff-file').setInputFiles(file(single.b));
  await q('diff-error').filter({hasText:/样式和列数/}).waitFor();
  await visible(peak(report(3)));
  await q('diff-exit').click();
  await q('film-exit').click();
  await q('dismiss').click();
  return checked;
}

try {
  const single=await sample();
  let intervals=single.rows.length;
  console.log(engine,'matched',intervals,'single-style intervals and saved card');
  intervals+=await compareFiles(single);
  for(const columns of [2,4]) intervals+=await grid(columns,single);
  assert.deepEqual(errors,[]);
  console.log(engine,'matched',intervals,'CSV rows across 3 layouts, 4 styles, 2 frame rates and 2 speeds');
} catch(error) {
  await page.screenshot({path:resolve(directory,'failure.png')});
  throw error;
} finally {
  await browser.close();
}
