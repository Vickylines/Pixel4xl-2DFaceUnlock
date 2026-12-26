import {mkdir,writeFile} from 'node:fs/promises';
import {renderer,source,hints} from './code.mjs';

const notices=[
  ['Pixel4xl-2DFaceUnlock / MIT','../LICENSE'],
  ['TeaVM 0.17.1 / Apache 2.0','type/Apache-2.0.txt'],
  ['Noto Sans SC / SIL Open Font License 1.1','type/OFL.txt']
];
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const license=await Promise.all(notices.map(async ([item,path])=>
  '<details><summary>'+item+'</summary><pre>'+escape(await source(path))+'</pre></details>'));
const programs=['scenario','stage','durations','timeline','apng','media','editor'];
const body=[await renderer(),...await Promise.all(programs.map(name=>source('web/'+name+'.js')))].join('\n;\n');
const css=(await hints())+'\n'+await source('web/style.css');
const html=(await source('web/index.html'))
  .replace('/* studio-style */',()=>css)
  .replace('<!-- notices -->',()=>license.join('\n'))
  .replace('/* studio-app */',()=>body.replace(/<\/script/gi,'<\\/script'));
await mkdir(new URL('build/',import.meta.url),{recursive:true});
await writeFile(new URL('build/pixel-motion.html',import.meta.url),html);
console.log('pixel-motion.html',Buffer.byteLength(html),'bytes');
