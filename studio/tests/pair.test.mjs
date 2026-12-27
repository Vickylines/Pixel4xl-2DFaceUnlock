import test from 'node:test';
import assert from 'node:assert/strict';
import '../web/pixels.js';

const {change,neighbors}=MotionPixels;

test('the first sample looks ahead and later samples look back',()=>{
  assert.deepEqual(neighbors(0),[0,1]);
  assert.deepEqual(neighbors(1),[0,1]);
  assert.deepEqual(neighbors(7),[6,7]);
});

test('ignore invisible colors and count an inclusive 12-step premultiplied change',()=>{
  const make=rows=>new Uint8ClampedArray(rows.flat());
  const before=make([[0,0,0,0],[0,0,0,255],[0,0,0,255],[0,0,0,0],[0,0,0,127],[0,0,0,128]]);
  const after=make([[255,255,255,0],[0,11,0,255],[0,0,12,255],[0,0,0,12],[24,0,0,127],[24,0,0,128]]);
  const mask=new Uint8ClampedArray(before.length);
  assert.equal(change(before,after,mask),3);
  assert.deepEqual(Array.from(mask).filter((_,i)=>i%4===3),[0,112,245,245,56,245]);
  assert.equal(change(after,before,mask),3);
  assert.equal(change(before,before,mask),0);
  assert.ok(mask.every((v,i)=>i%4!==3 || v<=112));
});
