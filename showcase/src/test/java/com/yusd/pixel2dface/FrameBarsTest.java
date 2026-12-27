package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class FrameBarsTest {
    private static final long MS = 1_000_000L;

    @Test public void adjacentSpikesAndShortOverrunsSurviveOneScreenColumn() {
        int[] times = {0,14,15,20,25,7080,7100};
        int[] totals = {1,90,20,70,30,49,1};
        int[] deadlines = {2,95,16,76,24,55,2};
        FrameTrace.Collector capture = new FrameTrace.Collector(AnimationStyle.FOCUS,35);
        for (int i=0; i<times.length; i++) {
            capture.drawing(50+i,times[i]);
            capture.metrics((50+i)*MS,totals[i]*MS,deadlines[i]*MS,-1,-1,0);
        }
        FrameBars bars = new FrameBars(capture.finish(),4,100,10,110,100*MS);
        assertArrayEquals(new float[]{4,110,4,20,104,110,104,61},bars.all,.0001f);
        assertArrayEquals(new float[]{4,110,4,80},bars.late,.0001f);
    }

    @Test public void wideReportsAndRepeatedTimesStayBoundedByTheDisplay() {
        FrameTrace.Collector capture = new FrameTrace.Collector(AnimationStyle.FACE,29);
        for (int i=0; i<18000; i++) {
            capture.drawing(i*5,DemoTimeline.END*i/17999);
            capture.metrics(i*5*MS,MS,-1,MS,-1,0);
        }
        FrameTrace data = capture.finish();
        for (int w : new int[]{1,128,320,1080,1400}) {
            FrameBars bars = new FrameBars(data,0,w,0,100,5*MS);
            assertEquals(4*(w+1),bars.all.length);
            assertEquals(0,bars.late.length);
            assertEquals((float)w,bars.all[bars.all.length-4],0);
        }
    }
}
