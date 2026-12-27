package com.yusd.pixel2dface;

import org.junit.Test;
import static org.junit.Assert.*;

public final class MotionClipTest {
    @Test public void retryGestureOpensWithTheCaptionAndEndsAtTheRecordedSwipe() {
        MotionClip clip = new MotionClip(1150, 1920, 3100, 4500);
        assertFalse(clip.canRetry(1799));
        assertEquals("识别失败",clip.caption(1799));
        assertTrue(clip.canRetry(1800));
        assertEquals("上滑重试",clip.caption(1800));
        assertTrue(clip.canRetry(1919));
        assertFalse(clip.canRetry(1920));
        assertFalse(MotionClip.DIRECT.canRetry(650));
        assertFalse(new MotionClip(0, 650, 650, 3000).canRetry(650));
    }

    private static void compare(MotionClip clip) {
        DemoTimeline expected = new DemoTimeline(), actual = new DemoTimeline();
        for (int i = 0; i < AnimationStyle.COUNT; i++) {
            int style = AnimationStyle.at(i);
            for (boolean animated : new boolean[]{true, false}) {
                for (int ms = clip.end; ms >= 0; ms--) {
                    expected.sample(style, ms, animated, clip.failure, clip.retry, clip.success);
                    clip.sample(actual, style, ms, animated);
                    assertEquals(expected.state, actual.state);
                    assertEquals(expected.phase, actual.phase, 0);
                    assertEquals(expected.age, actual.age, 0);
                    assertEquals(expected.retryFrom, actual.retryFrom, 0);
                    assertEquals(expected.progress, actual.progress, 0);
                    int phase = clip.phase(ms);
                    assertEquals(phase == 3 ? DemoTimeline.ACCEPT : phase == 1 ? DemoTimeline.REJECT : DemoTimeline.SEARCH, actual.state);
                    assertEquals(phase, clip.phase(clip.preview(phase)));
                }
            }
        }
    }

    @Test public void presetPreservesEveryCaptionAndJump() {
        MotionClip clip = MotionClip.RETRY;
        for (int i = 0; i <= DemoTimeline.END; i++) assertEquals(DemoTimeline.caption(i), clip.caption(i));
        assertEquals(DemoTimeline.SCAN_SAMPLE, clip.preview(0));
        assertEquals(DemoTimeline.HINT_SAMPLE, clip.preview(1));
        assertEquals(DemoTimeline.RETRY + 270, clip.preview(2));
        assertEquals(DemoTimeline.SUCCESS + 605, clip.preview(3));
        assertEquals(clip, new MotionClip(1800, 3520, 5320, 7100));
        compare(clip);
    }

    @Test public void shortAndSimultaneousStatesAreSeekable() {
        MotionClip direct = MotionClip.DIRECT;
        assertEquals(-1,direct.preview(1));
        assertEquals(-1,direct.preview(2));
        assertEquals(3,direct.phase(direct.next(0)));
        assertEquals(0,direct.phase(direct.next(320)));
        MotionClip instant = new MotionClip(-1,-1,0,3000);
        assertEquals(-1, instant.preview(0));
        assertEquals(3, instant.phase(instant.next(0)));
        MotionClip together = new MotionClip(0,650,650,4000);
        assertEquals(-1, together.preview(2));
        assertEquals(1, together.phase(649));
        assertEquals(3, together.phase(650));
        assertEquals(3, together.phase(together.next(0)));
        MotionClip shortScan = new MotionClip(1,651,652,3000);
        assertEquals(0,shortScan.preview(0));
        assertEquals(650,shortScan.preview(1));
        assertEquals(651,shortScan.preview(2));
        compare(direct);
        compare(instant);
        compare(together);
        compare(shortScan);
    }

    @Test public void checkEndAndTail() {
        MotionClip max = new MotionClip(12000,24000,37780,37780);
        assertEquals(39560,max.end);
        assertEquals("39.560",max.duration());
        assertEquals("上滑重试",max.caption(12650));
        compare(max);
        int[][] bad={{-1,1700,2000,4000},{100,749,1000,3000},{100,800,799,3000},
                {0,650,3400,3200},{-2,-2,50,3000},{-1,-1,-1,3200},{0,800,900,2999},
                {0,1000,37780,37781},{Integer.MAX_VALUE,0,0,4000},{0,Integer.MIN_VALUE,0,4000}};
        for (int[] c:bad) assertThrows(IllegalArgumentException.class,()->new MotionClip(c[0],c[1],c[2],c[3]));
    }

    @Test public void aMeasuredClipHasItsOwnEndAndFileFormat() {
        MotionClip clip = new MotionClip(1150,1920,3100,4500);
        FrameTrace.Collector capture = new FrameTrace.Collector(5,35,clip);
        capture.drawing(319,1799);
        assertFalse(capture.metrics(319000005,600,700,200,500,0));
        capture.drawing(329,4880);
        assertTrue(capture.metrics(329000006,900,700,200,500,0));
        FrameTrace report = capture.finish();
        assertEquals(clip,report.clip);
        String json=report.json();
        assertTrue(json.contains("\"version\":2"));
        assertTrue(json.contains("\"durationMs\":4880"));
        assertTrue(json.contains("\"failureMs\":1150,\"retryMs\":1920,\"successMs\":3100,\"horizonMs\":4500"));
        assertTrue(json.contains("[4880,10000001,900,700,200,500]"));
        assertEquals(1,report.overBudget);
        String original = new FrameTrace.Collector(0,29).finish().json();
        assertTrue(original.contains("\"version\":1"));
        assertFalse(original.contains("failureMs"));
    }
}
