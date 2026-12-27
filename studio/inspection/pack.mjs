import {readFile,writeFile} from 'node:fs/promises';
import {assemble} from './assemble.mjs';
import {writeViewer} from './document.mjs';
import {summarize} from './summary.mjs';

const engines=process.argv.slice(2);
const reuse=engines[0]==='--reuse';
const data=reuse ? JSON.parse(await readFile('reports/packets.json')) :
  await assemble(engines.length?engines:['chromium']);
if(!reuse) await writeFile('reports/packets.json',JSON.stringify(data));
await writeFile('reports/scene-comparison.json',JSON.stringify(summarize(data.sets),null,2)+'\n');
await writeViewer({
  data,sources:data.sets[0].results.map(item=>item.trace),
  run:"openInspection(JSON.parse(document.getElementById('recording').textContent));",
  path:'reports/inspection.html'
});
