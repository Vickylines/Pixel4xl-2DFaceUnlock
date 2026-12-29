import {readFile} from 'node:fs/promises';
import {source} from './code.mjs';

export async function holdStudy(records) {
  const [page,style,model,view]=await Promise.all(['html','css','js','view'].map(
    type=>source(type==='view'?'web/hold-view.js':'web/hold.'+type)));
  const second=await Promise.all(['webkit','firefox','chromium'].map(async name=>
    JSON.parse(await source('samples/film/round-two/'+name+'.json'))));
  const repeat=await source('web/repeat.js');
  const images=await Promise.all([29,30,31].map(n=>
    readFile(new URL('samples/film/crop-'+n+'.png',import.meta.url),'base64')));
  return page.replace('/* style */',()=>style)
    .replace('__records__',()=>JSON.stringify(records).replaceAll('<','\\u003c'))
    .replace('__measured__',()=>JSON.stringify(second).replaceAll('<','\\u003c'))
    .replace(/src="frame-(\d+)"/g,(_,i)=>'src="data:image/png;base64,'+images[Number(i)-29]+'"')
    .replace('/* code */',()=>model+'\n'+repeat+'\n'+view);
}
