// Create new APNGs with the editor, then measure the same four files on
// each engine. Use a normal animation clock for the entire measurement.
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {launch,engine} from './support.mjs';
import {filmEvidence} from './verify-png.mjs';
import '../web/film-archive.js';

const rates=[8,9,14,66],engines=['chromium','firefox','webkit'];
const samples=process.argv.includes('--samples');
const root=resolve(samples?'reports/holds-archive':'reports/holds');
const template=await readFile('build/pixel-motion.html','utf8');
const html=setting=>template.replace(/(<script id="setting"[^>]*>)[^<]*/,(_,tag)=>tag+JSON.stringify(setting));
const name=(d,ext)=>resolve(root,'hold-'+d+'.'+ext);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const viewport={width:1366,height:900};
const render=process.argv.includes('--render');
const browser=await launch();
const errors=[];
await mkdir(root,{recursive:true});

async function open(path) {
  const page=await browser.newPage({acceptDownloads:true,locale:'zh-CN',reducedMotion:'reduce',
    viewport,offline:engine==='chromium'});
  page.setDefaultTimeout(90000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.route(/^https?:/,request=>{errors.push('Unexpected request');return request.abort();});
  await page.goto(pathToFileURL(path).href);
  await page.waitForSelector('html[data-ready]');
  return page;
}

async function download(page,id,dest) {
  const done=page.waitForEvent('download');
  await page.locator('#'+id).click();
  await (await done).saveAs(dest);
  return readFile(dest);
}

function controls(bytes,duration) {
  const info=filmEvidence(bytes).csv;
  assert.equal(info.length,73);
  const ends=info.map(([,start,ms,time,span])=>{
    assert.equal(time,start);
    assert.equal(ms,span);
    return (start+ms)*1000;
  });
  assert.equal(ends.at(-1),4880000);
  assert(ends.includes(1920000));
  assert(ends.includes(1920000+duration*1000));
  return ends;
}

function setting(d) {
  const scene={failure:1150,retry:1920,success:1920+d,horizon:4880,end:4880};
  return {scene,time:1920,view:2,speed:1,loop:true,playing:false,output:{fps:15,aligned:true,columns:1}};
}

async function prepare(d) {
  const config=setting(d);
  const stage=name(d,'editor.html');
  await writeFile(stage,html(config));
  const page=await open(stage);
  await page.locator('#media').click();
  assert.equal(await page.locator('#aligned').getAttribute('aria-pressed'),'true');
  await page.locator('#encode').click();
  await page.locator('#apng').waitFor();
  const file=await download(page,'apng',name(d,'png'));
  await page.close();
  console.log(d,'ms',file.length,'bytes',digest(file));
  await wrap(d,file);
}

async function wrap(d,file) {
  const config=setting(d);
  const ends=controls(file,d);
  const refresh={hz:60,speed:1,initial:0,loop:0,frame:ends.indexOf(1920000)+1,subject:2};
  const output=await MotionFilmArchive.pack(html({...config,refresh}),[new Blob([file])],
    new AbortController().signal,async blob=>Buffer.from(await blob.arrayBuffer()).toString('base64'));
  await writeFile(name(d,'html'),await output.text());
}

async function take(page,batch,d,pass,ends) {
  await page.locator(pass===1?'#refresh-run':'#pb-run').click();
  await page.locator('#pb-csv').waitFor();
  const path=resolve(root,engine+'-'+batch+'-'+d+'-'+pass+'.csv');
  const csv=await download(page,'pb-csv',path);
  const rows=csv.toString().trim().split('\r\n').slice(1).map(row=>row.split(',').map(Number));
  const times=rows.map(r=>r[1]);
  times.push(times.at(-1)+rows.at(-1)[3]);
  assert.equal(times[0],0);
  assert(times.at(-1)>=3000000&&times.at(-2)<3000000);
  const frames=times.slice(0,-1).map(t=>ends.findIndex(end=>end>t)+1);
  const last=ends.findIndex(end=>end>=3000000)+1;
  let hits=0;
  for(const [i,row] of rows.entries()) {
    const t=times[i],hit=t>=1920000&&t<(1920+d)*1000;
    if(hit)hits++;
    assert(times[i+1]>=t);
    const skipped=Math.max(0,(frames[i+1]??last+1)-frames[i]-1);
    assert.deepEqual(row,[i+1,t,t,times[i+1]-t,frames[i],Number(hit),1,0,3000000,1920000,1920000+d*1000,skipped]);
  }
  const shape=await page.locator('#pb-image').evaluate(el=>[el.width,el.height]);
  assert.deepEqual(shape,[600,451]);
  assert.deepEqual(errors,[]);
  console.log(engine,'group',batch,d+'ms',pass,rows.length,'callbacks',hits,'in target');
  return {batch,duration:d,pass,hits,times};
}

async function study() {
  const clips=await Promise.all(rates.map(async duration=>{
    const file=await readFile(samples?'samples/film/round-two/hold-'+duration+'.png':name(duration,'png'));
    if(samples)await wrap(duration,file);
    return {duration,sha256:digest(file),ends:controls(file,duration)};
  }));
  if(samples&&process.argv.includes('--prepare-only')){
    console.log(engine,'ready to play all four archived clips');
    return;
  }
  const report={engine,version:browser.version(),viewport,clips};
  const series=[];
  for(let batch=1;batch<=3;batch++) {
    const shift=engines.indexOf(engine)+batch-1;
    for(const index of [0,1,3,2]) {
      const {duration,ends}=clips[(index+shift)%4];
      const page=await open(name(duration,'html'));
      await page.locator('#refresh[open]').waitFor();
      assert.equal(await page.locator('#refresh-subject').inputValue(),'2');
      for(let pass=1;pass<=4;pass++)series.push(await take(page,batch,duration,pass,ends));
      await page.close();
    }
  }
  assert.equal(series.length,48);
  const body=JSON.stringify(report,null,2).slice(0,-2)+',\n  "series": [\n    '+
    series.map(row=>JSON.stringify(row)).join(',\n    ')+'\n  ]\n}\n';
  await writeFile(resolve(root,engine+'.json'),body);
  for(const d of rates)console.log(engine,d+'ms',series.filter(s=>s.duration===d&&s.hits>0).length,'/ 12');
}

try{
  if(render){
    assert.equal(engine,'chromium');
    for(const d of rates)await prepare(d);
  } else await study();
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
