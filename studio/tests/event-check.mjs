import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

async function checkLayout(page,width,height) {
  await page.setViewportSize({width,height});
  const result=await page.evaluate(async()=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const box=document.querySelector('#event-check');
    const wrong=[box,...box.querySelectorAll('.event-body,.event-head,.event-actions,button,select')]
      .filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.outerHTML.slice(0,42));
    for(const el of box.querySelectorAll('.event-actions button,#event-close')) {
      const rect=el.getBoundingClientRect();
      if(!el.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2))) wrong.push(el.id);
    }
    return wrong;
  });
  assert.deepEqual(result,[],width+'×'+height+' '+JSON.stringify(result));
}

export async function testEventCheck(kit) {
  const {open,save,out,expectFrame,built,check,file,importBatch}=kit;
  const p=await open();
  const q=selector=>p.locator(selector);
  const click=id=>q('#'+id).click();
  await click('device');
  await click('read-examples');
  await q('#pick-trace').selectOption('2');
  await click('event-open');
  const rows=q('#event-rows button');
  assert.equal(await rows.count(),6);
  assert.match(await q('#event-window').innerText(),/1\.920 s 至 3\.100 s/);
  await q('[data-event=ready]').click();
  await rows.nth(1).click();
  assert.match(await q('#event-description').innerText(),/1883 ms.*83 ms/);
  assert.equal(await rows.nth(1).locator('i.hit').count(),1);
  assert.equal(await rows.nth(1).locator('i.during').count(),1);
  assert.match(await q('#event-coverage').textContent(),/4 份记录中有 4 份/);
  await q('#event-fps').selectOption('30');
  assert.equal(await rows.nth(1).getAttribute('aria-pressed'),'true');
  for(const [w,h] of [[1440,960],[910,630],[680,520],[390,844],[320,620],[785,363]]) {
    await checkLayout(p,w,h);
    if([1440,390].includes(w)) await p.screenshot({path:resolve(out,'events-'+w+'.png')});
  }
  const csv=await readFile(await save(p,'#event-csv','events.csv'),'utf8');
  const lines=csv.trim().split('\r\n');
  assert.equal(lines.length,25);
  assert.ok(lines[8].includes('ready,1800,1920,sampled,2,83,1883,83,82,1533'));
  assert.ok(lines[12].includes('aligned,,,,30'));
  const report=await save(p,'#event-save','events.html');
  await p.keyboard.press('Escape');
  await q('#event-check').waitFor({state:'hidden'});
  assert.equal(await q('#pick-trace').inputValue(),'2');
  await p.close();

  const r=await open(report,390,844);
  const event=id=>r.locator('#event-'+id);
  await event('check').waitFor();
  assert.equal(await event('fps').inputValue(),'30');
  assert.equal(await r.locator('[data-event=ready]').getAttribute('aria-pressed'),'true');
  assert.equal(await r.locator('#event-rows button').nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await readFile(await save(r,'#event-csv','events-reopened.csv'),'utf8'),csv);
  await r.getByRole('button',{name:'首帧 1883 ms'}).click();
  await expectFrame(r,built[1],82);
  await event('open').click();
  await r.locator('[data-event=ready]').click();
  await r.getByRole('button',{name:'区间前 1533 ms'}).click();
  await expectFrame(r,built[1],81);
  await r.close();
  check('event sampling restores its report, CSV and exact frames on either side of a 350 ms gap');

  const short={...MotionData.documentOf(built[2]),horizonMs:4880,successMs:1928};
  const a=await open();
  const synthetic=times=>({...short,drawings:times.length,droppedReports:0,
    frames:times.map((at,i)=>[at,i*16666667,1200000,16666667,515000,93000])});
  await importBatch(a,[file(synthetic([0,1919,1928,3200])),file(synthetic([0,1922,1922,1928]))],2,0);
  await a.locator('#event-open').click();
  assert.match(await a.locator('#event-window').innerText(),/共 8 ms/);
  assert.match(await a.locator('#event-coverage').innerText(),/2 份记录中有 1 份/);
  const tracks=a.locator('#event-rows button');
  assert.match(await tracks.nth(0).innerText(),/跨过区间/);
  assert.match(await tracks.nth(1).innerText(),/\+2 ms/);
  assert.match(await tracks.nth(1).innerText(),/2 帧/);
  assert.match(await tracks.nth(2).innerText(),/跨过区间/);
  assert.match(await tracks.nth(3).innerText(),/起点命中/);
  await tracks.nth(3).click();
  await a.locator('#event-jumps button').click();
  await a.locator('#output').waitFor();
  assert.equal(await a.locator('#fps').inputValue(),'15');
  assert.equal(await a.locator('#aligned').getAttribute('aria-pressed'),'true');
  assert.ok(await a.locator('[data-cue=retry]').isEnabled());
  assert.deepEqual(await a.evaluate(()=>[...document.querySelectorAll('[data-cue]')].slice(-2)
    .map(node=>node.textContent.match(/第 (\d+) 帧/)?.[1])),['30','31']);
  await a.close();
  check('the missing and repeated 8 ms states agree with the 15 fps aligned export controls');
}
