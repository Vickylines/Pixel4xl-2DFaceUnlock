package com.yusd.pixel2dface;

import java.util.Arrays;

/** Index a completed run. The sampler never sorts or groups on a frame callback. */
final class FrameBreakdown {
    static final class Phase {
        final int count, peak;
        final long p95;

        Phase(int count, int peak, long p95) {
            this.count = count;
            this.peak = peak;
            this.p95 = p95;
        }
    }

    final Phase[] phases = new Phase[4];
    private final int[] late;

    FrameBreakdown(FrameTrace trace) {
        FrameTrace.Frame[] rows = trace.frames;
        late = new int[trace.overBudget];
        long[] scratch = new long[rows.length];
        int at = 0, missed = 0;
        for (int phase = 0; phase < phases.length; phase++) {
            int first = at, peak = at;
            while (at < rows.length && trace.clip.phase(rows[at].position) == phase) {
                FrameTrace.Frame frame = rows[at];
                if (frame.late()) late[missed++] = at;
                if (frame.total > rows[peak].total) peak = at;
                scratch[at-first] = frame.total;
                at++;
            }
            int count = at - first;
            if (count == 0) continue;
            Arrays.sort(scratch, 0, count);
            phases[phase] = new Phase(count, peak, FrameTrace.percentile(scratch, count, 95));
        }
    }

    int nextLate(int index) {
        if (late.length == 0) return -1;
        int found = Arrays.binarySearch(late, index);
        int next = found >= 0 ? found+1 : -found-1;
        return late[next == late.length ? 0 : next];
    }
}
