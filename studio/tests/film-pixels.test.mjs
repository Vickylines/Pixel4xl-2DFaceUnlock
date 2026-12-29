import assert from 'node:assert/strict';
import test from 'node:test';
import {deflateSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {reference} from './film-reference.mjs';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/sampling.js';
import '../web/coverage.js';
import '../web/apng.js';
import '../web/sheet-layout.js';
import '../web/film-reader.js';
import '../web/film-pixels.js';

const {inflate,apply}=MotionFilmPixels;
const signal=new AbortController().signal;
const oneLine=values=>inflate(deflateSync(Uint8Array.from(values)),{w:2,h:1},signal);

test('decode None and Sub rows using wraparound in each colour channel',async ()=>{
  const bytes=[0,248,14,233,255,1,2,19,255];
  assert.deepEqual([...await oneLine(bytes)],bytes);
  assert.deepEqual([...await oneLine([1,248,14,233,255,9,244,42,0])],[1,...bytes.slice(1)]);
});

test('leave other filters and mixed alpha to native decoding and bound the output',async ()=>{
  assert.equal(await oneLine([2,0,0,0,255,0,0,0,255]),undefined);
  assert.equal(await oneLine([0,0,0,0,255,0,0,0,80]),undefined);
  await assert.rejects(oneLine([0,1,2,3,255]),/缺少/);
  await assert.rejects(oneLine(Array(65536).fill(255)),/超出/);
});

test('every edge of a tile can cross the viewport and transparent holes retain the image',()=>{
  const cell={x:4,y:5,w:6,h:4};
  for(let y=0;y<12;y++) for(let x=0;x<13;x++) for(const size of [1,3,7,10]) {
    const frame={x,y,w:size,h:size};
    const out=new Uint8Array(cell.w*cell.h*4).fill(33),want=out.slice();
    const bytes=new Uint8Array((size*4+1)*size);
    for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
      if((i*j+x+y)%3===1) continue;
      const p=[13*i+6,7*j+8,103,255];
      bytes.set(p,j*(4*size+1)+1+i*4);
      const h=x+i-cell.x,v=y+j-cell.y;
      if(h>=0&&h<cell.w&&v>=0&&v<cell.h) want.set(p,(v*cell.w+h)*4);
    }
    apply(bytes,frame,cell,out);
    assert.deepEqual(out,want);
  }
});

test('actual uniform and event-aligned PNGs match the zlib reference at every change',async ()=>{
  const bytes=await Promise.all(['uniform','aligned'].map(id=>readFile('samples/film/'+id+'.png')));
  const rows=reference(...bytes).report(0);
  const cell={x:20,y:60,w:560,h:316};
  for(const [i,buffer] of bytes.entries()) {
    const film=await MotionFilm.open(new Blob([buffer]),650,signal);
    const target=new Uint8ClampedArray(cell.w*cell.h*4);
    assert.equal(film.frames.length,73);
    const hashes=[];
    for(const frame of film.frames) {
      const values=await inflate(await film.compressed(frame),frame,signal);
      apply(values,frame,cell,target);
      hashes.push(createHash('sha256').update(target).digest('hex'));
    }
    for(const row of rows)
      assert.equal(hashes[row.data[i?11:5]-1],row.panels[0].hashes[i],'at '+row.from+' ms');
  }
});
