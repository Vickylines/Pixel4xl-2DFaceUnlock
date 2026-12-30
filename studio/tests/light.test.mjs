import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../web/light/meter.js';
import '../web/light/crop.js';

const {origin,ticks,grid,passCount,level,index,w,h,width,height,trace,fit,point,evaluate,inside}=LightMeter;
const black=.05,white=1.05;
const two={ink:[black,black],offset:[0,1]};

test('43 time samples include the transition inside the eight millisecond retry',()=>{
  assert.equal(ticks.length,43);
  assert.equal(ticks[0],0);
  assert.equal(ticks.at(-1),4880);
  assert.deepEqual(ticks.filter(t=>t>=1920&&t<1928),[1920,1922]);
  assert(ticks.every((t,i)=>i===0||t>ticks[i-1]));
});

test('test foreground on light or dark backgrounds and include the threshold itself',()=>{
  assert.equal(level([0,0,0],0),black);
  assert.equal(level([255,255,255],0),white);
  assert(Math.abs(level([10,10,10],0)-black-10/3294.6)<1e-12);
  assert(Math.abs(level([11,11,11],0)-black-((11/255+.055)/1.055)**2.4)<1e-12);
  const missed=[];
  assert.equal(passCount([.2,.5,.32,.18],{offset:[0,1,2,3],ink:[.1,1,.21,.18]},0,2,missed),2);
  assert.deepEqual(missed,[2,3]);
});

test('holes create an inner edge while partial alpha stays out of the measured contour',()=>{
  const image=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<5;y++) for(let x=0;x<5;x++) image[4*(y*w+x)+3]=255;
  assert.equal(trace(image).offset.length,16);
  image[4*(2*w+2)+3]=254;
  const {offset}=trace(image);
  assert.equal(offset.length,20);
  assert(offset.includes((2-h/2)*width+1-w/2));
  assert(!offset.includes((2-h/2)*width+2-w/2));
});

test('sample the internal mark only across a fully opaque six-pixel span',()=>{
  const image=new Uint8ClampedArray(w*h*4);
  for(let x=0;x<=6;x++)image[x*4+3]=255;
  image.set([255,255,255],24);
  assert.deepEqual(inside(trace(image),3),{pass:1,total:1});
  image[4*3+3]=128;
  assert.deepEqual(inside(trace(image),3),{pass:0,total:0});
});

test('all 495 positions keep every drawing inside the sheet and outside the clock',()=>{
  assert.equal(new Set(grid.map(index)).size,495);
  for(const {x,y} of grid) {
    assert(x>=w/2&&x+w/2<=width&&y-h/2>=228&&y+h/2<=height-36);
    assert.deepEqual(point(x,y),{x,y});
  }
  assert.deepEqual(point(0,2000),{x:192,y:1128});
});

test('912 fixed-icon crops fall fully inside the chosen scale',()=>{
  assert.equal(LightCrop.count,912);
  assert.equal(new Set(LightCrop.scales).size,4);
  for(const z of LightCrop.scales) for(const p of LightCrop.zone(z).places) {
    const {x,y}=LightCrop.position(p),left=width*(z-100)/200,top=height*(z-100)/200;
    assert(left+x>=0&&left+x+width<=width*z/100);
    assert(top+y>=0&&top+y+height<=height*z/100);
    assert.equal(p.x+left+origin.x-LightCrop.center.x,left+x+origin.x);
    assert.equal(p.y+top+origin.y-LightCrop.center.y,top+y+origin.y);
  }
});

test('the weakest frame wins, then the mean and proximity, even when the first site looks perfect',()=>{
  const map=new Float64Array(width*height).fill(black);
  const far={x:216,y:480},near={x:384,y:480};
  const frame={ink:two.ink,offset:[2,3]};
  const frames=[two,two,two,frame];
  map.set([white,white,black,black],index(origin));
  map.set([white,black,white,black],index(far));
  const best=()=>fit(map,frames,3).best;
  assert.deepEqual(best().p,far);
  map.set([white,black,white,white],index(near));
  assert.deepEqual(best().p,near);
  map.set([white,black,white,white],index(far));
  assert.deepEqual(best().p,near);
  map.set([white,white,white,white],index(origin));
  assert.deepEqual(best(),evaluate(map,frames,origin,3));
  assert.equal(fit(map,frames,3).checks,frames.length);
});

test('a frame with no solid contour does not influence either score',()=>{
  const map=new Float64Array(width*height).fill(black);
  map[index(origin)]=white;
  const empty=trace(new Uint8ClampedArray(w*h*4));
  const {best}=fit(map,[empty,two],3);
  assert.deepEqual(best.p,origin);
  assert.deepEqual([best.low,best.min,best.mean],[1,.5,.5]);
  assert.equal(best.rows[0].rate,null);
});
