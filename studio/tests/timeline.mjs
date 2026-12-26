import assert from 'node:assert/strict';
import {source} from '../code.mjs';
import {launch,loadArt,engine} from './support.mjs';

const browser=await launch();
try {
  const page=await loadArt(browser);
  const result=await page.evaluate(table=>{
    const cases={},maxima=Array(6).fill(0);
    const failures=[];
    const tolerance=[0,1e-5,1e-6,.002,0,0];
    const rows=table.trim().split(/\r?\n/).slice(1);
    for (const row of rows) {
      const [name,...tokens]=row.split(',');
      const [i,ms,f,r,s,motion,...expect]=tokens.map(Number);
      art.sample(i,ms,f,r,s,motion===1);
      const actual=[art.state(),art.phase(),art.progress(),art.age(),art.duration(),art.retryFrom()];
      const error=actual.map((v,k)=>Math.abs(v-expect[k]));
      if(error.some((n,k)=>!(n<=tolerance[k])) && failures.length<4) failures.push({row,actual});
      error.forEach((n,k)=>maxima[k]=Math.max(maxima[k],n));
      cases[name]=(cases[name]||0)+1;
    }
    return {samples:rows.length,cases,maxima,failures};
  },await source('build/timeline.csv'));
  console.log(engine,result.samples,JSON.stringify(result.cases));
  console.log('max error',result.maxima);
  for(const failure of result.failures) console.log(JSON.stringify(failure));
  assert.equal(result.samples,4*(7101+4081+3401+4002));
  assert.equal(result.failures.length,0);
} finally {await browser.close();}
