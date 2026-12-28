// Use a fixed clock so a one-millisecond change moves the event band, not the samples.
class PulseZoom {
  constructor(root,rounds,activate) {
    this.root=root;
    this.rounds=rounds;
    const first=rounds[0][0].scene,last=rounds[0].at(-1).scene;
    const middle=(first.retry+last.retry)/2;
    this.left=middle-80;
    this.right=middle+80;
    const scale=root.querySelector('.times');
    scale.firstElementChild.textContent=this.left+' ms';
    scale.lastElementChild.textContent=this.right+' ms';
    this.window=scale.querySelector('b');
    this.caption=root.querySelector('h2');
    this.detail=root.querySelector('.context');
    this.buttons=Array.from({length:rounds.length+2},(_,i)=>{
      const button=document.createElement('button');
      const label=document.createElement('strong');
      const track=document.createElement('span');
      const result=document.createElement('span');
      const android=i<rounds.length;
      track.className='track';
      track.setAttribute('aria-hidden','true');
      label.textContent=android?'第 '+(i+1)+' 轮':i===rounds.length?'等间隔':'对齐事件';
      button.classList.toggle('exported',!android);
      button.onclick=()=>activate(i);
      button.append(label,track,result);
      root.querySelector('.ruler').append(button);
      return {button,label,track,result};
    });
  }

  update({style,name,index,round,row,fps}) {
    const {scene,rows}=this.rounds[round][index];
    const start=fps===15?4:6;
    const samples=this.rounds.map(run=>run[index].rows[style]).concat(rows.slice(start,start+2));
    const percent=at=>100*(at-this.left)/(this.right-this.left)+'%';
    this.window.textContent=scene.retry+' – '+scene.success+' ms';
    this.caption.textContent=name+'三轮实测与 '+fps+' fps 动图';
    this.root.style.setProperty('--begin',percent(scene.retry));
    this.root.style.setProperty('--end',percent(scene.success));
    const active=row<4?round:this.rounds.length+row%2;
    this.buttons.forEach(({button,label,track,result},i)=>{
      const {match,positions}=samples[i];
      const marks=[];
      const times=[];
      for(const [j,at] of positions.entries()) {
        if(at<this.left || at>this.right) continue;
        const tick=document.createElement('i');
        tick.style.left=percent(at);
        tick.classList.toggle('inside',at>=scene.retry && at<scene.success);
        tick.title='第 '+(j+1)+' 帧　'+at+' ms';
        times.push(at);
        marks.push(tick);
      }
      track.replaceChildren(...marks);
      const gap=positions[match.after]-positions[match.before];
      const text=match.count?(match.delay?'晚 '+match.delay+' ms':'起点命中'):'跨 '+gap+' ms';
      button.setAttribute('aria-pressed',String(i===active));
      button.setAttribute('aria-label',label.textContent+'，'+text+'，帧起点 '+times.join('、')+' 毫秒');
      result.textContent=text;
      if(i===active) {
        const pair=match.count?'第 '+(match.index+1)+' 帧落在 '+positions[match.index]+' ms。':
          positions[match.before]+' ms 到 '+positions[match.after]+' ms 相隔 '+gap+' ms，跨过重试。';
        this.detail.textContent=label.textContent+'　'+pair;
      }
    });
  }
}
