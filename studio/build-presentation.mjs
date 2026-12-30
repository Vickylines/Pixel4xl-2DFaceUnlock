import './web/timeline/model.js';
import {gzipSync} from 'node:zlib';
import {renderer,source,hints,licenseText} from './code.mjs';

export async function presentation(profiles=['45','60','90','120x60','120']){
  const samples=await Promise.all(profiles.map(async id=>JSON.parse(await source('samples/timeline/'+id+'.json'))));
  const packed=gzipSync(JSON.stringify(Presentation.deltas(samples.flat(),false)),{level:9}).toString('base64');
  const folder='web/timeline/';
  const page=await source(folder+'page.html');
  const code=[await renderer(),await source('web/pixels.js'),await source('web/raster.js'),await source('web/stage.js'),
    await source(folder+'model.js'),await source(folder+'detail.js'),
    await source(folder+'lens.js'),await source(folder+'viewer.js')].join('\n;\n');
  const css=await hints()+'\n'+await source(folder+'page.css');
  const license=await licenseText();
  return page.replace('/* sheet */',()=>css)
    .replace('<!-- notices -->',()=>license)
    .replace('<!-- samples -->',()=>packed)
    .replace('/* code */',()=>code.replace(/<\/script/gi,'<\\/script'));
}
