import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function testAlignment(kit) {
  const {open,read,file,save,fit,expectFrame,importBatch,reject,out,built,check}=kit;
  const focus=built[2],island=built[1];
  const p=await open();
  const $=id=>p.locator('#'+id);
  const switchTo=style=>$('pick-trace').selectOption(String(style));
  await $('device').click();
  await $('read-examples').click();
  await switchTo(2);
  await $('frame-chart').press('Home');
  for(let i=0;i<10;i++) await $('frame-chart').press('PageUp');
  for(let i=0;i<3;i++) await $('frame-chart').press('ArrowRight');
  await expectFrame(p,focus,103);
  const anchor=await $('artworks button:visible canvas').evaluate(c=>c.toDataURL());
  const mark=await $('status').textContent();
  assert.equal(mark,'识别失败');
  for(const style of [1,0,3,2]) {
    await switchTo(style);
    const t=built[style],at=t.positions.reduce((n,x,i)=>Math.abs(x-1715)<Math.abs(t.positions[n]-1715)?i:n,0);
    await expectFrame(p,t,style===2?103:at);
    if(style===1) assert.equal(await $('sample-skew').textContent(),'当前晚 168 ms');
  }
  assert.equal(await $('status').textContent(),mark);
  assert.equal(await $('artworks button:visible canvas').evaluate(c=>c.toDataURL()),anchor);
  assert.ok(await $('aligned-frames').isHidden());
  check('return to focus frame 104 with the same pixels, caption and cost after a 168 ms gap');

  await $('frame-chart').press('End');
  await $('max-gap').click();
  await expectFrame(p,island,82);
  assert.equal(await $('align-plates').locator('figure').count(),3);
  assert.deepEqual(await $('align-plates').locator('b').allTextContents(),[
    '1.715 s　失败反馈中','1.715 s　失败反馈中','1.883 s　可上滑重试'
  ]);
  assert.match(await $('align-foot').textContent(),/1\.800\s+s/);
  assert.ok(await $('align-title').evaluate(el=>el===document.activeElement));
  assert.equal(await $('align-plates').locator('canvas').evaluateAll(canvases=>
    new Set(canvases.map(c=>c.toDataURL())).size),3);
  const image=await readFile(await save(p,'#save-alignment','gap.png'));
  assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[1600,900]);
  const group=await read(await save(p,'#save-comparison','group.json'));
  assert.deepEqual(group,MotionData.comparisonOf(built,island,new MotionTrace.FramePoint(focus,103)));
  assert.deepEqual(await read('build/retry-comparison.json'),group);
  assert.deepEqual(await read('build/retry-scene.json'),MotionData.documentFor(focus.scene,2));
  const html=await save(p,'#save','gap.html');
  const reopened=await open(html);
  await expectFrame(reopened,island,82);
  await reopened.locator('#pick-budget').selectOption('90');
  assert.equal(await reopened.locator('#sample-skew').textContent(),'当前晚 168 ms');
  await reopened.locator('#back-to-reference').click();
  await expectFrame(reopened,focus,103);
  await reopened.close();
  check('find largest skew, show the gesture boundary and reopen offline without changing the reference');
  for(const width of [1440,1010,850,768,517,439,390,360,320]) {
    await fit(p,width,width>=768?970:796);
    if(width===390 || width===1440) {
      await $('show-alignment').click();
      await p.screenshot({path:resolve(out,'gap-'+width+'.png')});
    }
  }
  await p.close();

  for(const width of [1360,390,320]) {
    const shared=await open(resolve('build/pixel-motion-alignment.html'),width,900);
    await expectFrame(shared,island,82);
    assert.match(await shared.locator('#reference-name').textContent(),/聚焦.*104.*1\.715/);
    assert.match(await shared.locator('#pick-trace option:checked').textContent(),/灵动岛/);
    await fit(shared,width,900);
    const hero=shared.locator('main>#aligned-frames');
    assert.ok(await hero.isVisible());
    const where=await hero.boundingBox();
    assert.ok(where.y<180 && where.y>0);
    await shared.screenshot({path:resolve(out,'share-'+width+'.png')});
    await shared.locator('#go-reference').click();
    await expectFrame(shared,focus,103);
    assert.match(await shared.locator('#pick-trace option:checked').textContent(),/聚焦/);
    assert.equal(await shared.locator('#device-stamp').textContent(),'1.715 s');
    assert.ok(await shared.locator('#aligned-frames').isHidden());
    assert.equal(await shared.locator('main>#aligned-frames').count(),0);
    await shared.locator('#device').click();
    assert.ok(await shared.locator('.desk').isVisible());
    await shared.close();
  }
  check('share the comparison first and return to the reference and editor at three widths');

  const q=await open();
  // A pre-existing reference changes the on-screen ordinals after deduplication.
  await importBatch(q,[file(group.records[2])],1,0);
  await importBatch(q,[file(group)],4,2);
  await expectFrame(q,island,82);
  await reject(q,[file({...group,referenceFrame:900})],'基准记录');
  await expectFrame(q,island,82);
  await q.locator('#back-to-reference').click();
  await expectFrame(q,focus,103);
  await q.locator('#pick-trace').selectOption('2');
  await q.locator('#newer').click();
  assert.equal(await q.locator('#back-to-reference').isHidden(),true);
  await expectFrame(q,island,83);
  await q.close();
  check('import, deduplicate, reject invalid groups atomically and choose a new reference');
}

export async function verifyAndroidExport(kit,filename) {
  const {open,read,file,save,expectFrame,importBatch,check}=kit;
  const raw=await read(filename);
  const data=await MotionData.open([new Blob([JSON.stringify(raw)])],650);
  const p=await open();
  await importBatch(p,[file(raw)],data.traces.length,data.selection);
  const t=data.traces[data.selection];
  await expectFrame(p,t,data.point.match(t));
  const saved=await read(await save(p,'#save-comparison','android-group.json'));
  assert.deepEqual(saved,raw);
  await p.locator('#back-to-reference').click();
  await expectFrame(p,data.point.source,data.point.index);
  await p.close();
  check('Android comparison reopens at the right frame and round-trips every value');
}
