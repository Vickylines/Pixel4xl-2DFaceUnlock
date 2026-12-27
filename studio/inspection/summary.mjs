import './parity.js';

const {iou,mae}=MotionParity;
function reading(row) {
  return {sample:row.index+1,ms:row.ms,iou:iou(row),mae:mae(row)};
}
function fullRun(group) {
  const {rows,minimum,maximumError,slowest}=group;
  const sum=key=>rows.reduce((n,row)=>n+row[key],0);
  return {
    intersection:sum('overlap'),union:sum('union'),iou:group.iou,mae:group.mae,
    minimumIoU:reading(rows[minimum.index]),
    maximumError:reading(rows[maximumError.index]),
    slowest:reading(rows[slowest.index])
  };
}
function byStyle(current,prior) {
  const {trace,id,rows}=current;
  const stats={
    style:id,api:current.api,drawings:trace.drawings,
    matched:rows.length,droppedReports:trace.droppedReports,current:fullRun(current)
  };
  if(!prior) return stats;
  stats.previous=fullRun(prior);
  let gain=0;
  for(const row of rows) {
    const before=prior.rows[row.index],change=iou(row)-iou(before);
    if(change<=gain) continue;
    gain=change;
    const [ms,,totalNs,deadlineNs]=trace.frames[row.index];
    const counts=r=>({intersection:r.overlap,union:r.union,iou:iou(r),mae:mae(r)});
    stats.mostImproved={sample:row.index+1,ms,totalNs,deadlineNs,
      previous:counts(before),current:counts(row)};
  }
  return stats;
}

// A compact data source for documentation. The full export also includes
// all raw frame records, exact per-sample scores and reversible image layers.
export function summarize(sets) {
  const {scene,layout}=sets[0];
  return {
    sceneMs:scene,layout,alphaThreshold:MotionParity.threshold,
    browsers:sets.map(({engine,version,results,previous})=>({
      engine,version,styles:results.map((current,i)=>byStyle(current,previous?.[i]))
    }))
  };
}
