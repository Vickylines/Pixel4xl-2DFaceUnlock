import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {rendererPage,framePairs} from './frames.mjs';
import {deflateSync} from 'node:zlib';
import {parseArgs} from 'node:util';
import {launch,engine} from './support.mjs';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../inspection/parity.js';

const {values,positionals}=parseArgs({allowPositionals:true,options:{baseline:{type:'string'}}});
const root=resolve(positionals[0] || '../showcase/build/scene-measurements');
const load=async path=>JSON.parse(await readFile(resolve(root,path)));
const layout=await load('reference/layout.json');
const {aggregate}=MotionParity;
const planes=[],lookup=new Map();
function store(pixels) {
  const bytes=deflateSync(pixels,{level:1}).toString('base64');
  if(!lookup.has(bytes)) {
    lookup.set(bytes,planes.length);
    planes.push(bytes);
  }
  return lookup.get(bytes);
}

// Replay the same Android sheets with two Canvas adapters if a baseline
// directory is supplied. Both runs always use the current Java timeline.
async function inspect(browser,directory) {
  const baseline=Boolean(directory);
  const {page,ready}=await rendererPage(browser,layout,directory);
  const {scene}=MotionData.sceneFrom(await load('scene.json'),ready);
  const results=[];
  for(let style=0;style<MotionTrace.ids.length;style++) {
    const trace=MotionData.traceFrom(await load('trace-'+style+'.json'),ready);
    assert.deepEqual(trace.scene,scene);
    assert.equal(trace.style,style);
    const rows=[];
    for await(const {index,android:a,browser:b} of framePairs(page,root,layout,trace)) {
      const [ms,,ns]=trace.frames[index];
      const row={index,ms,ns,...MotionParity.measure(a,b)};
      if(!baseline) row.android=store(a);
      row.delta=store(MotionParity.difference(a,b));
      rows.push(row);
    }
    assert.deepEqual(rows.map(r=>r.ms),trace.frames.map(f=>f[0]));
    assert.ok(rows.every(r=>r.union));
    const result=aggregate(trace,rows);
    results.push(result);
    console.log(baseline?'before':'current','ID',result.id,'n',rows.length,'IoU',result.iou.toFixed(5),
      'MAE',result.mae.toFixed(3),'worst',result.minimum.iou.toFixed(4),result.minimum.ms+'ms',
      result.maximumError.mae.toFixed(3),result.maximumError.ms+'ms');
  }
  await page.close();
  assert.equal(results.reduce((n,s)=>n+s.count,0),layout.samples);
  return {engine,version:browser.version(),scene,layout,results};
}

const browser=await launch();
try {
  const report=await inspect(browser);
  if(values.baseline) {
    const previous=await inspect(browser,pathToFileURL(resolve(values.baseline)).href);
    report.previous=previous.results.map(({trace,...stats},i)=>{
      assert.deepEqual(trace,report.results[i].trace);
      return stats;
    });
  }
  await mkdir('reports',{recursive:true});
  await writeFile('reports/atlas-'+engine+'.json',JSON.stringify(report,null,2)+'\n');
  await writeFile('reports/planes-'+engine+'.json',JSON.stringify(planes)+'\n');
  for(const {id,iou,mae,minimum,maximumError} of report.results) {
    assert.ok(iou>.97,'overlap for '+id);
    assert.ok(minimum.iou>.90,'overlap for '+id+' at '+minimum.ms+' ms');
    assert.ok(mae<6,'premultiplied channel error for '+id);
    assert.ok(maximumError.mae<15,'channel error for '+id+' at '+maximumError.ms+' ms');
  }
} finally { await browser.close(); }
