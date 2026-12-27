import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../tools/playback/package.json',import.meta.url));
const sharp=require('sharp');

// Decode Android once with the same PNG reader on all engines. Going through
// a browser canvas can independently round the RGB values on translucent edges.
export async function readSheet(root,layout,style,page) {
  const {width:w,height:h,columns,rows}=layout;
  const path=resolve(root,'reference',style+'-'+page+'.png');
  const {data,info}=await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height,info.channels],[w*columns,h*rows,4]);
  return i=>{
    const image=Buffer.alloc(w*h*4);
    const start=(Math.floor(i/columns)*h*info.width+i%columns*w)*4;
    for(let y=0;y<h;y++) {
      const from=start+y*info.width*4;
      data.copy(image,y*w*4,from,from+w*4);
    }
    return image;
  };
}
