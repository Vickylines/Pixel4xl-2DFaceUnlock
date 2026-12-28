import {source,renderer,hints,licenseText} from './code.mjs';

export async function pulseStudy(studio) {
  const js=['scenario','motion-data','sampling','coverage','raster','pulse-model','pulse-matrix','pulse-zoom','pulse'];
  const scripts=[await renderer(),await source('../showcase/inspection/trace.js'),
    ...await Promise.all(js.map(name=>source('web/'+name+'.js')))].join('\n;\n');
  async function readRound(round) {
    const load=async index=>{
      const file='samples/pulse/'+round+'/'+String(index).padStart(2,'0')+'.json';
      const group=JSON.parse(await source(file));
      const {traces,selection,point}=MotionData.comparisonFrom(group,650);
      return MotionData.comparisonOf(traces,traces[selection],point);
    };
    return Promise.all(Array.from({length:17},(_,index)=>load(index)));
  }
  const groups=await Promise.all([1,2,3].map(readRound));
  const data=value=>JSON.stringify(value).replaceAll('<','\\u003c');
  const css=await hints()+'\n'+await source('web/pulse.css');
  const license=await licenseText();
  return (await source('web/pulse.html'))
    .replace('/* study-style */',()=>css)
    .replace('<!-- notices -->',()=>license)
    .replace('id="runs">[]',()=>'id="runs">'+data(groups))
    .replace('id="studio">""',()=>'id="studio">'+data(studio))
    .replace('/* study-app */',()=>scripts.replace(/<\/script/gi,'<\\/script'));
}
