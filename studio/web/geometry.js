// Path2D handles rasterization. The command stream is also available to the
// two paths sampled by the renderer (stroke position and timing curve).
(() => {
  class StudioPath {
    constructor() {
      this.rule = 'nonzero';
      this.ops = [];
      this.rewind();
    }
    rewind() { this.shape = new Path2D(); this.ops.length = 0; }
    moveTo(x,y) { this.shape.moveTo(x,y); this.ops.push(0,x,y); }
    lineTo(x,y) { this.shape.lineTo(x,y); this.ops.push(1,x,y); }
    quadTo(a,b,x,y) { this.shape.quadraticCurveTo(a,b,x,y); this.ops.push(2,a,b,x,y); }
    cubicTo(a,b,c,d,x,y) { this.shape.bezierCurveTo(a,b,c,d,x,y); this.ops.push(3,a,b,c,d,x,y); }
    close() { this.shape.closePath(); }
    addRoundRect(x,y,r,b,rx,ry) { this.shape.roundRect(x,y,r-x,b-y,{x:rx,y:ry}); }
    set(other) {
      this.rule = other.rule;
      this.shape = new Path2D(other.shape);
      this.ops = other.ops.slice();
    }
    addPath(other) { this.shape.addPath(other.shape); this.ops.push(...other.ops); }
    setFillType(rule) { this.rule = rule; }
  }

  function trace(ops) {
    const xs = [], ys = [], distance = [];
    let len = 0, x = 0, y = 0;
    function record(a,b) {
      if (xs.length) len += Math.hypot(a-x,b-y);
      xs.push(x=a); ys.push(y=b); distance.push(len);
    }
    for (let i=0; i<ops.length;) {
      const degree=ops[i++], ax=ops[i++], ay=ops[i++];
      if (degree<2) { record(ax,ay); continue; }
      const bx=ops[i++], by=ops[i++];
      const ox=x, oy=y;
      if (degree===2) {
        for (let j=1; j<=64; j++) {
          const t=j/64, u=1-t;
          record(u*u*ox+2*t*u*ax+t*t*bx,u*u*oy+2*t*u*ay+t*t*by);
        }
        continue;
      }
      const cx=ops[i++], cy=ops[i++];
      for (let j=1; j<=96; j++) {
        const t=j/96, u=1-t, a=u*u*u, b=3*t*u*u, c=3*t*t*u, d=t*t*t;
        record(a*ox+b*ax+c*bx+d*cx,a*oy+b*ay+c*by+d*cy);
      }
    }
    return {xs,ys,distance,len};
  }

  // The first segment starts at point zero and ends at point one.
  function segment(values,n) {
    let lo=1, hi=values.length-1;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (values[mid]<n) lo=mid+1;
      else hi=mid;
    }
    return lo;
  }

  class StudioMeasure {
    constructor(path) { if (path) this.setPath(path); }
    setPath(path) { this.line=trace(path.ops); }
    getLength() { return this.line.len; }
    getPosTan(value,p,tangent) {
      const {xs,ys,distance,len}=this.line;
      const n=Math.min(len,Math.max(0,value)), i=segment(distance,n);
      const size=distance[i]-distance[i-1];
      const dx=(xs[i]-xs[i-1])/size, dy=(ys[i]-ys[i-1])/size;
      p[0]=xs[i-1]+dx*(n-distance[i-1]);
      p[1]=ys[i-1]+dy*(n-distance[i-1]);
      if (tangent) { tangent[0]=dx; tangent[1]=dy; }
    }
    getSegment(start,end,out,move) {
      if (end<=start) return false;
      const {xs,ys,distance}=this.line, a=segment(distance,start), b=segment(distance,end);
      const p=[];
      this.getPosTan(start,p);
      if (move) out.moveTo(p[0],p[1]);
      else out.lineTo(p[0],p[1]);
      for (let i=a; i<b; i++) out.lineTo(xs[i],ys[i]);
      this.getPosTan(end,p);
      out.lineTo(p[0],p[1]);
      return true;
    }
  }

  class StudioInterpolator {
    constructor(path) { this.curve=trace(path.ops); }
    getInterpolation(t) {
      const {xs,ys}=this.curve, i=segment(xs,t);
      const k=(t-xs[i-1])/(xs[i]-xs[i-1]);
      return ys[i-1]+k*(ys[i]-ys[i-1]);
    }
  }
  Object.assign(globalThis,{StudioPath,StudioMeasure,StudioInterpolator});
})();
