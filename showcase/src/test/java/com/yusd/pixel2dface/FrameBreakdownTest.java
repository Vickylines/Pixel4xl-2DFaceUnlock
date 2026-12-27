package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class FrameBreakdownTest {
    private static final long MS = 1_000_000L;

    private static FrameTrace trace(MotionClip clip, int[] times, int[] totals, int[] budgets) {
        FrameTrace.Collector capture = new FrameTrace.Collector(AnimationStyle.FOCUS, 35, clip);
        for (int i=0; i<times.length; i++) {
            int offset = i*10 + 20;
            capture.drawing(offset, times[i]);
            capture.metrics(offset*MS, totals[i]*MS, budgets[i]*MS, -1, -1, 0);
        }
        return capture.finish();
    }

    @Test public void boundariesBelongToTheNewPhaseAndEqualPeaksKeepTheFirstSample() {
        FrameTrace run = trace(MotionClip.RETRY, new int[]{0,1799,1800,1800,3520,5320,7100},
                new int[]{1,9,11,11,37,6,8}, new int[]{10,8,11,-1,33,-1,10});
        FrameBreakdown data = new FrameBreakdown(run);
        int[] counts = {2,2,1,2}, peaks = {1,2,4,6};
        for (int i=0; i<4; i++) {
            assertEquals(counts[i], data.phases[i].count);
            assertEquals(peaks[i], data.phases[i].peak);
            assertEquals(run.frames[peaks[i]].total, data.phases[i].p95);
        }
        assertEquals(1, data.nextLate(0));
        assertEquals(2, data.nextLate(1));
        assertEquals(4, data.nextLate(2));
        assertEquals(4, data.nextLate(3));
        assertEquals(1, data.nextLate(4));
        assertEquals(1, data.nextLate(6));
    }

    @Test public void instantRetryAndUnobservedPhasesCreateNoEmptyTargets() {
        MotionClip clip = new MotionClip(0,650,650,3000);
        FrameTrace run = trace(clip,new int[]{0,649,650,650,3000},new int[]{6,7,10,11,12},
                new int[]{-1,-1,-1,-1,-1});
        FrameBreakdown data = new FrameBreakdown(run);
        assertNull(data.phases[0]);
        assertEquals(1,data.phases[1].peak);
        assertNull(data.phases[2]);
        assertEquals(4,data.phases[3].peak);
        assertEquals(-1,data.nextLate(0));
        assertNull(new FrameBreakdown(trace(MotionClip.DIRECT, new int[]{4000},
                new int[]{1}, new int[]{2})).phases[0]);
    }

    @Test public void independentPercentilesAndOneLateFrame() {
        FrameTrace.Collector capture = new FrameTrace.Collector(AnimationStyle.FOCUS,35);
        for (int i=0; i<40; i++) {
            capture.drawing(i*10, i<20?100:2000);
            capture.metrics(i*10*MS,(40-i)*MS,40*MS,-1,-1,0);
        }
        FrameBreakdown data = new FrameBreakdown(capture.finish());
        assertEquals(39*MS,data.phases[0].p95);
        assertEquals(19*MS,data.phases[1].p95);
        assertEquals(0,data.nextLate(0));
        assertEquals(0,data.nextLate(38));
    }
}
