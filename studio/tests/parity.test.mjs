import test from 'node:test';
import assert from 'node:assert/strict';
import '../inspection/parity.js';
import '../inspection/region.js';

test('foreground union uses an inclusive alpha floor and premultiplied color',()=>{
  const a=Uint8Array.of(255,1,2,0,255,0,0,24,51,0,0,255,0,0,0,23);
  const b=Uint8Array.of(0,2,99,23,0,0,0,0,0,0,0,255,0,0,0,24);
  const score=MotionParity.measure(a,b);
  assert.deepEqual(score,{union:3,overlap:1,error:100});
  assert.equal(MotionParity.iou(score),1/3);
  assert.equal(MotionParity.mae(score),100/12);
  assert.deepEqual(MotionParity.difference(a,MotionParity.difference(a,b)),b);
});

test('cropping preserves empty layers, invisible RGB and edge pixels',()=>{
  for(const [width,height] of [[1,1],[7,12],[372,258]]) {
    const n=width*height*4;
    for(const marks of [[],[0],[n-1],[1,n-2],[n-4,n-3,n-2],[n>>1]]) {
      const pixels=new Uint8Array(n);
      for(const index of marks) pixels[index]=7;
      const {body,...box}=MotionRegion.crop(pixels,width,height);
      assert.equal(body.length,box.w*box.h*4);
      assert.deepEqual(MotionRegion.expand(box,body,width,height),pixels);
    }
  }
});
