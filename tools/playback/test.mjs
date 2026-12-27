import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium, webkit} from 'playwright';
import sharp from 'sharp';
import {compareSourceFrames,verifyInspection} from './verify-inspection.mjs';

const input = resolve(process.argv[2] || '../../showcase/build/motion.html');
const reference = resolve(process.argv[3] || '../../showcase/build/motion-frames');
const browser = process.env.ENGINE === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
const page = await browser.newPage({viewport:{width:1440,height:940}, locale:'zh-CN'});
const issues = [];
page.setDefaultTimeout(20000);
page.on('pageerror', error => issues.push(error.stack || error.message));
page.on('console', entry => { if (entry.type() === 'error') issues.push(entry.text()); });
await page.route(/^https?:/, route => {
  issues.push(route.request().url());
  return route.abort();
});
const press = name => page.getByRole('button',{name,exact:true}).click();
const position = index => page.waitForFunction(frame =>
  document.querySelector('#stages').dataset.frame === String(frame), index);
const seek = async index => {
  await page.locator('#position').evaluate((slider,n) => {
    slider.value = String(n);
    slider.dispatchEvent(new Event('input'));
  }, index);
  await position(index);
};
async function layout(width) {
  await page.setViewportSize({width, height:900});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'Page should fit at width ' + width);
}

// Reassemble all four full-resolution canvases, independent of CSS scaling.
let source;
async function checkPixels(index) {
  const actual = await page.evaluate(async () => {
    const surface = document.createElement('canvas');
    surface.width = 1360;
    surface.height = 976;
    const ctx = surface.getContext('2d', {alpha:false, willReadFrequently:true});
    document.querySelectorAll('.card canvas').forEach((cell,i) =>
      ctx.drawImage(cell, i % 2 * 680, Math.floor(i / 2) * 488));
    const bytes = ctx.getImageData(0,0,surface.width,surface.height).data;
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
  });
  const pixels = await sharp(join(reference,'frame-' + index + '.png')).ensureAlpha().raw().toBuffer();
  source.record(index,pixels);
  assert.equal(actual, createHash('sha256').update(pixels).digest('hex'), 'Frame ' + index);
}

async function compare() {
  await page.goto(pathToFileURL(input).href);
  await position(27);
  const recording = await page.evaluate(() => ({change:data.change,threshold:data.threshold}));
  assert.equal(recording.threshold,8);
  source = compareSourceFrames(recording);
  assert.equal(await page.locator('.card:visible').count(), 2);
  for (const width of [1440,1080,868,667,590,440,390,350,320]) await layout(width);
  await layout(1080);
  await page.getByLabel('左侧样式').selectOption('1');
  await page.waitForFunction(() => document.querySelector('.card').dataset.style === '1');
  assert.equal(await page.getByLabel('右侧样式').inputValue(), '0');
  await page.getByLabel('右侧样式').selectOption('3');
  await press('失败');
  await position(93);
  assert.equal(await page.locator('#state').textContent(), '上滑重试');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.surface').first().click();
  await position(135);
  await press('上一帧');
  await position(134);
  await press('下一帧');
  await position(135);
  await page.keyboard.press('ArrowRight');
  await position(136);

  await press('四款同看');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.card')).every(
    (card,i) => card.dataset.style === String(i)));
  assert.equal(await page.locator('.card:visible').count(), 4);
  await layout(320);
  await layout(1080);
  for (let i = 0; i < 213; i++) {
    await seek(i);
    await checkPixels(i);
  }
  await page.locator('#position').evaluate(slider => {
    for (let i = 0; i < 200; i++) {
      slider.value = String(i * 73 % 213);
      slider.dispatchEvent(new Event('input'));
    }
  });
  const target = 199 * 73 % 213;
  await position(target);
  await checkPixels(target);
  console.log('PASS 213 frames, 852 panels, rapid seeks, style swaps and nine display widths');
  await verifyInspection(page,{seek,position,layout},recording,source.masks);
}

async function playback() {
  const resumed = await page.evaluate(() => {
    const schedule = window.requestAnimationFrame;
    let tick;
    window.requestAnimationFrame = callback => { tick = callback; return 0; };
    try {
      return [0,1,123].map(from => {
        play(from);
        tick(start - 16);
        const first = frame;
        tick(start + 100);
        stop();
        return [first, frame];
      });
    } finally { window.requestAnimationFrame = schedule; }
  });
  assert.deepEqual(resumed, [[0,3],[1,4],[123,126]]);
  await seek(212);
  assert.ok(await page.locator('#next').isDisabled());
  await page.emulateMedia({reducedMotion:'no-preference'});
  await press('双款对比');
  await page.waitForFunction(() => document.querySelectorAll('.card')[1].dataset.style === '3');
  await press('重播');
  const firstPart = () => page.waitForFunction(() => Number(document.querySelector('#stages').dataset.frame) < 60);
  await firstPart();
  await press('暂停');
  await page.locator('#rate').selectOption('0.25');
  await seek(50);
  await press('播放');
  await page.waitForFunction(() => Number(document.querySelector('#stages').dataset.frame) > 52);
  await press('暂停');
  await page.locator('#rate').selectOption('1');
  await seek(210);
  await press('循环播放');
  await press('播放');
  await firstPart();
  await press('暂停');
  await press('循环播放');
  await press('失败');
  await position(93);
  const box = await page.locator('.surface').first().boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x, y - 80, {steps:4});
  await page.mouse.up();
  await page.waitForFunction(() => Number(document.querySelector('#stages').dataset.frame) >= 106);
  await position(212);
  await page.getByRole('button',{name:'重播', exact:true}).waitFor();
  assert.deepEqual(issues, []);
  console.log('PASS playback, speed, loop, keyboard, taps, swipe retry, reduced motion and offline operation');
}

try {
  await compare();
  await playback();
} finally {
  await browser.close();
}
