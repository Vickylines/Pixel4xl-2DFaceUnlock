import {renderer,source,hints,licenseText} from './code.mjs';

export async function lighting() {
  const files=['raster','light/meter','light/frames','light/paper','light/crop','light/pictures','light/viewer'];
  const code=[await renderer(),...await Promise.all(files.map(f=>source('web/'+f+'.js')))].join('\n;\n');
  const css=await hints()+'\n'+await source('web/light/page.css');
  const licenses=await licenseText();
  return (await source('web/light/page.html'))
    .replace('/* sheet */',()=>css)
    .replace('<!-- notices -->',()=>licenses)
    .replace('/* code */',()=>code.replace(/<\/script/gi,'<\\/script'));
}
