(() => {
  function rectangle(x,y,r,b) {
    const path=new Path2D();
    path.rect(x,y,r-x,b-y);
    return path;
  }

  class StudioBlur {
    static createBlurEffect(radius) {
      // Convert the blur radius used by the Android lens to CSS sigma.
      return {sigma:radius/Math.sqrt(3)+.5};
    }
  }
  class StudioNode {
    setPosition(x,y,r,b) {
      this.x=x; this.y=y;
      this.frame = new StudioCanvas(new StudioBitmap(r-x,b-y));
    }
    setRenderEffect(effect) { this.sigma=effect.sigma; }
    beginRecording() {
      this.frame.clear();
      this.frame.save();
      return this.frame;
    }
    endRecording() { this.frame.restore(); }
  }

  class StudioCanvas {
    constructor(bitmap) {
      this.surface=bitmap.surface || bitmap;
      this.ctx=this.surface.getContext('2d');
      this.stack=[];
      this.layers=[];
    }

    clear() {
      StudioMesh.flush();
      this.ctx.resetTransform();
      this.ctx.clearRect(0,0,this.surface.width,this.surface.height);
    }
    isHardwareAccelerated() { return 'filter' in this.ctx; }
    translate(x,y) { this.ctx.translate(x,y); }
    scale(x,y) { this.ctx.scale(x,y); }
    skew(x,y) { this.ctx.transform(1,y,x,1,0,0); }
    rotate(angle,x=0,y=0) {
      this.ctx.translate(x,y);
      this.ctx.rotate(angle*Math.PI/180);
      this.ctx.translate(-x,-y);
    }
    save() {
      this.ctx.save();
      return this.stack.push(null);
    }
    // The caption uses a destination-in mask. Composite it in an isolated
    // layer so the gradient cannot erase the lock, the shell or the stage.
    saveLayerAlpha(x,y,r,b,alpha) {
      StudioMesh.flush();
      const parent=this.ctx, {width,height}=parent.canvas;
      const pixels=this.layers.pop() || document.createElement('canvas');
      if (pixels.width!==width || pixels.height!==height) {
        pixels.width=width; pixels.height=height;
      }
      this.ctx=pixels.getContext('2d');
      this.ctx.resetTransform();
      this.ctx.clearRect(0,0,width,height);
      this.ctx.setTransform(parent.getTransform());
      return this.stack.push({parent,alpha});
    }
    restore() {
      StudioMesh.flush();
      const layer=this.stack.pop();
      if (!layer) { this.ctx.restore(); return; }
      const image=this.ctx.canvas;
      this.ctx=layer.parent;
      this.ctx.save();
      this.ctx.resetTransform();
      this.ctx.globalAlpha=layer.alpha/255;
      this.ctx.drawImage(image,0,0);
      this.ctx.restore();
      this.layers.push(image);
    }
    restoreToCount(count) {
      while (this.stack.length>=count) this.restore();
    }
    clipPath(path) { StudioMesh.flush(); this.ctx.clip(path.shape,path.rule); }
    clipRect(x,y,r,b) { StudioMesh.flush(); this.ctx.clip(rectangle(x,y,r,b)); }
    clipOutRect(x,y,r,b) {
      StudioMesh.flush();
      const shape=rectangle(x,y,r,b);
      shape.rect(-8192,-8192,16384,16384);
      this.ctx.clip(shape,'evenodd');
    }
    drawPath(path,paint) { paint.draw(this.ctx,path.shape,path.rule); }
    drawLine(x,y,u,v,paint) {
      const line=new Path2D();
      line.moveTo(x,y); line.lineTo(u,v);
      paint.begin(this.ctx);
      this.ctx.stroke(line);
      this.ctx.restore();
    }
    drawRect(x,y,r,b,paint) {
      StudioMesh.flush();
      const shape=rectangle(x,y,r,b);
      this.ctx.save();
      if (paint.mode==='destination-in') this.ctx.clip(shape);
      paint.draw(this.ctx,shape);
      this.ctx.restore();
    }
    drawCircle(x,y,r,paint) {
      const circle=new Path2D();
      circle.arc(x,y,r,0,Math.PI*2);
      paint.draw(this.ctx,circle);
    }
    drawOval(x,y,r,b,paint) {
      const oval=new Path2D();
      oval.ellipse((x+r)*.5,(y+b)*.5,(r-x)*.5,(b-y)*.5,0,0,2*Math.PI);
      paint.draw(this.ctx,oval);
    }
    drawRoundRect(x,y,r,b,rx,ry,paint) {
      const shape=new Path2D();
      shape.roundRect(x,y,r-x,b-y,{x:rx,y:ry});
      paint.draw(this.ctx,shape);
    }
    drawText(text,x,y,paint) {
      paint.begin(this.ctx);
      this.ctx.font=paint.font;
      this.ctx.fillText(text,x,y);
      this.ctx.restore();
    }

    drawBitmap(image,x,y,paint) {
      const ctx=this.ctx;
      paint.begin(ctx);
      if (x===null) ctx.drawImage(image.surface,y.x,y.y,y.width,y.height);
      else ctx.drawImage(image.surface,x,y);
      ctx.restore();
    }
    drawRenderNode(layer) {
      StudioMesh.flush();
      const ctx=this.ctx, image=layer.frame.surface;
      ctx.save();
      const transform=ctx.getTransform(), scale=Math.hypot(transform.a,transform.b);
      ctx.filter='blur('+(layer.sigma*scale)+'px)';
      ctx.drawImage(image,layer.x,layer.y);
      ctx.restore();
    }
    drawVertices(mode,size,xy,start,uv,uvStart,colors,colorStart,indices,offset,count,paint) {
      StudioMesh.draw(this.ctx,xy,uv,colors,indices,offset,count,paint);
    }
  }
  Object.assign(globalThis,{StudioCanvas,StudioBlur,StudioNode});
})();
