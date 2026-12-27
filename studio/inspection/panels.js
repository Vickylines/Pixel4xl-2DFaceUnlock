class ComparedImages {
  constructor(hasBaseline) {
    this.pictures=document.querySelector('.pictures');
    this.legend=document.getElementById('legend');
    this.pinButton=document.getElementById('pin');
    const template=document.getElementById('panel');
    this.items=[];
    const names=hasBaseline?[['android','Android'],['previous','原版'],['current','当前']]:
      [['android','Android 参考'],['current','浏览器']];
    for(const [tone,label] of names) {
      const figure=template.content.firstElementChild.cloneNode(true);
      figure.dataset.tone=tone;
      figure.querySelector('figcaption').textContent=label;
      const canvas=figure.querySelector('canvas');
      const point=e=>inspectPixels.coords(canvas,e,this.view);
      canvas.onpointermove=e=>{
        if(this.view && !this.pin && e.pointerType==='mouse') this.inspect(point(e));
      };
      canvas.onpointerleave=()=>this.inspect(this.pin);
      canvas.onclick=e=>{
        if(!this.view) return;
        this.pin=point(e);
        this.inspect(this.pin);
      };
      this.items.push({figure,canvas,label});
      this.pictures.append(figure);
    }
    this.pinButton.onclick=()=>{
      if(!this.view) return;
      const middle={x:Math.floor((186-this.view.dx)/this.view.scale),y:Math.floor((129-this.view.dy)/this.view.scale)};
      this.pin=this.pin?null:middle;
      this.paint();
    };
    document.getElementById('zoom').onchange=()=>this.paint();
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && this.pin) {
        this.pin=null;
        this.inspect(null);
        this.paint();
      }
    });
  }

  inspect(point) {
    if(!this.view) return;
    this.pictures.classList.toggle('inspect',!!point);
    this.pinButton.setAttribute('aria-pressed',!!this.pin);
    this.pinButton.textContent=point?'RGBA  ('+point.x+', '+point.y+')'+(this.pin?'　取消固定':''):'点画面固定像素';
    for(const {figure,data} of this.items) inspectPixels.crosshair(figure,point,this.view,data);
  }

  present(native,versions,mode) {
    const messages=[
      '按采样时刻重绘，点图读取原始颜色',
      '<span class="dot" style="--tone:#ffa14e">比 Android 少</span><span class="dot" style="--tone:#58e2ff">比 Android 多</span>',
      '<span class="dot" style="--tone:#ff9945">任一通道相差至少 12 级</span>'
    ];
    this.legend.innerHTML=messages[mode];
    this.items.forEach((item,i)=>{
      const {figure,label}=item;
      const version=versions[i-1];
      const data=inspectPixels.sample(native,i?MotionParity.difference(native,version.delta):native,i || mode===2?mode:0);
      item.data=data;
      item.headline=i?(mode===2?MotionParity.mae(version.row).toFixed(3):
        (100*MotionParity.iou(version.row)).toFixed(2)+'%'):data.area.toLocaleString('en-US')+' px';
      item.detail=i?(mode===2?'标记 '+data.marked+' px':mode===1?'少 '+data.lost+'　多 '+data.extra:'前景交并比'):'前景面积';
      figure.querySelector('b').textContent=item.headline;
      figure.querySelector('span').textContent=item.detail;
      item.canvas.setAttribute('aria-label',label+' '+item.headline+' '+item.detail);
    });
    this.paint();
  }

  paint() {
    if(!this.items[0].data) return;
    const zoom=Number(document.getElementById('zoom').value);
    this.view=inspectPixels.frame(this.items[0].data.pixels,zoom,this.pin);
    for(const item of this.items) inspectPixels.draw(item.canvas,item.data.image,this.view);
    this.inspect(this.pin);
  }
}
