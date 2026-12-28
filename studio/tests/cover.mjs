import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {launch,engine} from './support.mjs';

const folder=resolve('reports',engine,'covers');
await mkdir(folder,{recursive:true});
const browser=await launch(),errors=[];
const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
page.on('pageerror',err=>errors.push(err.message));
await page.route(/^https?:/,r=>r.abort());

async function fits(selector) {
  const problems=await page.evaluate(async sel=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const visible=[...document.querySelectorAll(sel)].filter(el=>el.offsetWidth);
    const boxes=visible.map(el=>el.getBoundingClientRect());
    const issues=[];
    for(const [i,item] of visible.entries()) {
      const box=boxes[i];
      const id=item.id||item.textContent.trim();
      if(box.right>innerWidth+.1 || box.left<0 || item.scrollWidth>item.clientWidth+1)
        issues.push(['overflow',id]);
      for(let j=0;j<i;j++) {
        const other=boxes[j];
        if(Math.min(other.right,box.right)>Math.max(other.left,box.left)+1 &&
           Math.min(other.bottom,box.bottom)>Math.max(other.top,box.top)+1)
          issues.push(['overlap',id,visible[j].id]);
      }
    }
    if(document.documentElement.scrollWidth>innerWidth) issues.push(['horizontal scroll']);
    if(document.querySelector('#output[open]')?.scrollWidth>document.querySelector('#output').clientWidth)
      issues.push(['dialog scroll']);
    return issues;
  },selector);
  assert.deepEqual(problems,[],JSON.stringify(page.viewportSize()));
}

const dialog='#output button,#fps,#proof,#print-info,#cue-hint,#spec';
try {
  await page.goto(new URL('../build/pixel-motion.html',import.meta.url).href);
  await page.locator('html[data-ready]').waitFor();
  for(const [width,height] of [[320,660],[360,760],[390,844],[439,760],[500,680],[501,672],
    [568,320],[681,500],[768,768],[845,760],[1366,864]]) {
    await page.setViewportSize({width,height});
    await fits('header button,h1');
    await page.locator('#media').click();
    await page.locator('#aligned').click();
    await fits(dialog);
    await page.locator('#uniform').click();
    await page.locator('[data-cue=retry]').press('Space');
    await fits(dialog);
    await page.locator('#output').screenshot({path:resolve(folder,'export-'+width+'.png')});
    await page.locator('#fps').selectOption('15');
    await page.locator('#aligned').press('Enter');
    assert.match(await page.locator('#print-info').innerText(),/3\.520/);
    await page.keyboard.press('Escape');
    await page.locator('#output').waitFor({state:'hidden'});
    assert.equal(await page.locator('#seek').inputValue(),'1100');
  }
  await page.locator('#direct').click();
  await page.locator('#media').click();
  assert.equal(await page.locator('[data-cue]').count(),1);
  await page.locator('[data-cue=success]').click();
  assert.match(await page.locator('#print-info').innerText(),/0\.320/);
  await page.locator('#dismiss').click();
  await page.locator('#custom').click();
  assert.ok(await page.locator('#open-files').isDisabled());
  await page.locator('#media').click();
  assert.ok(await page.locator('#encode').isDisabled());
  assert.ok(await page.locator('#sampling').isHidden());
  assert.ok(await page.locator('#png').isEnabled());
  await page.locator('#dismiss').click();
  await page.locator('#cancel').click();
  assert.deepEqual(errors,[]);
  console.log(engine,'11 layouts, keyboard cover, playhead, direct success and in-progress recording passed');
} finally {await browser.close();}
