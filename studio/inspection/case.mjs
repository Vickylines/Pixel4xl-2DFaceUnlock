// Build a reproducible single-file comparison from Android pixels alone.
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {canvasAdapters,compiledArt,hints,source} from '../code.mjs';
import {readSheet} from './sheet.mjs';
import {layerArchive} from './archive.mjs';
import {writeViewer} from './document.mjs';

const root=resolve('tests/padlock');
const read=async path=>JSON.parse(await readFile(resolve(root,path)));
const trace=await read('trace-3.json');
const {width,height,rows,columns}=await read('reference/layout.json');
const samples=trace.frames.length,perPage=rows*columns;
assert.deepEqual([width,height,trace.style,trace.api,samples],[372,258,6,35,216]);
const archive=layerArchive(),references=[];
for(let base=0;base<samples;base+=perPage) {
  const sheet=await readSheet(root,{width,height,columns,rows},3,base/perPage);
  for(let i=0;i<Math.min(perPage,samples-base);i++)
    references.push(archive.add(sheet(i),width,height));
}

// Each renderer owns its Java state. Only the Canvas paint class differs.
const runtime=[
  await canvasAdapters(),
  'function createPlayer(StudioPaint) {',
  'const art='+await compiledArt()+';',
  await source('web/raster.js'),
  'let layer;',
  'return (trace,index)=>{layer=sampleLayer(trace,index,layer);return layer.pixels;};',
  '}',
  await source('inspection/live.js')
].join('\n');
await writeViewer({
  data:{trace,references,layers:archive.layers},sources:[trace],run:runtime,
  css:await hints()+'\n'+await source('inspection/live.css'),
  title:'轻锁阴影对照',intro:await source('inspection/live.html'),path:'build/pixel-motion-check.html'
});
