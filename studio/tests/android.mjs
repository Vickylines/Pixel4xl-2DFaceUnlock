import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {launch,loadArt,engine} from './support.mjs';

// Match the four 680×488 panels exported by ShowcaseInspection on API 35.
// Use the union of both foreground masks, excluding the static background.
const directory=resolve(process.argv[2] || '../showcase/build/motion-frames');
const browser=await launch();
try {
  const page=await loadArt(browser,process.argv[3]);
  await page.evaluate(()=>{
    const w=680,h=488;
    function createCanvas() {
      const canvas=document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      return canvas.getContext('2d',{willReadFrequently:true});
    }
    const reference=createCanvas(), backdrop=createCanvas(), shape=createCanvas();
    const stage=new StudioCanvas(shape.canvas);
    const radius=Math.max(w,h)*.88;
    const sky=backdrop.createRadialGradient(w*.48,h*.24,0,w*.48,h*.24,radius);
    for(const [p,c] of [[0,'#435881'],[.58,'#213350'],[1,'#172035']]) sky.addColorStop(p,c);
    backdrop.fillStyle=sky;
    backdrop.fillRect(0,0,w,h);
    const line=backdrop.createLinearGradient(0,0,w*.86,h);
    for(const [p,c] of [[0,'#a8bce677'],[.5,'#7788bb10'],[1,'#7ba8c755']]) line.addColorStop(p,c);
    backdrop.lineWidth=.7*2.75;
    backdrop.strokeStyle=line;
    for(let i=0; i<22; i++) {
      const k=i/21;
      backdrop.moveTo(-w*.05,h*(.64+k*.44));
      backdrop.bezierCurveTo(w*(.26+.24*k),h*(1.42-k*.28),w*(.75-k*.4),h*(.16+k*.75),w*1.09,h*(.51+k*.61));
    }
    backdrop.stroke();
    const pixels=c=>c.getImageData(0,0,w,h).data;
    const bg=pixels(backdrop);
    const pin=(data,i)=>Math.max(Math.abs(data[i]-bg[i]),Math.abs(data[i+1]-bg[i+1]),Math.abs(data[i+2]-bg[i+2]))>=24;
    window.compare=async ([start,images])=>{
      const frames=[];
      for(const png of images) {
        const source=new Image();
        source.src='data:image/png;base64,'+png;
        await source.decode();
        const ms=Math.round(start++*1000/30);
        for(let style=0;style<4;style++) {
          reference.drawImage(source,style%2*w,(style>>1)*h,w,h,0,0,w,h);
          stage.clear();
          shape.drawImage(backdrop.canvas,0,0);
          shape.translate(w*.5,h*.45);
          shape.scale(w/186,w/186);
          art.sample(style,ms,1800,3520,5320,true);
          art.draw(stage,style,true,0);
          const a=pixels(reference),b=pixels(shape);
          let overlap=0,union=0,error=0;
          for(let i=0;i<a.length;i+=4) {
            const p=pin(a,i),q=pin(b,i);
            if (!(p||q)) continue;
            if (p&&q) overlap++;
            union++;
            error+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
          }
          frames.push({ms,style,overlap,union,error,stack:stage.stack.length});
        }
      }
      return frames;
    };
  });
  const frames=[];
  for(let start=0;start<213;start+=5) {
    const paths=Array.from({length:Math.min(213-start,5)},(_,i)=>resolve(directory,'frame-'+(start+i)+'.png'));
    const images=await Promise.all(paths.map(path=>readFile(path,'base64')));
    frames.push(...await page.evaluate(pair=>compare(pair),[start,images]));
  }
  assert.equal(frames.length,852);
  assert.ok(frames.every(f=>f.union>0 && f.stack===0));
  const results=[];
  for(let style=0;style<4;style++) {
    const rows=frames.filter(f=>f.style===style);
    const sum=name=>rows.reduce((a,f)=>a+f[name],0);
    const worst=rows.toSorted((a,b)=>a.overlap/a.union-b.overlap/b.union)[0];
    const worstColor=rows.toSorted((a,b)=>b.error/b.union-a.error/a.union)[0];
    const record={style,frames:rows.length,overlap:sum('overlap'),union:sum('union'),
      iou:sum('overlap')/sum('union'),mae:sum('error')/(3*sum('union')),
      minimum:worst.overlap/worst.union,minimumAt:worst.ms,largestErrorAt:worstColor.ms};
    results.push(record);
    console.log(style,record.iou.toFixed(5),record.mae.toFixed(3),record.minimum.toFixed(4),record.minimumAt,record.largestErrorAt);
  }
  await mkdir('reports',{recursive:true});
  await writeFile('reports/android-'+engine+'.json',JSON.stringify({engine,version:browser.version(),results,frames},null,2)+'\n');
  for(const row of results) {
    assert.ok(row.iou>.97,'foreground overlap for style '+row.style);
    assert.ok(row.minimum>.90,'worst frame at '+row.minimumAt+' ms');
    assert.ok(row.mae<6,'channel error for style '+row.style);
  }
} finally {await browser.close();}
