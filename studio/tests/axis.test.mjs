import test from 'node:test';
import assert from 'node:assert/strict';
import '../../showcase/inspection/trace.js';
import '../web/scenario.js';
import '../web/motion-data.js';
import '../web/axis.js';

const {range,columns}=MotionAxis;
const trace={frames:[
  [0,0,5000000,-1],
  [12000,1,10000000,10000000],
  [12000,2,70000000,90000000],
  [12001,3,60000000,40000000],
  [39559,4,30000000,-1],
  [39560,5,40000000,15000000]
]};

test('compressed bars keep an on-time peak and a lower missed deadline separately',()=>{
  const plot=columns(trace,0,range(39560,0,false),100);
  assert.equal(plot.bins.length,3);
  assert.equal(plot.bins[1].peak,2);
  assert.equal(plot.bins[1].late,3);
  assert.equal(plot.at(30,70000000),2);
  assert.equal(plot.at(30,50000000),3);
  assert.equal(plot.at(99,0),5);
  assert.equal(plot.top,90000000);
});

test('zoom follows the selected position, preserving the start and inclusive endpoint',()=>{
  assert.deepEqual(range(39560,0,true),{left:0,right:1000});
  assert.deepEqual(range(39560,39559,true),{left:38560,right:39560});
  assert.deepEqual(range(39560,12000,true),{left:11500,right:12500});
  const plot=columns(trace,90,range(39560,12000,true),1201);
  assert.equal(plot.first,1);
  assert.equal(plot.stop,4);
  assert.equal(plot.bins.length,2);
  assert.equal(plot.x(12000),600);
  assert.equal(plot.at(-20,0),2);
  assert.equal(plot.at(1200,0),3);
  assert.equal(plot.top,70000000);
});

test('every compressed column for a 240 Hz clip points to its actual maximum',()=>{
  const n=9495;
  const frames=Array.from({length:n},(_,i)=>[Math.round(i*1000/240),i,(i*8539729)%49000000,16000000]);
  for(const w of [195,310,594,815,1224]) {
    const plot=columns({frames},0,range(39560,0,false),w);
    const max=Array(w).fill(-1);
    for(const frame of frames) {
      const x=Math.round(plot.x(frame[0]));
      max[x]=Math.max(max[x],frame[2]);
    }
    for(const bin of plot.bins) {
      assert.equal(frames[bin.peak][2],max[bin.px]);
      assert.equal(bin.peak,plot.at(bin.px,max[bin.px]));
    }
  }
});
