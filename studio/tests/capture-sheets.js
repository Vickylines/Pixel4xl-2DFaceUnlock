// Loaded into the isolated renderer test page. Send only compressed
// pixels across the Playwright bridge, even during a long capture.
async function compress(pixels) {
  const stream=new CompressionStream('deflate');
  const writer=stream.writable.getWriter();
  const packed=new Response(stream.readable).arrayBuffer();
  await writer.write(pixels);
  await writer.close();
  const bytes=new Uint8Array(await packed);
  let text='';
  for(let i=0;i<bytes.length;i+=8192) text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
}

let cached;
function drawSamples({style,scene,frames,base}) {
  if(!base) cached=null;
  return Promise.all(frames.map(([ms],i)=>{
    cached=sampleLayer({style,scene,frames},i,cached);
    if(cached.drawing.stack.length) throw Error('Canvas stack at '+ms+' ms');
    return compress(cached.pixels);
  }));
}
