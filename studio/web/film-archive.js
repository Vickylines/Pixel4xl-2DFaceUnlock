globalThis.MotionFilmArchive=(()=>{
  const base64=blob=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });

  // Each data block is inert HTML and holds at most 384 KiB of one APNG.
  // This keeps the original compressed bytes, even if the local browser
  // uses a different canvas renderer. No paths or file names are stored.
  async function pack(html,files,signal,encode=base64) {
    const target=html.indexOf('<script id="setting"');
    const parts=[html.slice(0,target)];
    const step=384*1024;
    for(const [i,file] of files.entries()) {
      for(let offset=0;offset<file.size;offset+=step) {
        signal.throwIfAborted();
        const bytes=await encode(file.slice(offset,offset+step));
        parts.push('<script type="application/octet-stream" data-motion-png="'+i+'">',bytes,'<\/script>');
      }
    }
    signal.throwIfAborted();
    parts.push(html.slice(target));
    return new Blob(parts,{type:'text/html;charset=utf-8'});
  }

  // Remove the blocks before the editor takes its reusable HTML snapshot.
  // Saving another comparison, or a plain editable clip, never carries the
  // previous pair forward.
  function take() {
    const parts=[[],[]];
    for(const tag of document.querySelectorAll('script[data-motion-png]')) {
      const text=atob(tag.textContent);
      const bytes=new Uint8Array(text.length);
      for(let i=0;i<text.length;i++) bytes[i]=text.charCodeAt(i);
      parts[Number(tag.dataset.motionPng)].push(bytes);
      tag.remove();
    }
    return parts.map(blocks=>new Blob(blocks,{type:'image/png'}));
  }
  return {pack,take};
})();
