package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class DemoTimelineTest {
    @Test public void everyMillisecondHasAValidFrameInEveryStyle() {
        DemoTimeline frame = new DemoTimeline();
        for (int i = 0; i < AnimationStyle.COUNT; i++) {
            for (int t = 0; t <= DemoTimeline.END; t++) {
                frame.sample(AnimationStyle.at(i), t, true);
                assertTrue(frame.phase >= 0 && frame.phase < 1);
                assertTrue(frame.progress >= 0 && frame.progress <= 1);
                assertTrue(frame.duration > 0 && frame.age >= 0);
                if (t == DemoTimeline.END) assertEquals(1, frame.progress, 0);
            }
        }
    }

    @Test public void reversingPastFailureClearsThePreviousCaption() {
        DemoTimeline frame = new DemoTimeline();
        frame.sample(AnimationStyle.ISLAND, DemoTimeline.END, true);
        assertEquals(DemoTimeline.ACCEPT, frame.state);
        frame.sample(AnimationStyle.ISLAND, DemoTimeline.RETRY, true);
        assertEquals(DemoTimeline.SEARCH, frame.state);
        assertEquals(FocusMotion.FAILURE_DURATION_MS, frame.retryFrom, 0);
        frame.sample(AnimationStyle.FACE, DemoTimeline.HINT_SAMPLE, true);
        assertEquals(DemoTimeline.REJECT, frame.state);
        assertEquals(1, frame.progress, 0);
        frame.sample(AnimationStyle.PADLOCK, DemoTimeline.SCAN_SAMPLE, true);
        assertEquals(-1, frame.retryFrom, 0);
        assertEquals(DemoTimeline.SEARCH, frame.state);
        assertEquals(0, frame.progress, 0);
    }

    @Test public void staticModeShowsFinalPosesWithNoTransition() {
        DemoTimeline frame = new DemoTimeline();
        frame.sample(AnimationStyle.FOCUS, DemoTimeline.FAILURE, false);
        assertEquals(1, frame.progress, 0);
        assertEquals(DemoTimeline.REJECT, frame.state);
        frame.sample(AnimationStyle.FOCUS, DemoTimeline.RETRY, false);
        assertEquals(-1, frame.retryFrom, 0);
        assertEquals(0, frame.phase, 0);
        frame.sample(AnimationStyle.FOCUS, DemoTimeline.SUCCESS, false);
        assertEquals(DemoTimeline.ACCEPT, frame.state);
        assertEquals(1, frame.progress, 0);
    }

    @Test public void successStartsAtTheExactScanPhase() {
        DemoTimeline frame = new DemoTimeline();
        for (int i = 0; i < AnimationStyle.COUNT; i++) {
            int style = AnimationStyle.at(i);
            frame.sample(style, DemoTimeline.SUCCESS, true);
            assertEquals(0, frame.progress, 0);
            float age = DemoTimeline.SUCCESS - DemoTimeline.RETRY;
            assertEquals(age, frame.age, 0);
            assertEquals(age % AnimationStyle.cycle(style) / AnimationStyle.cycle(style), frame.phase, .0001);
        }
    }
}
