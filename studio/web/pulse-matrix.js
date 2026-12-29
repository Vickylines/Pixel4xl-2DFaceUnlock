// One tab stop in the grid. Arrow keys move between start times and
// sources. The range input provides the same 17 choices on narrow screens.
class PulseMatrix {
  constructor(root,columns,labels,select,summary) {
    this.summary=summary;
    root.classList.toggle('combined',!!summary);
    root.setAttribute('aria-label',summary?'各起点采到重试的轮数':'四款动画实测和两种动图采样方式');
    const add=(parent,tag,text,cls='')=>{
      const el=document.createElement(tag);
      el.textContent=text;
      el.className=cls;
      parent.append(el);
      return el;
    };
    root.replaceChildren();
    const header=add(root,'div','','row heading');
    add(header,'span','采样来源');
    this.heads=columns.map((item,i)=>add(header,'span',i));
    add(header,'span',summary?'次数':'采到');
    this.rows=(summary?labels.slice(0,summary.counts.length):labels).map((label,row)=>{
      const base=add(root,'div','',row<4?'row':'row export');
      add(base,'strong',label);
      const name=row<4?label:'动图 '+label;
      const buttons=columns.map((column,index)=>{
        const {value,description,cls}=summary?
          PulseMatrix.count(summary.counts[row][index],summary.total):
          PulseMatrix.delay(column.rows[row]);
        const text=name+'，推迟 '+index+' 毫秒，'+description;
        const button=add(base,'button',value,cls);
        button.dataset.source=String(row);
        button.dataset.shift=String(index);
        button.title=text;
        button.setAttribute('aria-label',text);
        button.tabIndex=-1;
        button.onclick=()=>select(row,index);
        button.onkeydown=event=>{
          const visible=this.visible;
          const at=visible.indexOf(row);
          let to=index,next=row;
          switch(event.key) {
            case 'ArrowLeft': to--;break;
            case 'ArrowRight': to++;break;
            case 'ArrowUp': next=visible[Math.max(at-1,0)];break;
            case 'ArrowDown': next=visible[Math.min(at+1,visible.length-1)];break;
            case 'Home': to=0;break;
            case 'End': to=columns.length-1;break;
            default:return;
          }
          event.preventDefault();
          to=Math.max(0,Math.min(columns.length-1,to));
          select(next,to);
          this.rows[next].buttons[to].focus();
        };
        return button;
      });
      const hits=summary?summary.counts[row].reduce((a,b)=>a+b,0):
        columns.filter(c=>c.rows[row].match.count).length;
      add(base,'small',hits+' / '+columns.length*(summary?.total??1));
      return {base,buttons,hits};
    });
  }

  static count(n,total) {
    return {value:String(n),description:total+' 次中采到 '+n+' 次',
      cls:n===total?'exact':n?'mixed':''};
  }

  static delay({match,fps}) {
    const status=match.count?match.delay?'延迟 +'+match.delay+' 毫秒':'起点命中，延迟 0 毫秒':'跨过区间';
    return {value:match.count?match.delay?'+'+match.delay:'0':'—',
      cls:match.count?match.delay?'hit':'exact':'',
      description:(fps?fps+' fps，':'')+status};
  }

  update(row,index,fps) {
    this.visible=this.summary?[0,1,2,3]:fps===15?[0,1,2,3,4,5]:[0,1,2,3,6,7];
    this.heads.forEach((h,i)=>h.classList.toggle('chosen',i===index));
    this.rows.forEach(({base,buttons},r)=>{
      base.hidden=!this.visible.includes(r);
      base.classList.toggle('chosen',row===r);
      buttons.forEach((button,i)=>{
        const current=row===r && i===index;
        button.tabIndex=current?0:-1;
        button.classList.toggle('column',i===index);
        button.setAttribute('aria-pressed',String(current));
      });
    });
  }
}
