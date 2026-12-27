package com.yusd.pixel2dface;

import java.util.Arrays;

/** One playback. Only window frames that match an actual MotionStage draw are included. */
final class FrameTrace {
    static final long MISSING = -1;
    final MotionClip clip;
    final int style, sdk, drawings, droppedReports;
    final Frame[] frames;
    final long median, p95, gpu95;
    final int slowest, compared, overBudget;

    static final class Frame {
        final int position;
        final long offset, total, deadline, draw, gpu;

        Frame(int position, long offset, long total, long deadline, long draw, long gpu) {
            this.position = position;
            this.offset = offset;
            this.total = total;
            this.deadline = deadline;
            this.draw = draw;
            this.gpu = gpu;
        }

        boolean late() { return deadline > 0 && total >= deadline; }
    }

    private FrameTrace(Collector source) {
        clip = source.clip;
        style = source.style;
        sdk = source.sdk;
        drawings = source.drawings;
        droppedReports = source.dropped;
        frames = new Frame[source.count];
        long[] totals = new long[frames.length], gpus = new long[frames.length];
        int at = 0, peak = 0, budgets = 0, late = 0, gpuCount = 0;
        for (int i = 0; i < drawings; i++) {
            long total = source.total[i];
            if (total == MISSING) continue;
            Frame f = new Frame(source.position[i], source.vsync[i] - source.vsync[source.first],
                    total, source.deadline[i], source.draw[i], source.gpu[i]);
            totals[at] = total;
            if (f.gpu >= 0) gpus[gpuCount++] = f.gpu;
            if (total > totals[peak]) peak = at;
            if (f.deadline > 0) budgets++;
            if (f.late()) late++;
            frames[at++] = f;
        }
        Arrays.sort(totals);
        Arrays.sort(gpus, 0, gpuCount);
        slowest = at == 0 ? -1 : peak;
        compared = budgets;
        overBudget = late;
        median = percentile(totals, at, 50);
        p95 = percentile(totals, at, 95);
        gpu95 = percentile(gpus, gpuCount, 95);
    }

    // Nearest-rank percentiles, using measured durations in nanoseconds.
    static long percentile(long[] sorted, int size, int percentage) {
        return size == 0 ? MISSING : sorted[(size * percentage - 1) / 100];
    }

    int nearest(int position) {
        if (frames.length == 0) return -1;
        int lo = 0, hi = frames.length - 1;
        while (lo < hi) {
            int mid = (lo + hi) >>> 1;
            if (frames[mid].position < position) lo = mid + 1;
            else hi = mid;
        }
        if (lo > 0 && position - frames[lo-1].position <= frames[lo].position - position) return lo - 1;
        return lo;
    }

    /** Relative offsets and numeric samples only. No wall-clock timestamps or device identifiers. */
    String json() {
        StringBuilder out = new StringBuilder(256 + 72 * frames.length);
        boolean original = clip.equals(MotionClip.RETRY);
        out.append("{\"format\":\"motion-frames\",\"version\":").append(original ? 1 : 2);
        if (!original) out.append(',').append(clip.cues());
        out.append(",\"style\":").append(style)
                .append(",\"api\":").append(sdk).append(",\"durationMs\":").append(clip.end)
                .append(",\"drawings\":").append(drawings).append(",\"droppedReports\":").append(droppedReports)
                .append(",\"columns\":[\"positionMs\",\"offsetNs\",\"totalNs\",\"deadlineNs\",\"drawNs\",\"gpuNs\"],\"frames\":[");
        for (int i = 0; i < frames.length; i++) {
            Frame f = frames[i];
            if (i != 0) out.append(',');
            out.append('[').append(f.position).append(',').append(f.offset).append(',').append(f.total)
                    .append(',').append(f.deadline).append(',').append(f.draw).append(',').append(f.gpu).append(']');
        }
        return out.append("]}").toString();
    }

    /** Single UI thread. Primitive buffers keep the frame callback short and allocation-free. */
    static final class Collector {
        private final MotionClip clip;
        private final int style, sdk;
        private int drawings, count, dropped, first = Integer.MAX_VALUE;
        private int[] position;
        private long[] timestamp, vsync, total, deadline, draw, gpu;

        Collector(int style, int sdk) { this(style, sdk, MotionClip.RETRY); }

        Collector(int style, int sdk, MotionClip clip) {
            this.clip = clip;
            this.style = style;
            this.sdk = sdk;
            resize(Math.max(1200, clip.end * 144 / 1000 + 2));
        }

        private void resize(int length) {
            position = position == null ? new int[length] : Arrays.copyOf(position, length);
            timestamp = extend(timestamp, length);
            vsync = extend(vsync, length);
            total = extend(total, length);
            deadline = extend(deadline, length);
            draw = extend(draw, length);
            gpu = extend(gpu, length);
        }

        private static long[] extend(long[] array, int length) {
            return array == null ? new long[length] : Arrays.copyOf(array, length);
        }

        void drawing(long uptimeMillis, int logicalTime) {
            if (drawings > 0 && timestamp[drawings-1] == uptimeMillis) {
                position[drawings-1] = logicalTime;
                return;
            }
            if (drawings == position.length) resize(drawings * 2);
            timestamp[drawings] = uptimeMillis;
            position[drawings] = logicalTime;
            total[drawings++] = MISSING;
        }

        // View.getDrawingTime() and VSYNC_TIMESTAMP refer to the same frame, in ms and ns.
        boolean metrics(long actual, long elapsed, long budget, long drawing, long graphics, int losses) {
            dropped += losses;
            if (actual < 0 || elapsed < 0) return false;
            int at = Arrays.binarySearch(timestamp, 0, drawings, actual / 1_000_000L);
            if (at < 0 || total[at] != MISSING) return false;
            vsync[at] = actual;
            total[at] = elapsed;
            deadline[at] = budget > 0 ? budget : MISSING;
            draw[at] = drawing;
            gpu[at] = graphics;
            count++;
            first = Math.min(first, at);
            return position[at] == clip.end;
        }

        FrameTrace finish() { return new FrameTrace(this); }
    }
}
