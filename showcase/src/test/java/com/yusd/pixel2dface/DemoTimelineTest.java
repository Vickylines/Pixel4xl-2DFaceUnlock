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
    @Test public void directSuccessRetainsTheInterruptedPhaseWithoutRetryState() {
        DemoTimeline frame = new DemoTimeline();
        for (int i=0; i<AnimationStyle.COUNT; i++) {
            int style = AnimationStyle.at(i);
            for (int result : new int[]{0, 1, 80, 248, 620, 1800, 3641}) {
                frame.sample(style,result,true,-1,-1,-1);
                float phase = frame.phase;
                frame.sample(style,result,true,-1,-1,result);
                assertEquals(DemoTimeline.ACCEPT,frame.state);
                assertEquals(0,frame.progress,0);
                assertEquals(phase,frame.phase,0);
                assertEquals(result,frame.age,0);
                assertEquals(-1,frame.retryFrom,0);
                frame.sample(style,result+2400,true,-1,-1,result);
                assertEquals(1,frame.progress,0);
            }
        }
    }

    @Test public void retryStartsAtTheHintAgeThatWasActuallyVisible() {
        DemoTimeline frame = new DemoTimeline();
        int failure = 180, ready = FocusFailure.RETRY_READY_MS, retry = failure+ready;
        frame.sample(AnimationStyle.ISLAND,retry,true,failure,retry,retry+940);
        assertEquals(DemoTimeline.SEARCH,frame.state);
        assertEquals(ready,frame.retryFrom,0);
        assertEquals(0,frame.age,0);
        frame.sample(AnimationStyle.ISLAND,retry+940,true,failure,retry,retry+940);
        assertEquals(940,frame.age,0);
        assertEquals(DemoTimeline.ACCEPT,frame.state);
        frame.sample(AnimationStyle.ISLAND,failure+3,true,failure,retry,retry+940);
        assertEquals(DemoTimeline.REJECT,frame.state);
        assertEquals(-1,frame.retryFrom,0);
        frame.sample(AnimationStyle.ISLAND,failure-1,true,failure,retry,retry+940);
        assertEquals(DemoTimeline.SEARCH,frame.state);
        assertEquals(failure-1,frame.age,0);
    }

    @Test public void openEndedFailureKeepsThePromptUntilTheNextInput() {
        DemoTimeline frame = new DemoTimeline();
        frame.sample(AnimationStyle.PADLOCK,14000,true,130,-1,-1);
        assertEquals(DemoTimeline.REJECT,frame.state);
        assertEquals(1,frame.progress,0);
        frame.sample(AnimationStyle.PADLOCK,200,false,130,960,-1);
        assertEquals(1,frame.progress,0);
        frame.sample(AnimationStyle.PADLOCK,961,false,130,960,-1);
        assertEquals(0,frame.progress,0);
        assertEquals(-1,frame.retryFrom,0);
    }
}
