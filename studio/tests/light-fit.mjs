// Independently walk each photograph and frame in row-major order.
// The reference stores absolute foreground coordinates, recomputes relative
// luminance from RGB and divides the levels directly at each candidate.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {source} from '../code.mjs';
import {engine,launch,loadArt} from './support.mjs';

const browser=await launch();
try {
  const p=await loadArt(browser);
  for(const file of ['raster','light/meter','light/frames','light/paper','light/crop'])
    await p.addScriptTag({content:await source('web/'+file+'.js')});
  const version=browser.version();
  const result=await p.evaluate(async()=>{
    const {ticks,fit,trace,inside}=LightMeter;
    const px=(v)=>v/255>.04045?((v/255+.055)/1.055)**2.4:v/3294.6;
    const level=(a,k)=>.05+.2126*px(a[k])+.7152*px(a[k+1])+.0722*px(a[k+2]);
    function contour(frame) {
      const pts=[],ratios=[];
      const at=(x,y)=>4*(y*362+x);
      const solid=(x,y)=>x>=0&&x<362&&y>=0&&y<248&&frame[at(x,y)+3]===255;
      const peak=k=>Math.max(...frame.subarray(k,k+3));
      for(let y=0;y<248;y++) for(let x=0;x<362;x++) {
        const k=at(x,y);
        if(!solid(x,y)) continue;
        if(!solid(x,y-1)||!solid(x-1,y)||!solid(x+1,y)||!solid(x,y+1))
          pts.push([x,y,level(frame,k)]);
        // Each dark-to-color segment is unique, so start only at the dark pixel.
        if(frame[k]>12||frame[k+1]>12||frame[k+2]>12) continue;
        for(let d=0;d<4;d++) {
          const dx=d===0?1:d===2?-1:0,dy=d===1?1:d===3?-1:0;
          const a=x+dx*6,b=y+dy*6,j=at(a,b);
          if(!solid(a,b)||peak(j)<96) continue;
          let i=1;
          while(i<6&&solid(x+dx*i,y+dy*i)) i++;
          if(i===6) ratios.push(level(frame,j)/level(frame,k));
        }
      }
      return {pts,ratios};
    }
    function exhaustive(map,refs,t,zoom=0) {
      let best,min=-1,mean=-1,distance=Infinity,counts;
      const margin=zoom?Math.round((zoom-100)*3.6):0;
      const right=zoom?Math.min(168,margin):168;
      const bottom=zoom?Math.min(384,margin*2):384;
      const stride=720+margin*2;
      for(let dy=zoom?-bottom:-120;dy<=(zoom?bottom:648);dy+=24)
        for(let dx=-right;dx<=right;dx+=24) {
        const x=360+dx,y=480+dy;
        let smallest=1,sum=0;
        const passes=[];
        for(const {pts} of refs) {
          let pass=0;
          for(let j=0;j<pts.length;j++) {
            const [u,v,f]=pts[j],b=map[(margin*2+y-124+v)*stride+margin+x-181+u];
            if(Math.max(f,b)/Math.min(f,b)>=t) pass++;
          }
          const rate=pass/pts.length;
          passes.push(pass);
          sum+=rate;
          smallest=Math.min(rate,smallest);
        }
        const avg=sum/refs.length,dist=(360-x)**2+(480-y)**2;
        if(smallest>min || smallest===min && (avg>mean || avg===mean&&dist<distance)) {
          min=smallest;mean=avg;distance=dist;counts=passes;best=[x,y];
        }
      }
      return [...best,min,mean,...counts];
    }
    const papers=LightPaper.names.map((name,id)=>{
      const {map,sheet}=LightPaper.print(id);
      const a=sheet.getContext('2d').getImageData(0,0,720,1440).data;
      const wall=Float64Array.from({length:720*1440},(_,i)=>level(a,i*4));
      return {name,map,wall,sheet};
    });
    const rows=[],crops=[];
    function scale(sheet,z) {
      const scaled=document.createElement('canvas');
      scaled.width=720*z/100;scaled.height=1440*z/100;
      const c=scaled.getContext('2d',{willReadFrequently:true});
      c.imageSmoothingQuality='high';
      c.drawImage(sheet,0,0,scaled.width,scaled.height);
      const pixels=c.getImageData(0,0,scaled.width,scaled.height).data;
      return Float64Array.from({length:pixels.length/4},(_,i)=>level(pixels,i*4));
    }
    let contourPoints=0,internalPairs=0,examined=0,evaluated=0;
    for(let style=0;style<4;style++) {
      const refs=[],frames=[];
      for(const ms of ticks) {
        const c=LightFrames.paint(style,ms).getContext('2d');
        const pixels=c.getImageData(0,0,362,248).data;
        const ref=contour(pixels),frame=trace(pixels);
        if(!ref.pts.length||ref.pts.length!==frame.ink.length)
          throw Error('edge length '+style+' '+ms);
        contourPoints+=ref.pts.length;internalPairs+=ref.ratios.length;
        for(const t of [2,3,4.5]) {
          const info=inside(frame,t);
          if(info.pass!==ref.ratios.filter(r=>r>=t).length||info.total!==ref.ratios.length)
            throw Error('internal pair '+style+' '+ms);
        }
        refs.push(ref);frames.push(frame);
        if(refs.length%5===0) await new Promise(r=>setTimeout(r,0));
      }
      for(const {name,map,wall,sheet} of papers) {
        const answers=new Map();
        // Query the full enlarged sheet, never the optimizer's clipped map.
        for(const z of [100,120,140,160]) {
          const scaled=scale(sheet,z);
          for(const target of [2,3,4.5]) {
            const trial=exhaustive(scaled,refs,target,z),a=answers.get(target);
            if(!a||trial[2]>a[2]||trial[2]===a[2]&&trial[3]>a[3]) answers.set(target,[...trial,z]);
          }
        }
        for(const target of [2,3,4.5]) {
          const {best:crop,checks}=await LightCrop.search(sheet,frames,target,()=>true);
          const dx=crop.p.x-360,dy=crop.p.y-744;
          const value=[360+dx,480+dy,crop.min,crop.mean,...crop.rows.map(r=>r.pass),crop.plane.z];
          const expected=answers.get(target);
          if(value.some((v,i)=>v!==expected[i])) throw Error(
            JSON.stringify({name,style,target,value,expected}));
          crops.push({style:art.label(style),paper:name,target,z:crop.plane.z,dx,dy,minimum:crop.min,
            mean:crop.mean,ms:ticks[crop.low],checks});
        }
        await new Promise(r=>setTimeout(r,0));
      }
      for(const {name,map,wall} of papers) for(const target of [2,3,4.5]) {
        const wanted=exhaustive(wall,refs,target);
        const {base,best,checks,possible}=fit(map,frames,target);
        const actual=[best.p.x,best.p.y,best.min,best.mean,...best.rows.map(r=>r.pass)];
        if(actual.some((v,i)=>v!==wanted[i])) throw Error(
          JSON.stringify({name,style,target,wanted,actual}));
        examined+=possible;evaluated+=checks;
        rows.push({style:art.label(style),paper:name,target,minimumBefore:base.min,
          minimumAfter:best.min,mean:best.mean,x:best.p.x,y:best.p.y,ms:ticks[best.low],checks});
      }
    }
    return {contourPoints,internalPairs,examined,evaluated,rows,crops};
  });
  assert.equal(result.examined,3*4*3*495*43);
  assert.equal(result.rows.length,36);
  assert.equal(result.crops.length,36);
  await mkdir('reports/'+engine,{recursive:true});
  await writeFile('reports/'+engine+'/light-fit.json',JSON.stringify({engine,version,...result},null,2)+'\n');
  console.log(engine,version,result.contourPoints,'edge pixels',result.internalPairs,'plate pairs',
    result.examined,'reference scores,',result.evaluated,'optimized scores,',result.crops.length*43*912,
    'reference crop scores,',result.crops.reduce((a,b)=>a+b.checks,0),'optimized crop scores');
} finally { await browser.close(); }
