import {readFile} from 'node:fs/promises';

export function source(name) {
  return readFile(new URL(name,import.meta.url),'utf8');
}

export async function hints() {
  const data=await readFile(new URL('type/hints.woff2',import.meta.url));
  return '@font-face{font-family:StudioHint;font-style:normal;font-weight:500;src:url(data:font/woff2;base64,'+
    data.toString('base64')+') format("woff2")}';
}

export async function renderer(directory='web') {
  const layers=await Promise.all(['geometry','paint','mesh','canvas'].map(name=>source(directory+'/'+name+'.js')));
  const body=await source('build/generated/teavm/js/motion.js');
  return layers.join('\n')+'\nwindow.art=((exports)=>{\n'+body+'\nreturn exports;})({});';
}
