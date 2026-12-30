import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pulseStudy} from './build-pulse.mjs';
import {presentation} from './build-presentation.mjs';
import {lighting} from './build-light.mjs';
import {holdStudy} from './build-hold.mjs';
import '../showcase/inspection/trace.js';
import './web/scenario.js';
import './web/motion-data.js';
import './web/film-archive.js';
import {renderer,source,hints,licenseText} from './code.mjs';

const license=await licenseText();
const programs=['scenario','motion-data','axis','frame-chart','pixels','raster','pair','alignment','device','sheet-layout','stage','durations','timeline','sampling','coverage','event-check','apng','film-reader','film-painter',
  'film-diff','film-pixels','film-scan','film-chart','film-archive','film-view','film-compare','refresh','playback','playback-run','playback-chart','playback-view','refresh-view','film-inspector','poster','media','editor'];
const body=[await renderer(),await source('../showcase/inspection/trace.js'),
  ...await Promise.all(programs.map(name=>source('web/'+name+'.js')))].join('\n;\n');
const css=[await hints(),await source('web/style.css'),await source('web/media.css'),await source('web/frame-chart.css'),await source('web/device.css'),await source('web/event-check.css'),await source('web/film.css'),
  await source('web/film-compare.css'),await source('web/refresh.css'),await source('web/playback.css')].join('\n');
const [panel,details]=(await source('web/device.html')).split('<!-- lower -->');
const examples=await Promise.all([0,1,2,3].map(async i=>{
  const value=JSON.parse(await source('samples/'+i+'.json'));
  return MotionData.documentOf(MotionData.traceFrom(value,650));
}));
const eventDialog=await source('web/event-check.html');
const filmDialog=await source('web/film.html')+await source('web/film-compare.html')+await source('web/refresh.html')+await source('web/playback.html');
const html=(await source('web/index.html'))
  .replace('<!-- film -->',()=>filmDialog.trimEnd())
  .replace('<!-- event-check -->',()=>eventDialog.trimEnd())
  .replace('/* studio-style */',()=>css)
  .replace('    <!-- device-panel -->',()=>panel.trimEnd())
  .replace('  <!-- device-details -->',()=>details.trimEnd())
  .replace('<script id="setting"',()=>'<script id="samples" type="application/json">'+JSON.stringify(examples)+'</script>\n<script id="setting"')
  .replace('<!-- notices -->',()=>license)
  .replace('/* studio-app */',()=>body.replace(/<\/script/gi,'<\\/script'));
await mkdir(new URL('build/',import.meta.url),{recursive:true});
const traces=examples.map(v=>MotionData.traceFrom(v,650));
const focus=traces.find(trace=>trace.style===2);
const {point,other}=MotionData.widestGap(traces,focus);
const selection=traces.indexOf(other),cursor=point.match(other);
const report={items:traces.map(t=>t.style),selection,cursor,hz:0,zoom:false,
  ...MotionData.referenceOf(traces,point),comparison:0,divider:50};
const start={scene:other.scene,time:other.positions[cursor],view:other.style,loop:false,speed:1,playing:false,report};
const example=config=>html.replace(/(<script id="setting"[^>]*>)[^<]*/,(_,tag)=>tag+JSON.stringify(config));
const pulse={failure:1150,retry:1920,success:1928,horizon:4880,end:4880};
const sampling={scene:pulse,time:pulse.success,view:2,speed:.5,loop:true,playing:false,
  output:{fps:15,aligned:false,columns:1}};
const clips=await Promise.all(['uniform','aligned'].map(id=>
  readFile(new URL('samples/film/'+id+'.png',import.meta.url))));
const review={cell:0,time:pulse.success,center:pulse.success};
const proof=await MotionFilmArchive.pack(example({...sampling,review}),clips.map(bytes=>new Blob([bytes])),
  new AbortController().signal,async blob=>Buffer.from(await blob.arrayBuffer()).toString('base64'));
const refresh={hz:60,speed:.5,initial:720,loop:0,frame:29,subject:2,slot:231};
const display=await MotionFilmArchive.pack(
  example({...sampling,output:{...sampling.output,aligned:true},refresh}),[new Blob([clips[1]])],
  new AbortController().signal,async blob=>Buffer.from(await blob.arrayBuffer()).toString('base64'));
const saved=JSON.parse(await readFile(new URL('samples/film/callbacks.json',import.meta.url),'utf8'));
const replay=saved.series.slice(0,2).map(s=>s.times);
const playback={runs:replay,active:0,position:replay[0].findLastIndex(t=>t<1920000),example:2};
const observed=await MotionFilmArchive.pack(
  example({...sampling,output:{...sampling.output,aligned:true},
    refresh:{hz:60,speed:saved.speed,subject:saved.subject,initial:0,loop:0,frame:29,playback}}),
  [new Blob([clips[1]])],new AbortController().signal,async blob=>Buffer.from(await blob.arrayBuffer()).toString('base64'));
const files={
  'pixel-motion.html':html,
  'pixel-motion-alignment.html':example(start),
  'pixel-motion-sampling.html':example(sampling),
  'pixel-motion-proof.html':await proof.text(),
  'pixel-motion-refresh.html':await display.text(),
  'pixel-motion-playback.html':await observed.text(),
  'pixel-motion-presentation.html':await presentation(),
  'pixel-motion-light.html':await lighting(),
  'pixel-motion-hold.html':await holdStudy(saved),
  'pixel-motion-events.html':await pulseStudy(html),
  'retry-scene.json':JSON.stringify(MotionData.documentFor(focus.scene,focus.style))+'\n',
  'retry-comparison.json':JSON.stringify(MotionData.comparisonOf(traces,other,point))+'\n'
};
for (const [name,value] of Object.entries(files)) {
  await writeFile(new URL('build/'+name,import.meta.url),value);
  console.log(name,Buffer.byteLength(value),'bytes');
}
