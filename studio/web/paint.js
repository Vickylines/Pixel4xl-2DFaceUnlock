(() => {
  function makeCanvas(width,height) {
    const surface=document.createElement('canvas');
    surface.width=width; surface.height=height;
    return surface;
  }

  function color(n,alpha=(n>>>24)/255) {
    return 'rgba('+(n>>>16&255)+','+(n>>>8&255)+','+(n&255)+','+alpha+')';
  }

  class StudioMatrix {
    constructor() { this.setScale(1,1); }
    setScale(x,y) { this.sx=x; this.sy=y; this.tx=0; this.ty=0; }
    postTranslate(x,y) { this.tx+=x; this.ty+=y; }
    x(a) { return this.sx*a+this.tx; }
    y(b) { return this.sy*b+this.ty; }
  }

  class ColorStops {
    constructor(colors,stops) {
      if (typeof colors==='number') {
        this.colors=[color(colors),color(stops)];
        this.stops=[0,1];
      } else {
        this.colors=Array.from(colors,n=>color(n));
        this.stops=stops || Array.from(colors,(_,i)=>i/(colors.length-1));
      }
      this.matrix=new StudioMatrix();
    }
    setLocalMatrix(matrix) { this.matrix=matrix; }
    apply(gradient) {
      for (let i=0; i<this.stops.length; i++) gradient.addColorStop(this.stops[i],this.colors[i]);
      return gradient;
    }
  }

  class StudioLinear extends ColorStops {
    constructor(x,y,u,v,colors,stops) {
      super(colors,stops);
      Object.assign(this,{x,y,u,v});
    }
    shade(ctx) {
      const m=this.matrix;
      return this.apply(ctx.createLinearGradient(m.x(this.x),m.y(this.y),m.x(this.u),m.y(this.v)));
    }
  }

  class StudioRadial extends ColorStops {
    constructor(x,y,r,colors,stops) {
      super(colors,stops);
      Object.assign(this,{x,y,r});
    }
    shade(ctx) {
      return this.apply(ctx.createRadialGradient(this.x,this.y,0,this.x,this.y,this.r));
    }
  }

  class StudioTexture {
    constructor(bitmap) { this.tile=bitmap.surface; }
  }
  class StudioBlend { constructor(mode) { this.name=mode; } }
  class StudioRect {
    constructor(x,y,r,b) { this.x=x; this.y=y; this.width=r-x; this.height=b-y; }
  }
  class StudioBitmap {
    constructor(width,height) { this.surface=makeCanvas(width,height); }
    static createBitmap(...args) {
      if (args.length===3) return new StudioBitmap(args[0],args[1]);
      const [data,width,height]=args;
      const image=new StudioBitmap(width,height);
      const ctx=image.surface.getContext('2d');
      const pixels=ctx.createImageData(width,height);
      for (let i=0; i<data.length; i++) {
        const v=data[i], j=i*4;
        pixels.data[j]=v>>>16&255;
        pixels.data[j+1]=v>>>8&255;
        pixels.data[j+2]=v&255;
        pixels.data[j+3]=v>>>24;
      }
      ctx.putImageData(pixels,0,0);
      return image;
    }
    eraseColor(value) {
      const ctx=this.surface.getContext('2d');
      ctx.save();
      ctx.resetTransform();
      ctx.globalCompositeOperation='copy';
      ctx.fillStyle=color(value);
      ctx.fillRect(0,0,this.surface.width,this.surface.height);
      ctx.restore();
    }
  }

  const metrics=makeCanvas(2,2).getContext('2d');
  class StudioPaint {
    constructor() {
      this.setColor(0xff000000);
      this.style='fill';
      this.cap='butt';
      this.join='miter';
      this.width=1;
      this.shadow=null;
      this.shader=null;
      this.mode='source-over';
      this.weight=400;
      this.size=16;
    }
    set(other) { Object.assign(this,other); }
    setColor(value) { this.ink=color(value|0xff000000); this.opacity=(value>>>24)/255; }
    setAlpha(value) { this.opacity=value/255; }
    setStrokeWidth(n) { this.width=n; }
    getStrokeWidth() { return this.width; }
    setStrokeCap(value) { this.cap=value; }
    setStrokeJoin(value) { this.join=value; }
    setStyle(value) { this.style=value; }
    setBlendMode(value) { this.mode=value; }
    setXfermode(mode) { this.mode=mode.name; }
    setShader(shader) { this.shader=shader; }
    setTypeface(weight) { this.weight=weight; }
    setTextSize(size) { this.size=size; }
    getTextSize() { return this.size; }
    get font() { return this.weight+' '+this.size+'px StudioHint,"PingFang SC","Microsoft YaHei",system-ui,sans-serif'; }
    measureText(s) { metrics.font=this.font; return metrics.measureText(s).width; }
    getFontMetrics() {
      // Android positions a fallback CJK run on the primary text baseline.
      // Use the line metrics of the reference stage, not the ink rectangle.
      return {ascent:-.928*this.size,descent:.244*this.size};
    }
    setShadowLayer(r,x,y,value) {
      this.shadow={r,x,y,value,alpha:(value>>>24)/255,color:color(value)};
    }
    begin(ctx) {
      StudioMesh.flush();
      ctx.save();
      ctx.globalAlpha=this.opacity;
      ctx.globalCompositeOperation=this.mode;
      const style=this.shader ? this.shader.shade(ctx) : this.ink;
      ctx.strokeStyle=ctx.fillStyle=style;
      ctx.lineCap=this.cap;
      ctx.lineJoin=this.join;
      ctx.lineWidth=this.width;
      if (this.shadow) {
        const m=ctx.getTransform(), scale=Math.hypot(m.a,m.b);
        ctx.shadowBlur=scale*(this.shadow.r*1.155+1);
        ctx.shadowOffsetX=scale*this.shadow.x;
        ctx.shadowOffsetY=scale*this.shadow.y;
        // Android takes a translucent shadow's alpha from the shadow color.
        // Canvas multiplies it by the paint alpha, so cancel that factor.
        const {value,alpha}=this.shadow;
        ctx.shadowColor=alpha===1 || this.opacity===1 || alpha>this.opacity
          ? this.shadow.color : color(value,alpha/this.opacity);
      }
    }
    mark(ctx,shape,rule) {
      if (this.style!=='stroke') ctx.fill(shape,rule);
      if (this.style!=='fill') ctx.stroke(shape);
    }
    draw(ctx,shape,rule='nonzero') {
      const separate=this.shadow && this.shadow.alpha<1 && this.shadow.alpha>this.opacity;
      if (this.opacity<=0 && !separate) return;
      this.begin(ctx);
      if (separate) {
        // A shadow darker than the paint needs its own pass. Move the solid
        // source outside the canvas and offset only the shadow back into view.
        ctx.save();
        const m=ctx.getTransform(),shift=ctx.canvas.width;
        ctx.setTransform(m.a,m.b,m.c,m.d,m.e-shift,m.f);
        ctx.globalAlpha=1;
        ctx.shadowOffsetX+=shift;
        this.mark(ctx,shape,rule);
        ctx.restore();
        ctx.shadowColor='transparent';
      }
      this.mark(ctx,shape,rule);
      ctx.restore();
    }
  }

  Object.assign(globalThis,{StudioMatrix,StudioLinear,StudioRadial,StudioTexture,
    StudioPaint,StudioBitmap,StudioRect,StudioBlend});
})();
