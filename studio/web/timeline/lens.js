// Canvas readback is isolated from the three display canvases. Only allocate
// the small reference layers while the user is inspecting visual differences.
function createLens({clock,download}){
  const {width,height}=MotionPixels;
  const {compare,constrain,lensWidth:w,lensHeight:h}=MotionDetail;
  const byId=id=>document.getElementById(id);
  const display=byId('detail');
  const choices=['earlier','later'].map(id=>byId(id));
  const zooms=Array.from(byId('zooms').querySelectorAll('canvas'));
  const label=(n,text)=>{n.textContent=text;};
  const percentage=n=>(n*100/(width*height)).toFixed(2)+'%';
  const pixels=n=>n.toLocaleString('en-US')+' 像素';
  const caption=pair=>clock(pair.times[0])+' → '+clock(pair.times[1]);
  const description=pair=>pixels(pair.count)+'　'+percentage(pair.count);
  let pairs,selected=0,point,title,prior,priorIndex;
  function show(current,index){
    display.hidden=current.rows.length===1;
    if(display.hidden||!display.open){pairs=null;return;}
    if(pairs&&current===prior&&index===priorIndex)return;
    prior=current;
    priorIndex=index;
    const {style,rows,run}=current;
    title=Presentation.names[style]+'　渲染 '+run.hz+' Hz　屏幕 '+run.mode+' Hz';
    const trace={style,frames:rows,scene:{failure:run.failureMs,retry:run.retryMs,success:run.successMs}};
    const layers=[index-1,index,index+1].map(i=>rows[i]?sampleLayer(trace,i):null);
    pairs=choices.map((button,i)=>{
      const a=layers[i],b=layers[i+1];
      button.disabled=!a||!b;
      if(button.disabled){
        const ctx=button.querySelector('canvas').getContext('2d');
        ctx.clearRect(0,0,width,height);
        label(button.querySelector('span'),i?'已到终点':'已到起点');
        label(button.querySelector('strong'),'');
        button.setAttribute('aria-pressed','false');
        return null;
      }
      const pair=compare(a.pixels,b.pixels);
      pair.times=[rows[a.index][0],rows[b.index][0]];
      const mask=document.createElement('canvas');
      mask.width=width;mask.height=height;
      mask.getContext('2d').putImageData(pair.mask,0,0);
      pair.images=[a.canvas,mask,b.canvas];
      label(button.querySelector('span'),caption(pair));
      label(button.querySelector('strong'),description(pair));
      return pair;
    });
    choose(pairs[selected]?selected:1-selected);
  }

  function patch(ctx,source,x,y,size){
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(source,point.x,point.y,w,h,x,y,w*size,h*size);
  }
  function outline(ctx,x=0,y=0){
    ctx.strokeStyle='#0a1424';
    ctx.lineWidth=4;
    ctx.strokeRect(x+point.x,y+point.y,w,h);
    ctx.strokeStyle='#fff';
    ctx.lineWidth=2;
    ctx.strokeRect(x+point.x,y+point.y,w,h);
  }
  function pan(x,y){
    point=constrain(x,y);
    const pair=pairs[selected];
    for(const [i,current] of pairs.entries()){
      if(!current)continue;
      const ctx=choices[i].querySelector('canvas').getContext('2d');
      ctx.putImageData(current.mask,0,0);
      if(selected===i)outline(ctx);
    }
    zooms.forEach((canvas,i)=>{
      const ctx=canvas.getContext('2d');
      ctx.clearRect(0,0,canvas.width,canvas.height);
      patch(ctx,pair.images[i],0,0,4);
      if(i!==1)label(canvas.nextElementSibling,clock(pair.times[i/2]));
    });
    const {data}=pair.mask;
    let count=0;
    for(let row=point.y;row<point.y+h;row++)for(let col=point.x;col<point.x+w;col++)
      if(data[(row*width+col)*4+3]>128)count++;
    label(byId('detail-value'),'左上角 ('+point.x+', '+point.y+')，'+w+' × '+h+' 像素。框内有 '+
      count.toLocaleString('en-US')+' 个变化像素。');
  }
  function choose(i){
    selected=i;
    choices.forEach((button,j)=>button.setAttribute('aria-pressed',String(j===i)));
    const {x,y}=pairs[i].best;
    pan(x,y);
  }
  choices.forEach((button,i)=>{
    button.onclick=event=>{
      const box=button.querySelector('canvas').getBoundingClientRect();
      if(i!==selected||!event.detail||event.clientY<box.top||event.clientY>=box.bottom)return choose(i);
      pan((event.clientX-box.left)*width/box.width-w/2,(event.clientY-box.top)*height/box.height-h/2);
    };
    button.onkeydown=event=>{
      const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if(event.key==='Home'){event.preventDefault();choose(i);return;}
      if(!dir)return;
      event.preventDefault();
      if(selected!==i)choose(i);
      const step=event.shiftKey?10:1;
      pan(point.x+dir[0]*step,point.y+dir[1]*step);
    };
  });
  byId('locate').onclick=()=>choose(selected);

  byId('detail-save').onclick=()=>{
    const pair=pairs[selected],canvas=document.createElement('canvas');
    canvas.width=1260;canvas.height=819;
    const ctx=canvas.getContext('2d');
    const text=(str,x,y,size,color='#eef4ff',weight=500)=>{
      ctx.fillStyle=color;ctx.font=weight+' '+size+'px system-ui, "Microsoft YaHei", sans-serif';
      ctx.fillText(str,x,y);
    };
    ctx.fillStyle='#0c1420';ctx.fillRect(0,0,canvas.width,canvas.height);
    text('重试的八毫秒',48,52,30,'#eef4ff',650);
    ctx.textAlign='right';text(title,1212,52,21,'#91f0d9');ctx.textAlign='left';
    pair.images.forEach((source,i)=>{
      const x=48+i*396;
      const head=i===1?'相邻帧变化':clock(pair.times[i/2]);
      text(head,x,105,21,i===1?'#ffc48f':'#eef4ff');
      ctx.fillStyle='#23354e';ctx.fillRect(x,121,width,height);ctx.fillRect(x,452,width,height);
      ctx.drawImage(source,x,121);outline(ctx,x,121);
      patch(ctx,source,x,452,6);
    });
    text('局部放大 6 倍　左上角 ('+point.x+', '+point.y+')',48,433,20);
    ctx.textAlign='right';text('整帧变化　'+description(pair),1212,433,21,'#ffc48f');
    ctx.textAlign='left';
    text('图层按两次窗口采样时刻重绘。橙色标出预乘颜色或透明度相差至少 12 级的像素。',48,756,19,'#c4d8ee');
    text('锁屏动画实验室　Android 帧时间线　372 × 258 像素',48,789,17,'#abbed2');
    canvas.toBlob(blob=>download('retry-'+pair.times.join('-')+'.png',blob,'image/png'));
  };
  function state(){
    return display.open&&pairs?{selected,x:point.x,y:point.y}:null;
  }
  function restore(value,item,at){
    display.open=!!value;
    show(item,at);
    if(value&&pairs){
      choose(value.selected);
      pan(value.x,value.y);
    }
  }
  return {show,state,restore};
}
