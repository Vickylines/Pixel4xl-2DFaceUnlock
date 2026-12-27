import {writeFile} from 'node:fs/promises';
import {source,licenseText} from '../code.mjs';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';

export async function writeViewer({data,sources,run,css='',intro='',title='逐帧画面对照',path}) {
  const programs=['../showcase/inspection/trace','web/scenario','web/pixels','web/motion-data','web/axis','web/frame-chart',
    'inspection/parity','inspection/region','inspection/chart','inspection/timing',
    'inspection/pictures','inspection/panels','inspection/export','inspection/viewer'];
  const scripts=await Promise.all(programs.map(name=>source(name+'.js')));
  scripts.push(run);
  const style=(await source('web/frame-chart.css'))+'\n'+await source('inspection/page.css')+'\n'+css;
  const samples=sources.map(trace=>MotionData.documentOf(MotionData.traceFrom(trace,650)));
  const workbook=(await source('build/pixel-motion.html'))
    .replace(/(<script id="samples"[^>]*>)[^<]*/,(_,tag)=>tag+JSON.stringify(samples));
  const licenses=await licenseText();
  const html=(await source('inspection/index.html'))
    .replaceAll('逐帧画面对照',title)
    .replace('<!-- licenses -->',()=>'<details id="licensing"><summary>项目与许可</summary>'+licenses+'</details>')
    .replace('/* inspection */',()=>style)
    .replace('<!-- introduction -->',()=>intro)
    .replace('/* viewer */',()=>scripts.join('\n;\n').replace(/<\/script/gi,'<\\/script'))
    .replace('/* studio */',()=>JSON.stringify(workbook).replaceAll('<','\\u003c'))
    .replace('/* packets */',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
  await writeFile(path,html);
  console.log(path,Buffer.byteLength(html),'bytes');
}
