// The optional compact format uses the same frame table as the JDK-only export.
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import sharp from 'sharp';

const input = resolve(process.argv[2] || '../../showcase/build/motion.html');
const output = resolve(process.argv[3] || '../../showcase/build/motion-compact.html');
assert.notEqual(input, output);
const page = await readFile(input, 'utf8');
const marker = '<script type="application/json" id="recording">';
const start = page.indexOf(marker) + marker.length;
const end = page.indexOf('</script>', start);
assert.ok(start >= marker.length && end > start);
const recording = JSON.parse(page.slice(start, end));
sharp.cache(false);

async function compact(text) {
  const bytes = Buffer.from(text, 'base64');
  const compressed = await sharp(bytes).webp({lossless:true, effort:5}).toBuffer();
  const rgba = source => sharp(source).ensureAlpha().raw().toBuffer();
  const [old, current] = await Promise.all([rgba(bytes), rgba(compressed)]);
  assert.equal(current.length, old.length);
  for (let i = 0; i < old.length; i += 4) {
    // The codec may choose different RGB values behind fully transparent pixels.
    if (!old[i + 3] && !current[i + 3]) continue;
    assert.equal(current.readUInt32LE(i), old.readUInt32LE(i));
  }
  return compressed.toString('base64');
}

recording.base = await compact(recording.base);
for (const [i, data] of recording.images.entries()) recording.images[i] = await compact(data);
recording.mime = 'image/webp';
const result = page.slice(0, start) + JSON.stringify(recording) + page.slice(end);
await writeFile(output, result, 'utf8');
console.log(recording.frames.length + ' frames. Verified all visible pixels.');
console.log(Buffer.byteLength(page) + ' → ' + Buffer.byteLength(result) + ' bytes. ' + output);
