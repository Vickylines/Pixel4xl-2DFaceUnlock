// These are the style IDs encoded by AnimationStyle, in the same order as the four panels.
globalThis.MotionTrace = (() => {
  const ids = [0, 1, 5, 6];
  const columns = ['positionMs', 'offsetNs', 'totalNs', 'deadlineNs', 'drawNs', 'gpuNs'];
  const times = Array.from({length:213}, (_, i) => Math.round(i * 1000 / 30));
  const maxFiles = 8, maxFileBytes = 2 * 1024 * 1024;

  // Compare the actual, rounded Android capture times. A frame at 7.100 s uses the last
  // available picture at 7.067 s and still retains its original measurement timestamp.
  function nearest(sequence, ms) {
    let lo = 0, hi = sequence.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (sequence[mid] < ms) lo = mid + 1;
      else hi = mid;
    }
    return lo && ms - sequence[lo - 1] <= sequence[lo] - ms ? lo - 1 : lo;
  }

  // Keep an exact sample as the reference. Repeatedly snapping the previous
  // match to another run accumulates error, especially around missing frames.
  class FramePoint {
    constructor(source, index) {
      this.source = source;
      this.index = index;
      this.time = source.positions[index];
    }

    match(trace) {
      return trace === this.source ? this.index : nearest(trace.positions, this.time);
    }

    offset(ms) {
      const delta = ms - this.time;
      return delta === 0 ? '时间一致' : '当前' + (delta > 0 ? '晚 ' : '早 ') + Math.abs(delta) + ' ms';
    }
  }

  // The fixed 213-picture viewer can only display its original retry sequence.
  // Studio supplies a decoder for other timings and renders them at the sampled ms.
  function read(value, name, decodeScene) {
    if (value?.format !== 'motion-frames' || ![1, 2].includes(value.version) ||
        (value.version === 1 && value.durationMs !== 7100) ||
        !ids.includes(value.style) || !Number.isSafeInteger(value.api) || value.api < 29 ||
        !Array.isArray(value.columns) || value.columns.length !== columns.length ||
        value.columns.some((v,i) => v !== columns[i])) {
      throw Error('请选择锁屏动画导出的帧记录 JSON');
    }
    if (!decodeScene && value.version === 2) throw Error('请在锁屏动画实验室中打开自定义时序的帧记录');
    const scene = decodeScene?.(value);
    const {frames, drawings, api, droppedReports} = value;
    if (!Array.isArray(frames) || frames.length === 0 || !Number.isSafeInteger(drawings) ||
        drawings < frames.length || !Number.isSafeInteger(droppedReports) || droppedReports < 0) {
      throw Error('记录中的帧数与绘制次数不符');
    }
    const positions = [], totals = [], late = [];
    let compared = 0, peak = 0;
    for (const [i, row] of frames.entries()) {
      if (!Array.isArray(row) || row.length !== 6 || !row.every(Number.isSafeInteger)) {
        throw Error('第 ' + (i + 1) + ' 帧应包含六项整数');
      }
      const [ms, offset, total, budget, draw, gpu] = row;
      if (ms < 0 || ms > value.durationMs || total < 0 || (budget !== -1 && budget <= 0) ||
          draw < -1 || gpu < -1 || (i === 0 ? offset !== 0 : ms < positions[i - 1] || offset <= frames[i - 1][1])) {
        throw Error('请检查第 ' + (i + 1) + ' 帧的时间和顺序');
      }
      positions.push(ms);
      totals.push(total);
      if (total > frames[peak][2]) peak = i;
      if (budget > 0) {
        compared++;
        if (total >= budget) late.push(i);
      }
    }
    totals.sort((a,b) => a - b);
    const percentile = p => totals[Math.ceil(p * totals.length / 100) - 1];
    return {name, scene, api, style:ids.indexOf(value.style), frames, positions, drawings, droppedReports,
            peak, late, compared, median:percentile(50), p95:percentile(95)};
  }

  // On disk, ordinals match the record and frame numbers shown to the reader.
  const referenceOf=(traces,point)=>({
    referenceRecord:traces.indexOf(point.source)+1,referenceFrame:point.index+1
  });
  function referenceFrom(traces,{referenceRecord,referenceFrame}) {
    const trace=traces[referenceRecord-1];
    if(!Number.isInteger(referenceRecord) || !trace || !Number.isInteger(referenceFrame) ||
        referenceFrame<1 || referenceFrame>trace.frames.length) throw Error('请检查基准记录和帧号');
    return new FramePoint(trace,referenceFrame-1);
  }
  function comparisonFrom(value,decode) {
    const {records,selectedRecord}=value;
    if(value.version!==1 || !Array.isArray(records) || records.length<2 || records.length>maxFiles ||
        !Number.isInteger(selectedRecord) || selectedRecord<1 || selectedRecord>records.length)
      throw Error('请检查整组记录的版本、数量和选中项');
    const traces=records.map(record=>{
      const trace=decode(record);
      // The decoded fields are numeric. Extra input metadata never enters a report.
      if(JSON.stringify(trace.frames).length>maxFileBytes) throw Error('每份帧记录最多 2 MB');
      return trace;
    });
    return {traces,selection:selectedRecord-1,point:referenceFrom(traces,value)};
  }

  async function files(list) {
    if (list.length > maxFiles) throw Error('每组最多比较 ' + maxFiles + ' 份记录');
    const traces = [];
    for (const file of list) {
      if (file.size > maxFiles * maxFileBytes) throw Error('整组记录最多 16 MB');
      if (list.length > 1 && file.size > maxFileBytes) throw Error('每份记录最多 2 MB');
      let value;
      try { value = JSON.parse(await file.text()); }
      catch { throw Error('请检查 ' + file.name + ' 的 JSON 格式'); }
      if (value?.format === 'motion-comparison') {
        if (list.length !== 1) throw Error('请单独打开整组记录');
        return comparisonFrom(value, row => read(row, file.name));
      }
      if (file.size > maxFileBytes) throw Error('每份记录最多 2 MB');
      traces.push(read(value, file.name));
    }
    return {traces};
  }

  function csv(trace, counts) {
    return [columns.join(',') + ',captureMs,changedPixels,atOrAboveBudget',
      ...trace.frames.map(row => {
        const frame = nearest(times,row[0]);
        const late = row[3] > 0 ? Number(row[2] >= row[3]) : '';
        return [...row,times[frame],counts[frame][trace.style],late].join(',');
      })].join('\r\n') + '\r\n';
  }

  return {read, files, times, nearest, FramePoint, csv, maxFiles, maxFileBytes, columns, ids,
          referenceOf, referenceFrom, comparisonFrom};
})();
