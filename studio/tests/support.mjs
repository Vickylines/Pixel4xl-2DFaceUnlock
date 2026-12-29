import {createRequire} from 'node:module';
import {renderer,hints} from '../code.mjs';

const require=createRequire(new URL('../../tools/playback/package.json',import.meta.url));
const {chromium,webkit,firefox}=require('playwright');
export const engine=process.env.ENGINE || 'chromium';

export function launch() {
  if(engine==='firefox') return firefox.launch();
  return engine==='webkit' ? webkit.launch() : chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
}

export async function loadArt(browser,directory='web') {
  const page=await browser.newPage({offline:true,locale:'zh-CN'});
  await page.setContent('<!doctype html><title>Renderer test</title>');
  await page.addStyleTag({content:await hints()});
  await page.evaluate(()=>document.fonts.load('500 17px StudioHint','上滑重试'));
  await page.addScriptTag({content:await renderer(directory)});
  return page;
}
