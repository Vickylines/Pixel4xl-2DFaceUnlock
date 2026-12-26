// Sample Android's indexed triangles in screen space. One reusable surface
// serves all four styles. No GPU context, external textures or shader compiler.
(() => {
  const layer=document.createElement('canvas');
  const dc=layer.getContext('2d');
  let image, target;
  let x0,y0,x1,y1,opacity;

  // Successive exposures use the same canvas and paint. Blend them in
  // memory before transferring the union of their changed rectangles.
  function flush() {
    if (!target) return;
    const w=x1-x0, h=y1-y0, stride=image.width;
    dc.putImageData(image,0,0,x0,y0,w,h);
    target.save();
    target.resetTransform();
    target.globalAlpha=opacity;
    target.drawImage(layer,x0,y0,w,h,x0,y0,w,h);
    target.restore();
    for (let y=y0; y<y1; y++) image.data.fill(0,(y*stride+x0)*4,(y*stride+x1)*4);
    target=null;
  }
  let pos=new Float32Array(0);
  const tiles=new WeakMap();

  function profile(source) {
    let grid=tiles.get(source);
    if (!grid) {
      const width=source.width;
      const pixels=source.getContext('2d').getImageData(0,0,width,width).data;
      grid=new Float32Array(width*width);
      for (let i=0; i<grid.length; i++) grid[i]=pixels[i*4+3]/255;
      tiles.set(source,grid);
    }
    return grid;
  }

  function coverage(tile,side,u,v) {
    u=Math.max(0,Math.min(side-1,u-.5));
    v=Math.max(0,Math.min(side-1,v-.5));
    const x=u|0, y=v|0, first=y*side+x, second=y===side-1 ? first : first+side;
    const right=x===side-1 ? 0 : 1;
    const a=tile[first]+(u-x)*(tile[first+right]-tile[first]);
    const b=tile[second]+(u-x)*(tile[second+right]-tile[second]);
    return a+(v-y)*(b-a);
  }

  // The halo emits a square of four identically tinted corners per point.
  // Axis-aligned samples can step directly through the shared alpha profile,
  // skipping both diagonal tests and three color interpolations per pixel.
  function halo(pixels,stride,tile,side,colors,points,width,height) {
    for (let i=0; i<points; i++) {
      const j=8*i, x0=pos[j], y0=pos[j+1], x1=pos[j+6], y1=pos[j+7];
      const left=Math.max(0,Math.ceil(x0-.5)), right=Math.min(width,Math.ceil(x1-.5));
      const top=Math.max(0,Math.ceil(y0-.5)), bottom=Math.min(height,Math.ceil(y1-.5));
      const dx=side/(x1-x0), dy=side/(y1-y0);
      const color=colors[4*i], intensity=color>>>24;
      const red=(color>>16)&255, green=(color>>8)&255, blue=color&255;
      for (let y=top; y<bottom; y++) {
        const v=(y+.50002-y0)*dy;
        let p=(y*stride+left)*4;
        for (let x=left; x<right; x++,p+=4) {
          const a=intensity*coverage(tile,side,(x+.50001-x0)*dx,v);
          if (a<.5) continue;
          if (!pixels[p+3]) {
            pixels[p]=red; pixels[p+1]=green; pixels[p+2]=blue; pixels[p+3]=a;
          } else {
            const b=pixels[p+3]*(1-a/255), sum=a+b;
            pixels[p]=(red*a+pixels[p]*b)/sum;
            pixels[p+1]=(green*a+pixels[p+1]*b)/sum;
            pixels[p+2]=(blue*a+pixels[p+2]*b)/sum;
            pixels[p+3]=sum;
          }
        }
      }
    }
  }

  function draw(ctx,xy,uv,colors,indices,offset,count,paint,useQuads=true) {
    if (!count) return;
    if (target && (ctx!==target || paint.opacity!==opacity)) flush();
    const width=ctx.canvas.width, height=ctx.canvas.height;
    if (!image || width>layer.width || height>layer.height) {
      layer.width=Math.max(width,layer.width);
      layer.height=Math.max(height,layer.height);
      image=dc.createImageData(layer.width,layer.height);
    }
    if (pos.length<xy.length) pos=new Float32Array(xy.length);
    const pixels=image.data, stride=image.width, m=ctx.getTransform();
    let left=width, right=0, top=height, bottom=0;
    for (let j=0; j<xy.length; j+=2) {
      const u=xy[j], v=xy[j+1];
      const x=pos[j]=m.a*u+m.c*v+m.e, y=pos[j+1]=m.b*u+m.d*v+m.f;
      if (x<left) left=x;
      if (x>right) right=x;
      if (y<top) top=y;
      if (y>bottom) bottom=y;
    }
    left=Math.max(0,Math.floor(left)); right=Math.min(width,Math.ceil(right));
    top=Math.max(0,Math.floor(top)); bottom=Math.min(height,Math.ceil(bottom));
    if (right<=left || bottom<=top) return;
    if (target) {
      x0=Math.min(x0,left); x1=Math.max(x1,right);
      y0=Math.min(y0,top);  y1=Math.max(y1,bottom);
    } else {
      target=ctx; opacity=paint.opacity;
      x0=left; x1=right; y0=top; y1=bottom;
    }

    const tex=uv ? profile(paint.shader.tile) : null;
    const side=uv ? paint.shader.tile.width : 0;
    if (useQuads && tex && m.b===0 && m.c===0 && m.a>0 && m.d>0)
      return halo(pixels,stride,tex,side,colors,count/6,width,height);
    for (let i=offset; i<offset+count; i+=3) {
      const a=indices[i]*2, b=indices[i+1]*2, c=indices[i+2]*2;
      const ax=pos[a], ay=pos[a+1], bx=pos[b], by=pos[b+1], cx=pos[c], cy=pos[c+1];
      const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
      if (det===0) continue;
      const l=Math.max(left,Math.ceil(Math.min(ax,bx,cx)-.5));
      const r=Math.min(right,Math.ceil(Math.max(ax,bx,cx)-.5));
      const t=Math.max(top,Math.ceil(Math.min(ay,by,cy)-.5));
      const d=Math.min(bottom,Math.ceil(Math.max(ay,by,cy)-.5));
      if (r<=l || d<=t) continue;
      const dx0=(by-cy)/det, dy0=(cx-bx)/det, dx1=(cy-ay)/det, dy1=(ax-cx)/det;
      const ca=colors[a>>1], cb=colors[b>>1], cc=colors[c>>1];
      // A consistent subpixel bias resolves samples that lie on shared edges.
      for (let y=t; y<d; y++) {
        let w0=(l+.50001-cx)*dx0+(y+.50002-cy)*dy0;
        let w1=(l+.50001-cx)*dx1+(y+.50002-cy)*dy1;
        let p=(y*stride+l)*4;
        for (let x=l; x<r; x++,w0+=dx0,w1+=dx1,p+=4) {
          if (w0<0 || w1<0 || w0+w1>1) continue;
          const w2=1-w0-w1;
          const f0=w0*(ca>>>24), f1=w1*(cb>>>24), f2=w2*(cc>>>24);
          const sum=f0+f1+f2;
          if (sum<=0) continue;
          const opacity=tex ? coverage(tex,side,
            w0*uv[a]+w1*uv[b]+w2*uv[c],w0*uv[a+1]+w1*uv[b+1]+w2*uv[c+1]) : 1;
          const alpha=sum*opacity;
          if (alpha<.5) continue;
          const rest=pixels[p+3]*(1-alpha/255), total=alpha+rest;
          pixels[p]=((f0*(ca>>16&255)+f1*(cb>>16&255)+f2*(cc>>16&255))*opacity+pixels[p]*rest)/total;
          pixels[p+1]=((f0*(ca>>8&255)+f1*(cb>>8&255)+f2*(cc>>8&255))*opacity+pixels[p+1]*rest)/total;
          pixels[p+2]=((f0*(ca&255)+f1*(cb&255)+f2*(cc&255))*opacity+pixels[p+2]*rest)/total;
          pixels[p+3]=total;
        }
      }
    }
  }

  globalThis.StudioMesh={draw,flush};
})();
