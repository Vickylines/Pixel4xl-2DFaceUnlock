import {readFile} from 'node:fs/promises';

export function source(name) {
  return readFile(new URL(name,import.meta.url),'utf8');
}

export async function hints() {
  const data=await readFile(new URL('type/hints.woff2',import.meta.url));
  return '@font-face{font-family:StudioHint;font-style:normal;font-weight:500;src:url(data:font/woff2;base64,'+
    data.toString('base64')+') format("woff2")}';
}

export async function canvasAdapters(directory='web') {
  const layers=await Promise.all(['geometry','paint','mesh','canvas'].map(name=>source(directory+'/'+name+'.js')));
  return layers.join('\n');
}

export async function compiledArt() {
  const body=await source('build/generated/teavm/js/motion.js');
  return '((exports)=>{\n'+body+'\nreturn exports;})({})';
}

export async function renderer(directory='web') {
  return await canvasAdapters(directory)+'\nwindow.art='+await compiledArt()+';';
}

export async function licenseText() {
  const notices=[
    ['Pixel4xl-2DFaceUnlock / MIT','../LICENSE'],
    ['TeaVM 0.17.1 / Apache 2.0','type/Apache-2.0.txt'],
    ['Noto Sans SC / SIL Open Font License 1.1','type/OFL.txt']
  ];
  const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const license=await Promise.all(notices.map(async ([item,path])=>
    '<details><summary>'+item+'</summary><pre>'+escape(await source(path))+'</pre></details>'));
  return license.join('\n');
}
