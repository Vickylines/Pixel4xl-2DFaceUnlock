import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const samples = fileURLToPath(new URL('../../showcase/inspection/samples/',import.meta.url));
const changeDigest = bytes => createHash('sha256').update(bytes).digest('hex');

// Independently compute the change table and a one-byte mask for every pixel
// straight from consecutive full Android screenshots, without using their patches.
export function compareSourceFrames(recording) {
  let prev;
  const masks = [];
  function record(index, pixels) {
    if (index !== masks.length) return;
    const counts = [0,0,0,0];
    const alpha = Buffer.alloc(1360 * 976);
    if (prev) {
      for (let y = 0; y < 976; y++) {
        for (let x = 0; x < 1360; x++) {
          const at = y * 1360 + x, color = at * 4;
          const delta = Math.max(
            Math.abs(pixels[color] - prev[color]),
            Math.abs(pixels[color+1] - prev[color+1]),
            Math.abs(pixels[color+2] - prev[color+2])
          );
          if (delta < 8) continue;
          const style = (y >= 488 ? 2 : 0) + (x >= 680 ? 1 : 0);
          counts[style]++;
          alpha[at] = 255;
          // The 5:3 display of a 680x488 panel crops 35 px at the top and 45 at the bottom.
          assert.ok(y % 488 >= 36 && y % 488 < 442, 'four-up view should contain all movement');
        }
      }
    }
    assert.deepEqual(counts,recording.change[index],'RGB changes in frame ' + index);
    masks.push(changeDigest(alpha));
    prev = pixels;
  }
  return {masks,record};
}

async function maskAt(page, frame) {
  await page.waitForFunction(n => {
    const masks = Array.from(document.querySelectorAll('.difference'));
    return masks.length === 4 && masks.every(mask => mask.dataset.frame === String(n));
  },frame);
  return page.evaluate(async () => {
    const alpha = new Uint8Array(1360 * 976);
    document.querySelectorAll('.difference').forEach((layer,style) => {
      const data = layer.getContext('2d').getImageData(0,0,680,488).data;
      const x = style % 2 * 680, y = Math.floor(style / 2) * 488;
      for (let j = 0; j < 488; j++) {
        for (let i = 0; i < 680; i++) alpha[(y + j) * 1360 + x + i] = data[(j * 680 + i)*4 + 3];
      }
    });
    const digest = await crypto.subtle.digest('SHA-256',alpha);
    return Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('');
  });
}

async function csv(page) {
  const loading = page.waitForEvent('download');
  await page.locator('#save-csv').click();
  const download = await loading;
  const result = await readFile(await download.path(),'utf8');
  await download.delete();
  return result.trim().split(/\r?\n/).map(line => line.split(','));
}

export async function verifyInspection(page,{seek,position,layout},recording,masks) {
  await page.emulateMedia({reducedMotion:'reduce'});
  await seek(27);
  await page.locator('#inspect').click();
  await page.locator('#highlight').click();
  await page.locator('#peak').click();
  const peak = Math.max(...recording.change.map(row => row[0]));
  await position(recording.change.findIndex(row => row[0] === peak));
  const widths = [1440,1150,961,955,835,710,591,590,390,352,320];
  for (const w of widths) await layout(w);
  await layout(1366);
  assert.equal(masks.length,213);
  for (let i=0; i<213; i++) {
    await seek(i);
    assert.equal(await maskAt(page,i),masks[i],'exact highlight mask ' + i);
  }
  const changes = await csv(page);
  assert.equal(changes.length,214);
  for (const [i,row] of recording.change.entries()) {
    assert.deepEqual(changes[i+1].map(Number),[Math.round(i*1000/30),...row]);
  }
  console.log('PASS 852 per-pixel masks, capture boundaries and four-style CSV');
  await page.locator('#timing-tab').click();
  assert.equal(await page.locator('.difference').count(),0);
  for (const w of widths) await layout(w);
  await layout(1366);
  for (let i=0;i<4;i++) {
    const trace = JSON.parse(await readFile(join(samples,i+'.json'),'utf8'));
    const rows = trace.frames, totals = rows.map(row => row[2]).sort((x,y)=>x-y);
    const ms = ns => (ns/1e6).toFixed(2) + ' ms';
    await page.locator('.identity').nth(i).click();
    const stats = await page.locator('#stats dd').allTextContents();
    assert.deepEqual(stats.slice(0,3),[ms(totals[Math.ceil(.5*rows.length)-1]),
      ms(totals[Math.ceil(.95*rows.length)-1]),ms(totals.at(-1))]);
    const exported = await csv(page);
    assert.equal(exported.length,rows.length+1);
    for (const [n,row] of rows.entries()) {
      const nearest = recording.change.reduce((best,_,at) =>
        Math.abs(Math.round(at*1000/30)-row[0]) < Math.abs(Math.round(best*1000/30)-row[0]) ? at : best,0);
      const expected = [...row,Math.round(nearest*1000/30),recording.change[nearest][i],Number(row[2] >= row[3])];
      assert.deepEqual(exported[n+1].map(Number),expected,'sample '+i+' row '+n);
    }
  }
  console.log('PASS native trace samples, nearest capture, percentiles, timings and CSV');
  await verifyImports(page,position);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#inspection').isVisible(),false);
  assert.equal(await page.locator('.difference').count(),0);
  await page.locator('#all').click();
}

async function verifyImports(page,position) {
  const source = JSON.parse(await readFile(join(samples,'2.json'),'utf8'));
  const trace = {...source, api:29, drawings:7, droppedReports:2, frames:[
    [0,0,1000000,-1,500000,-1],[14,14000000,1500000,-1,750000,-1],
    [64,64000000,2100000,-1,800000,-1],[64,71000000,2000000,-1,-1,-1],
    [7100,7100000000,1700000,-1,900000,-1]]};
  const payload = (value, name = 'sample.json') => ({
    name, mimeType:'application/json', buffer:Buffer.from(JSON.stringify(value))
  });
  const files = page.locator('#files');
  await files.setInputFiles([payload(trace),payload({...trace,api:30},'second.json')]);
  await page.waitForFunction(()=>document.querySelectorAll('.track').length === 2);
  const plot = page.locator('.plot input').first();
  await plot.press('Home');
  await position(0);
  await plot.press('ArrowRight');
  await position(0);
  assert.match(await page.locator('#coordinate').innerText(),/0\.014 s.*0\.000 s/);
  await page.locator('#peak').click();
  await position(2);
  assert.match(await page.locator('#metric').innerText(),/2\.10 ms/);
  await page.locator('#later').click();
  assert.match(await page.locator('#metric').innerText(),/2\.00 ms/);
  await page.locator('.identity').nth(1).click();
  assert.match(await page.locator('#metric').innerText(),/2\.10 ms/);
  await page.locator('.identity').first().click();
  assert.match(await page.locator('#metric').innerText(),/2\.00 ms/);
  await plot.press('End');
  await position(212);
  assert.match(await page.locator('#coordinate').innerText(),/7\.100 s.*7\.067 s/);
  assert.match(await page.locator('#dataset').innerText(),/7 次绘制中匹配 5 帧，系统丢弃 2 份/);
  assert.deepEqual((await page.locator('#stats dd').allTextContents()).slice(-2),['—','—']);
  assert.equal((await csv(page))[1].at(-1),'');
  const other={...trace,style:6,frames:[[0,0,1000000,-1,500000,-1],[100,14,3000000,-1,750000,-1]]};
  const group={format:'motion-comparison',version:1,selectedRecord:2,referenceRecord:1,
    referenceFrame:4,records:[trace,other]};
  await files.setInputFiles(payload(group));
  await page.waitForFunction(()=>document.querySelector('#run-detail').textContent.includes('晚 36 ms'));
  await position(3);
  assert.match(await page.locator('#metric').innerText(),/3\.00 ms/);
  await page.locator('.identity').first().click();
  await position(2);
  assert.match(await page.locator('#metric').innerText(),/2\.00 ms/);
  await files.setInputFiles(payload({...group,referenceFrame:6}));
  await page.waitForFunction(()=>document.querySelector('#drop-status').textContent.includes('基准记录'));
  await files.setInputFiles([payload({version:8})]);
  await page.waitForFunction(()=>document.querySelector('#drop-status').textContent.includes('帧记录'));
  assert.equal(await page.locator('.track').count(),2,'previous runs retained');
  await files.setInputFiles(Array.from({length:9},(_,i)=>payload(trace,'file-'+i+'.json')));
  await page.waitForFunction(()=>document.querySelector('#drop-status').textContent.includes('最多'));
  await page.locator('#restore').click();
  assert.equal(await page.locator('.track').count(),4);
  await page.locator('#pair').click();
  await page.evaluate(value => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([JSON.stringify(value)],'file.json',{type:'application/json'}));
    document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));
  },trace);
  await page.waitForFunction(()=>document.querySelectorAll('.track').length === 1);
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.card')).some(
    card=>!card.hidden && card.dataset.style === '2'));
  await page.locator('#restore').click();
  console.log('PASS API 29, duplicate times, repeated styles, keyboard, rejected batches, dropped JSON and sample reset');
}
