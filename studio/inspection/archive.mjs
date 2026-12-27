import {deflateSync,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import './region.js';

export function layerArchive() {
  const layers=[],byDigest=new Map();
  function add(bytes,width,height) {
    assert.equal(bytes.length,width*height*4);
    const key=createHash('sha256').update(bytes).digest('hex');
    if(!byDigest.has(key)) {
      const {body,...box}=MotionRegion.crop(bytes,width,height);
      const data=deflateSync(body,{level:7});
      const index=layers.length;
      layers.push({...box,data:data.toString('base64')});
      assert.ok(bytes.equals(read(index,width,height)),'pixels after cropping');
      byDigest.set(key,index);
    }
    return byDigest.get(key);
  }
  function read(index,width,height) {
    const box=layers[index];
    return MotionRegion.expand(box,inflateSync(Buffer.from(box.data,'base64')),width,height);
  }
  return {layers,add,read};
}
