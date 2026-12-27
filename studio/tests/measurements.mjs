import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

export async function measurements(page,path) {
  const download=page.waitForEvent('download');
  await page.locator('#metrics-csv').click();
  const file=await download;
  await file.saveAs(path);
  assert.equal(await file.failure(),null);
  const [header,...records]=(await readFile(path,'utf8')).trim().split(/\r?\n/);
  const keys=header.split(',');
  assert.deepEqual(keys.slice(0,8),['styleId','sample','positionMs','offsetNs','totalNs','deadlineNs','drawNs','gpuNs']);
  assert.deepEqual(keys.slice(-4),['intersection','union','iou','mae']);
  if(keys.length>12)
    assert.deepEqual(keys.slice(8,12),['previous_intersection','previous_union','previous_iou','previous_mae']);
  const values=records.map(line=>line.split(',').map(Number));
  assert.ok(values.every(row=>row.length===keys.length && row.every(Number.isFinite)));
  return values;
}

export function verifyScores(data,set) {
  const expected=[];
  const scores=row=>[row.overlap,row.union,row.overlap/row.union,row.error/(4*row.union)];
  for(const [i,group] of set.results.entries()) {
    const old=set.previous?.[i];
    for(const [j,frame] of group.trace.frames.entries()) {
      const row=[group.id,j+1,...frame];
      if(old) row.push(...scores(old.rows[j]));
      row.push(...scores(group.rows[j]));
      expected.push(row);
    }
  }
  assert.equal(data.length,expected.length);
  for(const [i,row] of expected.entries()) assert.deepEqual(data[i],row,'frame '+(i+1));
}
