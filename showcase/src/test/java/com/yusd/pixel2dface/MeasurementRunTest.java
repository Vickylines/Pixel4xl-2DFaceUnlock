package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class MeasurementRunTest {
    private final ClipHistory history = new ClipHistory();

    private FrameTrace one(int style, int time) {
        FrameTrace.Collector collector = new FrameTrace.Collector(style, 35, history.active());
        collector.drawing(600, time);
        collector.metrics(600_000_000L, 14_000_000L, -1, 1_000_000L, -1, 0);
        return collector.finish();
    }

    @Test public void everyStyleCanStartAFullRotationAndReplaceOnlyTheActiveClip() {
        FrameTrace original = one(5, 100);
        history.remember(original);
        history.select(MotionClip.DIRECT);
        for (int start = 0; start < AnimationStyle.COUNT; start++) {
            int first = AnimationStyle.at(start);
            MeasurementRun run = new MeasurementRun(history.active(), first, 733, true);
            FrameTrace[] old = history.latest().clone();
            assertTrue(run.allStyles());
            assertEquals(4, run.count());
            for (int i = 0; i < 4; i++) {
                assertArrayEquals(old, history.latest());
                int style = AnimationStyle.at((start + i) % 4);
                assertEquals(i + 1, run.ordinal());
                assertEquals(style, run.style());
                assertEquals(i == 3, run.accept(one(style, 100 + i), history));
            }
            for (int i = 0; i < 4; i++)
                assertEquals(100 + i, history.latest()[(start + i) % 4].frames[0].position);
            assertEquals(first, run.initialStyle);
            assertEquals(733, run.initialTime);
        }
        history.select(MotionClip.RETRY);
        assertSame(original, history.current(5));
    }

    @Test public void singleRunDoesNotReplaceAnUnrelatedStyle() {
        FrameTrace kept = one(1, 120);
        history.remember(kept);
        MeasurementRun single = new MeasurementRun(history.active(), 6, 0, false);
        assertFalse(single.allStyles());
        assertEquals(1, single.count());
        assertTrue(single.accept(one(6, 350), history));
        assertSame(kept, history.current(1));
        assertEquals(350, history.current(6).frames[0].position);
    }

    @Test public void cancelledGroupNeverReplacesACompletedRun() {
        FrameTrace original = one(6, 230);
        history.remember(original);
        MeasurementRun run = new MeasurementRun(history.active(), 6, 320, true);
        assertFalse(run.accept(one(6, 70), history));
        assertFalse(run.accept(one(0, 77), history));
        assertFalse(run.accept(one(1, 94), history));
        assertSame(original, history.current(6));
        assertNull(history.current(0));
        assertNull(history.current(1));
    }
}
