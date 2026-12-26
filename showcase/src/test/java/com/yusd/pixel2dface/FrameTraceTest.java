package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class FrameTraceTest {
    private static final long MS = 1_000_000L;
    private final FrameTrace.Collector capture = new FrameTrace.Collector(AnimationStyle.FOCUS, 35);

    @Test public void delayedMetricsJoinByVsyncEvenIfDeliveredOutOfOrder() {
        capture.drawing(110, 800);
        capture.drawing(126, 816);
        capture.drawing(142, 832);
        assertFalse(capture.metrics(142*MS+9, 18*MS, 16*MS, 4*MS, 8*MS, 1));
        capture.metrics(110*MS+5, 7*MS, 17*MS, MS, 3*MS, 0);
        FrameTrace trace = capture.finish();
        assertEquals(3, trace.drawings);
        assertEquals(1, trace.droppedReports);
        assertEquals(2, trace.frames.length);
        assertEquals(1, trace.overBudget);
        assertEquals(2, trace.compared);
        assertEquals(800, trace.frames[0].position);
        assertEquals(832, trace.frames[1].position);
        assertEquals(32*MS+4, trace.frames[1].offset);
        assertEquals(1, trace.slowest);
        assertEquals(18*MS, trace.p95);
        assertEquals(8*MS, trace.gpu95);
        assertEquals(0, trace.nearest(816));
        assertEquals(1, trace.nearest(817));
    }

    @Test public void windowOnlyCallbacksCannotBeAssignedToTheNearestDrawing() {
        capture.drawing(111, 91);
        capture.drawing(111, 92);
        capture.metrics(110*MS+999999, MS, 0, -1, -1, 2);
        capture.metrics(112*MS, MS, 0, -1, -1, 0);
        capture.metrics(111*MS, -1, -1, -1, -1, 0);
        capture.metrics(111*MS, 3*MS, 0, MS, -1, 0);
        capture.metrics(111*MS, 30*MS, MS, MS, -1, 0);
        FrameTrace trace = capture.finish();
        assertEquals(1, trace.drawings);
        assertEquals(1, trace.frames.length);
        assertEquals(92, trace.frames[0].position);
        assertEquals(3*MS, trace.p95);
        assertEquals(-1, trace.gpu95);
        assertEquals(0, trace.compared);
        assertEquals(0, trace.overBudget);
        assertEquals(2, trace.droppedReports);
    }

    @Test public void measuredBudgetIsPerFrameAndMissingMetricsStayMissing() {
        capture.drawing(110, 100);
        capture.drawing(120, 110);
        capture.drawing(130, 120);
        capture.metrics(110*MS, 10*MS, 10*MS, MS, -1, 0);
        capture.metrics(120*MS, 10*MS, 11*MS, MS, MS, 0);
        capture.metrics(130*MS, 50*MS, -1, MS, -1, 0);
        FrameTrace trace = capture.finish();
        assertEquals(2, trace.compared);
        assertEquals(1, trace.overBudget);
        assertEquals(MS, trace.gpu95);
        assertEquals(10*MS, trace.median);
        assertEquals(50*MS, trace.p95);
        assertEquals(0, trace.nearest(0));
        assertEquals(2, trace.nearest(DemoTimeline.END));
    }

    @Test public void bufferGrowsWithoutDroppingLongOrHighRefreshRuns() {
        int count = 18000;
        for (int i = 0; i < count; i++) {
            capture.drawing(91 + i*4L, (int) (i * (long) DemoTimeline.END / (count - 1)));
            assertEquals(i == count - 1, capture.metrics((91 + i*4L)*MS, (i+1)*1000L, 4*MS, MS, MS, 0));
        }
        FrameTrace trace = capture.finish();
        assertEquals(count, trace.frames.length);
        assertEquals(9*MS, trace.median);
        assertEquals(17_100_000, trace.p95);
        assertEquals(count-1, trace.slowest);
        assertEquals(14_001, trace.overBudget);
    }

    @Test public void exportHasRelativeOffsetsAndNoSystemClock() {
        capture.drawing(123456789, 200);
        capture.metrics(123456789*MS, 45000, -1, 3001, -1, 0);
        String json = capture.finish().json();
        assertTrue(json.contains("\"style\":5"));
        assertTrue(json.endsWith("\"frames\":[[200,0,45000,-1,3001,-1]]}"));
        assertFalse(json.contains("123456789"));
    }

    @Test public void emptyCaptureHasNoSelectibleFrame() {
        FrameTrace trace = capture.finish();
        assertEquals(-1, trace.nearest(0));
        assertEquals(-1, trace.slowest);
        assertEquals(-1, trace.p95);
    }
}
