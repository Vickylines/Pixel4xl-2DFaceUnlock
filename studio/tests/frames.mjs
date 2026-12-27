import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {source} from '../code.mjs';
import {readSheet} from '../inspection/sheet.mjs';
import {loadArt} from './support.mjs';

export async function rendererPage(browser,layout,directory) {
  const page=await loadArt(browser,directory);
  for(const script of ['web/pixels.js','web/raster.js','tests/capture-sheets.js'])
    await page.addScriptTag({content:await source(script)});
  assert.deepEqual(await page.evaluate(()=>[MotionPixels.width,MotionPixels.height]),[layout.width,layout.height]);
  const ready=await page.evaluate(()=>art.readyAfter());
  return {page,ready};
}

// Keep a single Android sheet and one batch of browser pixels in flight.
export async function* framePairs(page,root,layout,trace) {
  const batch=layout.columns*layout.rows;
  const {style,scene}=trace;
  for(let base=0;base<trace.frames.length;base+=batch) {
    const frames=trace.frames.slice(base,base+batch);
    const [native,samples]=await Promise.all([readSheet(root,layout,style,base/batch),
      page.evaluate(input=>drawSamples(input),{scene,style,frames,base})]);
    assert.equal(samples.length,frames.length);
    for(const [i,sample] of samples.entries()) {
      const a=native(i),b=inflateSync(Buffer.from(sample,'base64'));
      assert.equal(b.length,a.length);
      yield {index:base+i,android:a,browser:b};
    }
  }
}
