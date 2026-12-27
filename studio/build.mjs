import {mkdir,writeFile} from 'node:fs/promises';
import '../showcase/inspection/trace.js';
import './web/scenario.js';
import './web/motion-data.js';
import {renderer,source,hints,licenseText} from './code.mjs';

const license=await licenseText();
const programs=['scenario','motion-data','axis','frame-chart','pixels','raster','pair','device','stage','durations','timeline','apng','media','editor'];
const body=[await renderer(),await source('../showcase/inspection/trace.js'),
  ...await Promise.all(programs.map(name=>source('web/'+name+'.js')))].join('\n;\n');
const css=[await hints(),await source('web/style.css'),await source('web/frame-chart.css'),await source('web/device.css')].join('\n');
const [panel,details]=(await source('web/device.html')).split('<!-- lower -->');
const examples=await Promise.all([0,1,2,3].map(async i=>{
  const value=JSON.parse(await source('samples/'+i+'.json'));
  return MotionData.documentOf(MotionData.traceFrom(value,650));
}));
const html=(await source('web/index.html'))
  .replace('/* studio-style */',()=>css)
  .replace('    <!-- device-panel -->',()=>panel.trimEnd())
  .replace('  <!-- device-details -->',()=>details.trimEnd())
  .replace('<script id="setting"',()=>'<script id="samples" type="application/json">'+JSON.stringify(examples)+'</script>\n<script id="setting"')
  .replace('<!-- notices -->',()=>license)
  .replace('/* studio-app */',()=>body.replace(/<\/script/gi,'<\\/script'));
await mkdir(new URL('build/',import.meta.url),{recursive:true});
await writeFile(new URL('build/pixel-motion.html',import.meta.url),html);
console.log('pixel-motion.html',Buffer.byteLength(html),'bytes');
