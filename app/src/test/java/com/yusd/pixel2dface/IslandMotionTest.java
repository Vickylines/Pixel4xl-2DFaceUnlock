package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class IslandMotionTest {
    @Test public void openingAndClosingMeetAtTheSameCapsule() {
        assertEquals(96,IslandMotion.height(IslandMotion.FIRST),0);
        assertEquals(398,IslandMotion.height(51),0);
        assertEquals(389,IslandMotion.height(IslandMotion.WAIT),0);
        assertEquals(389,IslandMotion.height(IslandMotion.CONFIRMED),0);
        assertEquals(96,IslandMotion.height(IslandMotion.LAST),0);
        float previous = 389;
        for (int i = 0; i <= 160; i++) {
            float h = IslandMotion.height(102+i/10f);
            assertTrue(h <= previous+.0001f && h >= 96);
            previous = h;
        }
    }

    @Test public void aLongOrRepeatedScanNeverShowsConfirmation() {
        for (int i = 0; i <= 12000; i+=7) {
            float f = IslandMotion.frame(i,false,0,0,true);
            assertTrue(f >= IslandMotion.FIRST && f <= IslandMotion.WAIT);
            if (i >= 767) assertEquals(IslandMotion.WAIT,f,0);
        }
    }

    @Test public void successKeepsTheCurrentFrameAtAnyAge() {
        for (int age = 0; age < 3000; age+=5) {
            long duration = IslandMotion.resultDuration(age);
            assertEquals(IslandMotion.frame(age,false,0,0,true),
                    IslandMotion.frame(age,true,0,duration,true),0);
            float previous = IslandMotion.FIRST;
            for (int i = 0; i < duration; i+=4) {
                float f = IslandMotion.frame(age+i,true,i,duration,true);
                assertTrue(f >= previous && f <= IslandMotion.LAST);
                previous = f;
            }
            assertEquals(IslandMotion.LAST, IslandMotion.frame(age+duration,true,duration,duration,true),0);
        }
    }

    @Test public void confirmationDoesNotWaitForAnotherCycleOnLateResults() {
        assertEquals(1080,IslandMotion.resultDuration(800));
        assertEquals(1080,IslandMotion.resultDuration(5000));
        assertEquals(1510,IslandMotion.resultDuration(150));
        assertEquals(1660,IslandMotion.resultDuration(0));
        assertEquals(82,IslandMotion.frame(1120,true,320,1080,true),.02);
        assertEquals(91,IslandMotion.frame(1300,true,500,1080,true),.02);
        assertEquals(102,IslandMotion.frame(1460,true,660,1080,true),.02);
    }

    @Test public void quickConfirmationKeepsTheFaceAndTheExpandingShellContinuous() {
        for (int age : new int[]{0,150,379,380,430,560,715,900,1660}) {
            long duration=IslandMotion.resultDuration(age);
            float last=IslandMotion.glyphFrame(age,IslandMotion.entrance(age),true,false);
            for (int t=1;t<=duration;t++) {
                float stage=IslandMotion.frame(age+t,true,t,duration,true);
                float glyph=IslandMotion.glyphFrame(age+t,stage,true,false);
                assertTrue(glyph>=last && glyph-last<.1f);
                last=glyph;
            }
        }
    }

    @Test public void tailStaysContinuousAtDifferentRefreshRatesAndAfterRetry() {
        for (int hz : new int[]{60,90,120}) {
            for (int scanAge : new int[]{0,150,550,900,4200}) {
                long duration = IslandMotion.resultDuration(scanAge);
                float last = 389;
                for (int i = hz/2; i >= 0; i--) {
                    float elapsed = duration - i*1000f/hz;
                    float frame = IslandMotion.frame(scanAge+elapsed,true,elapsed,duration,true);
                    float height = IslandMotion.height(frame);
                    assertTrue(height <= last+.001f);
                    // No step exceeds the peak reference velocity, allowing for interpolation.
                    assertTrue((last-height)*hz <= 56f*30);
                    last = height;
                }
                assertEquals(96,last,0);
            }
        }
    }

    @Test public void clippedInnerRimKeepsItsCoverageAtThePole() {
        for (int alpha : new int[]{0, 43, 160, 255}) {
            assertEquals(0, IslandOrbit.innerAlpha(alpha,9,4,6));
            assertEquals(Math.round(alpha*.5f), IslandOrbit.innerAlpha(alpha,5,4,6));
            assertEquals(alpha, IslandOrbit.innerAlpha(alpha,4,4,6));
            // The solid rail has already met the medial axis. The two
            // vertices occupying this position must have the same colour.
            assertEquals(alpha, IslandOrbit.innerAlpha(alpha,.1f,4,6));
        }
    }

    @Test public void disabledAnimationsKeepBothOutcomesLegible() {
        assertEquals(IslandMotion.WAIT,IslandMotion.frame(0,false,0,0,false),0);
        assertEquals(IslandMotion.CONFIRMED,IslandMotion.frame(0,true,1660,1660,false),0);
        assertEquals(389,IslandMotion.height(IslandMotion.CONFIRMED),0);
    }
}
