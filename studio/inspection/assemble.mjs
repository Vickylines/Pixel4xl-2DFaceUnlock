import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {layerArchive} from './archive.mjs';
import assert from 'node:assert/strict';
import './parity.js';

const read=async path=>JSON.parse(await readFile('reports/'+path+'.json'));
export async function assemble(engines) {
  const sets=[],archive=layerArchive();
  const {layers}=archive;
  let comparisons=0;
  for(const engine of engines) {
    assert.ok(['chromium','webkit'].includes(engine));
    const report=await read('atlas-'+engine);
    const planes=await read('planes-'+engine);
    const {layout,scene,results,previous}=report;
    assert.equal(report.engine,engine);
    // A browser comparison is only meaningful for the same measurement run.
    if(sets.length) {
      assert.deepEqual(layout,sets[0].layout);
      assert.deepEqual(scene,sets[0].scene);
      assert.equal(!!previous,!!sets[0].previous);
    }
    const {width,height}=layout;
    const stored=new Map();
    function encode(id) {
      if(stored.has(id)) return stored.get(id);
      const index=archive.add(inflateSync(Buffer.from(planes[id],'base64')),width,height);
      stored.set(id,index);
      return index;
    }
    const decode=index=>archive.read(index,width,height);
    for(const [i,group] of results.entries()) {
      if(sets.length) assert.deepEqual(group.trace,sets[0].results[i].trace);
      for(const [j,row] of group.rows.entries()) {
        assert.equal(group.trace.frames[j][0],row.ms);
        assert.equal(group.trace.frames[j][2],row.ns);
        row.android=encode(row.android);
        const native=decode(row.android);
        if(sets.length) {
          const first=sets[0].results[i].rows[j];
          assert.equal(first.android,row.android);
          assert.equal(first.ms,row.ms);
          assert.equal(first.ns,row.ns);
        }
        const versions=previous?[row,previous[i].rows[j]]:[row];
        for(const frame of versions) {
          frame.delta=encode(frame.delta);
          const sample=MotionParity.difference(native,decode(frame.delta));
          const scores=MotionParity.measure(native,sample);
          assert.equal(scores.overlap,frame.overlap);
          assert.equal(scores.union,frame.union);
          assert.ok(Math.abs(scores.error-frame.error)<1e-5);
          comparisons++;
        }
      }
    }
    sets.push(report);
  }
  console.log(comparisons,'verified pairs,',layers.length,'unique layers');
  return {sets,layers};
}
