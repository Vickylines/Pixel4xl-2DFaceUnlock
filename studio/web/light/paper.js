// Three small procedural prints. The seed, colors and layout also determine
// the background used for the numeric scan and the full-size contact sheet.
globalThis.LightPaper=(()=>{
  const {width:W,height:H}=LightMeter;
  const names=['暮港','雪岭','月湾'];
  function board() {
    const c=document.createElement('canvas');
    c.width=W;
    c.height=H;
    return c;
  }
  function print(id) {
    const sheet=board(),c=sheet.getContext('2d',{willReadFrequently:true});
    let seed=127913+id*613;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const range=(a,b)=>a+random()*(b-a);
    function fill(x,y,w,h,color) {
      c.fillStyle=color;
      c.fillRect(x,y,w,h);
    }
    function gradient(top,btm,stops) {
      const g=c.createLinearGradient(0,top,0,btm);
      for(const [at,color] of stops) g.addColorStop(at,color);
      return g;
    }
    function line(x,y,a,b,color,size=1) {
      c.beginPath();c.moveTo(x,y);c.lineTo(a,b);
      c.lineWidth=size;c.strokeStyle=color;c.stroke();
    }
    function path(color,pts) {
      c.beginPath();
      for(const [x,y] of pts)c.lineTo(x,y);
      c.closePath();c.fillStyle=color;c.fill();
    }
    function circle(x,y,r,color) {
      c.beginPath();c.arc(x,y,r,0,2*Math.PI);
      c.fillStyle=color;c.fill();
    }
    function glow(x,y,r,color) {
      const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
      fill(x-r,y-r,r*2,r*2,g);
    }
    function edge(points,roughness=1) {
      const pts=[points[0]];
      function step(x,y,a,b) {
        if(a-x<4) {pts.push([a,b]);return;}
        const t=range(.35,.65),u=x+t*(a-x),v=y+(b-y)*t+range(-1,1)*roughness*Math.sqrt(a-x);
        step(x,y,u,v);step(u,v,a,b);
      }
      for(let i=1;i<points.length;i++) step(...points[i-1],...points[i]);
      return pts;
    }
    function ridge(color,base,points,size=1) {
      const pts=edge(points,size);
      path(color,[[points[0][0],base],...pts,[points.at(-1)[0],base]]);
      return pts;
    }
    function streaks(x,y,extent,span,n,tint) {
      for(let i=0;i<n;i++) {
        const a=x+range(-1,1)*extent,b=y+range(-1,1)*span;
        const len=range(.1,1)*extent;
        path(tint,[[a-len,b],[a,b-range(1,4)],[a+len*.41,b+.5]]);
      }
    }
    function birds(x,y,span,n,tint) {
      for(let i=0;i<n;i++) {
        const a=x+range(-span,span),b=y+range(-span,span)*.47,s=range(7,18);
        path(tint,[[a-s,b-s*.38],[a-s*.48,b-s*.31],[a,b],[a+s*.74,b-s*.51],
          [a+s,b-s*.46],[a,b+s*.22]]);
      }
    }
    function pine(x,y,h,color) {
      fill(x-h*.012,y-h,h*.024,h,color);
      for(let j=0;j<9;j++) {
        const t=j/9,at=y-h+h*(.21+.7*t),d=h*(.046+t*.12);
        path(color,[[x,at-h*.21],[x+d*.66,at-h*.06],[x+d*range(.78,1.22),at],
          [x,at-h*.017],[x-d*range(.78,1.22),at],[x-d*.7,at-h*.08]]);
      }
    }
    function forest(points,color,max) {
      for(const [x,y] of points) pine(x,y+7,range(.23,1)*max,color);
    }
    function ripples(y,at,tint,glitter) {
      for(let i=0;i<2580;i++) {
        const k=random(),b=y+k*(H-y),len=range(2,21)*(.4+2*k);
        const a=range(0,W);
        fill(a,b,len,range(.5,1+3*k),tint);
        if(i>760) continue;
        const x=at+(random()+random()-1)*(42+170*k);
        fill(x-len*.5,b,len,range(.7,3),glitter);
      }
    }
    function boat(x,y,s,color,lit) {
      c.save();c.translate(x,y);c.scale(s,s);
      path(color,[[-66,-8],[57,-8],[43,2],[-49,2]]);
      fill(-28,-22,35,15,color);
      fill(-37,-24,46,3,color);
      fill(-23,-19,9,7,lit);fill(-10,-19,9,7,lit);
      fill(14,-77,2,70,color);
      line(14,-74,54,-7,color);
      line(14,-73,-37,-23,color);
      path('#de5133',[[16,-73],[39,-68],[16,-63]]);
      for(let i=0;i<12;i++)fill(range(-48,32),range(4,29),range(11,26),1,color);
      c.restore();
    }
    function harbor() {
      const horizon=866;
      fill(0,0,W,H,gradient(0,horizon,[[0,'#42587d'],[.21,'#d68b80'],[.48,'#ffbb7d'],[.77,'#ffe8ab'],[1,'#ff9970']]));
      glow(477,522,278,'#ffec8da6');
      circle(477,522,119,'#fff1bf');
      streaks(109,436,180,32,13,'#fff5d036');
      streaks(658,525,126,17,12,'#fcce8eaa');
      streaks(403,612,173,10,12,'#f9c68168');
      birds(171,565,110,7,'#343042');
      ridge('#f59c69',horizon,[[0,637],[82,676],[128,651],[240,723],[418,749],[577,688],[645,694],[720,631]],1.5);
      ridge('#ce7162',horizon,[[0,702],[151,723],[288,755],[366,799],[513,792],[624,728],[720,720]],1.15);
      ridge('#945061',horizon,[[0,707],[123,730],[197,798],[378,825],[426,856],[565,827],[658,778],[720,762]],1);
      fill(0,horizon,W,H-horizon,gradient(horizon,H,[[0,'#ffa86b'],[.33,'#c26462'],[.69,'#514063'],[1,'#232943']]));
      ripples(horizon,477,'#321b4a25','#ffe792ae');
      ridge('#493957',887,[[511,887],[554,872],[593,845],[628,843],[683,802],[720,797]],1.2);
      for(let i=0;i<20;i++) {
        const x=range(590,720),y=range(838,854);
        fill(x,y,range(8,25),26,'#493957');
        if(i%3)fill(x+4,y+5,4,5,'#f8ad65');
      }
      const land=ridge('#2d2a46',953,[[0,725],[57,761],[132,807],[209,824],[237,842],[284,903],[345,951]],1.8);
      forest(land.slice(0,21),'#2d2a46',64);
      // Western light.
      path('#ffdaa0',[[161,811],[171,684],[193,684],[205,833]]);
      path('#a24b46',[[184,684],[193,684],[205,831],[188,831]]);
      path('#ca4f37',[[166,748],[168,720],[197,720],[200,748]]);
      path('#852f36',[[186,748],[185,720],[197,720],[200,748]]);
      fill(178,770,5,15,'#412638');fill(178,696,5,11,'#412638');
      fill(161,672,42,11,'#292841');fill(167,650,30,23,'#3c2e43');
      fill(171,653,22,17,'#fff8b0');fill(181,653,2,17,'#573045');
      path('#722a33',[[159,650],[182,634],[204,650]]);fill(181,619,2,22,'#3f253e');
      for(let x=158;x<=206;x+=8) fill(x,663,1.6,11,'#252740');
      fill(158,662,49,2,'#252740');
      glow(182,660,41,'#ffec905c');
      ridge('#20243c',954,[[0,782],[96,788],[209,821],[254,919],[290,928],[301,954]],1.4);
      boat(528,1028,.82,'#232337','#ffd180');
      boat(385,975,.27,'#3d2944','#ffe799');
      ridge('#242744',H,[[0,1097],[42,1121],[198,1212],[269,1217],[349,1331],[554,1432],[722,1455]],2.1);
      const trees=ridge('#121e36',H,[[190,1452],[393,1366],[523,1255],[605,1248],[722,1132]],2.4);
      forest(trees,'#121e36',65);
      for(let i=0;i<33;i++) {
        const x=range(-6,245);pine(x,1241+x*.65,range(71,265)*(1-x/310),'#101c31');
      }
      ridge('#101c31',H,[[0,1229],[196,1269],[401,1448],[720,1450]],2);
    }

    function alpine() {
      fill(0,0,W,H,gradient(0,H,[[0,'#6789a5'],[.24,'#acd0dc'],[.52,'#fff1c7'],[1,'#e6f2f8']]));
      streaks(542,310,203,42,19,'#fff9e04b');
      streaks(65,411,198,38,9,'#fffce783');
      glow(181,469,161,'#fffbdd8e');
      circle(181,469,84,'#fff5d9');
      ridge('#dae1da',H,[[0,641],[263,602],[347,639],[488,523],[546,559],[635,503],[720,552]],2.6);
      function crag(x,y,w,base,ice,face,shade) {
        const profile=edge([[x-w,y+338],[x-w*.75,y+214],[x-w*.49,y+183],[x,y],
          [x+w*.16,y+80],[x+w*.23,y+66],[x+w*.52,y+205],[x+w,y+308]],1.6);
        path(face,[...profile,[x+w,base],[x-w,base]]);
        const crest=edge([[x,y],[x+w*.034,y+95],[x+w*.142,y+179],[x+w*.18,y+338]],1);
        path(shade,[...crest,[x+w*.41,base],[x+w,base],...profile.filter(p=>p[0]>x).reverse()]);
        for(let i=3;i<profile.length;i+=3) {
          const [a,b]=profile[i],[u,v]=profile[i-3],d=range(37,159);
          path(a>x?'#a9c9dc':ice,[[u,v],[a,b],[a-d*.12,b+d*.38],[u+d*.16,b+d*.55],[a-d*.45,b+d],
            [u-d*.09,b+d*.29],[u-d*.23,b+d*.4]]);
        }
      }
      crag(88,604,351,1140,'#fff2df','#a4bace','#6a8eb0');
      crag(447,424,416,1160,'#fff6e7','#92b2ca','#406087');
      crag(704,583,286,1075,'#f6faf8','#7898b6','#36517b');
      ridge('#486989',H,[[0,692],[74,769],[182,798],[269,902],[398,897],[555,817],[720,806]],2.6);
      fill(0,748,W,264,gradient(748,1012,[[0,'#c7e6ef00'],[1,'#bfdceb']]));
      const far=ridge('#6187a2',H,[[0,855],[145,927],[287,963],[379,1016],[542,1032],[720,929]],1);
      forest(far,'#6187a2',33);
      fill(0,839,W,398,gradient(839,1237,[[0,'#e9f7ff00'],[.5,'#c4e1efce'],[1,'#f7f2e4']]));
      const middle=ridge('#284968',H,[[0,1195],[181,1174],[322,1127],[566,1030],[720,923]],1.4);
      forest(middle,'#284968',68);
      fill(0,1013,W,410,gradient(1013,1423,[[0,'#7896b000'],[1,'#94abc5']]));
      function cabin(x,y,s) {
        c.save();c.translate(x,y);c.scale(s,s);
        line(-9,4,8,-4,'#212936',6);
        line(1,0,9,20,'#121d2e',3);line(9,20,1,33,'#121d2e',3);
        path('#ae3023',[[-34,33],[32,33],[38,64],[29,91],[-29,91],[-38,64]]);
        path('#f34f31',[[-34,33],[16,33],[16,91],[-29,91],[-38,64]]);
        fill(-36,33,69,5,'#263648');
        path('#193450',[[-33,43],[31,43],[33,63],[-35,63]]);
        fill(-26,43,6,20,'#5da4c6');fill(-10,43,3,20,'#ff723b');fill(14,43,4,20,'#bc3219');
        fill(-35,72,70,2,'#ffb06b');fill(-24,91,50,4,'#162838');c.restore();
      }
      line(-6,1042,726,766,'#20354b',2.5);
      line(-6,1056,726,780,'#20354b',1.5);
      cabin(579,821,.49);cabin(193,967,1.12);
      const near=ridge('#122e47',H,[[0,1048],[148,1187],[270,1205],[454,1291],[546,1353],[720,1280]],1.7);
      forest(near,'#122e47',90);
      for(let i=0;i<20;i++){
        const x=range(0,720);
        pine(x,range(1326,1490),range(146,384)*(Math.abs(x-370)/500+.44),'#0c1f35');
      }
      ridge('#0c1f35',H,[[0,1310],[192,1354],[464,1398],[720,1337]],1);
    }

    function moon() {
      const horizon=938;
      fill(0,0,W,H,gradient(0,horizon,[[0,'#08132a'],[.42,'#183850'],[.77,'#407b86'],[1,'#f6be8c']]));
      for(let i=0;i<338;i++) {
        const x=range(0,W),y=range(14,696),d=range(.22,1.7);
        circle(x,y,d,'#fff7eab2');
        if(i%33===0) {
          line(x-4,y,x+4,y,'#caeeff94',1);
          line(x,y-6,x,y+6,'#caeeffba',1);
        }
      }
      glow(238,616,308,'#c9f4de5e');
      circle(238,616,138,'#fff2ca');
      streaks(98,661,211,26,14,'#80acb88f');
      streaks(432,711,194,17,12,'#4d81867c');
      ridge('#52878b',horizon,[[0,738],[52,772],[164,753],[288,797],[496,694],[642,743],[720,653]],2.2);
      ridge('#285566',horizon,[[0,713],[163,782],[324,865],[477,819],[562,766],[720,748]],1.8);
      ridge('#1b3a52',horizon,[[0,824],[83,807],[172,843],[301,901],[394,897],[533,864],[720,844]],1.3);
      fill(0,horizon,W,H-horizon,gradient(horizon,H,[[0,'#658e9a'],[.38,'#265167'],[.75,'#112a41'],[1,'#131f39']]));
      ripples(horizon,221,'#7cd9db29','#ecdfb38a');
      // A train crosses the bay between two tunnels.
      for(let x=6;x<760;x+=77) {
        fill(x,907,9,87,'#101c30');
        for(let i=0;i<8;i++) fill(x+range(-5,4),range(997,1028),range(6,15),2,'#071826ae');
      }
      fill(0,908,W,11,'#101c30');
      for(let x=71;x<488;x+=84) {
        fill(x,886,82,22,'#f1a263');fill(x,903,82,5,'#3d2835');
        for(let k=0;k<6;k++) {
          fill(x+k*13+4,890,9,10,'#fff4b3');
          glow(x+k*13+8,894,17,'#ffc96554');
        }
      }
      glow(490,896,76,'#ffab4870');
      const cliff=ridge('#102238',1022,[[467,1023],[562,955],[628,812],[723,762]],1.8);
      forest(cliff,'#102238',64);
      const left=ridge('#0f2038',1085,[[0,773],[49,842],[72,945],[176,1085]],2);
      forest(left,'#0f2038',49);
      const near=ridge('#07192a',H,[[0,1011],[49,1093],[165,1258],[338,1312],[480,1184],[719,1065],[721,1060]],2);
      forest(near,'#07192a',75);
      pine(594,1294,315,'#07192a');
      pine(682,1349,456,'#07192a');
      pine(61,1200,297,'#07192a');
      for(let i=0;i<37;i++) {
        const x=range(0,W),y=range(1178,1429);
        circle(x,y,range(.75,3),'#cbdba1');
        glow(x,y,range(4,18),'#a3ffa652');
      }
    }
    [harbor,alpine,moon][id]();
    const image=c.getImageData(0,0,W,H);
    const rgba=image.data;
    for(let i=0;i<rgba.length;i+=4) {
      const n=Math.round((random()+random()-1)*12);
      for(let j=i;j<i+3;j++) rgba[j]+=n;
    }
    c.putImageData(image,0,0);
    return {sheet,map:LightMeter.surface(rgba)};
  }
  return {board,print,names};
})();
