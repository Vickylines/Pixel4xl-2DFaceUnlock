package com.yusd.pixel2dface;

import static org.junit.Assert.*;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35, qualifiers="560dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public final class StyleMotionTest {
    private static final int WIDTH = 616, HEIGHT = 308;
    private final Bitmap frame = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
    private final Canvas canvas = new Canvas(frame);

    private UnlockFaceAnimationView view(int style) {
        UnlockFaceAnimationView v = new UnlockFaceAnimationView(RuntimeEnvironment.getApplication(),style);
        v.layout(0,0,WIDTH,HEIGHT);
        return v;
    }

    private void draw(UnlockFaceAnimationView v, float phase, float progress) {
        ReflectionHelpers.setField(v,"phase",phase);
        frame.eraseColor(Color.BLACK);
        v.drawFrameAt(canvas,progress,phase*v.scanCycleMs()+progress*v.resultDuration());
    }

    @Test public void theHaloIsOneClosedBandWithRoomForTheExpression() {
        UnlockFaceAnimationView v = view(AnimationStyle.FACE);
        for (int i=0; i<46; i++) {
            draw(v,i/46f,0);
            for (int a=0; a<360; a+=3) {
                double x = Math.cos(Math.toRadians(a)), y = Math.sin(Math.toRadians(a));
                int peak = 0;
                for (int r=48; r<=110; r++) {
                    int p = frame.getPixel(Math.round(307.5f+(float)x*r),Math.round(153.5f+(float)y*r));
                    int color = Math.max(Color.green(p),Color.blue(p));
                    if ((r<=49 || r>=107) && color>=90) {
                        fail("Contact at step " + i + ", angle " + a + ", radius " + r + ", level " + color);
                    }
                    peak = Math.max(peak,color);
                }
                assertTrue("Broken edge at " + a + " in step " + i + " peak " + peak,peak>85);
            }
        }
    }

    @Test public void eitherOutcomeStartsAtTheDisplayedPoseEvenDuringABlink() {
        for (int style : new int[]{AnimationStyle.FACE,AnimationStyle.FOCUS,AnimationStyle.PADLOCK}) {
            for (float phase : new float[]{0,.02f,.21f,.44f,.64f,.677f,.701f,.812f,.999f}) {
                for (boolean success : new boolean[]{false,true}) {
                    UnlockFaceAnimationView v = view(style);
                    draw(v,phase,0);
                    Bitmap before = frame.copy(Bitmap.Config.ARGB_8888,false);
                    if (success) v.showSuccessAt(phase*v.scanCycleMs());
                    else v.showFailure(true);
                    draw(v,phase,0);
                    assertTrue("Jump in " + style + " at " + phase,before.sameAs(frame));
                    before.recycle();
                }
            }
        }
    }

    @Test public void aFullScanHasNoVisibleSeam() {
        for (int style : new int[]{AnimationStyle.FACE,AnimationStyle.FOCUS,AnimationStyle.PADLOCK}) {
            UnlockFaceAnimationView v = view(style);
            draw(v,.99999f,0);
            int[] first = new int[240*240], second = new int[240*240];
            frame.getPixels(first,0,240,188,34,240,240);
            draw(v,0,0);
            frame.getPixels(second,0,240,188,34,240,240);
            long diff = 0;
            for (int j=0; j<first.length; j++)
                diff += Math.abs(Color.blue(first[j])-Color.blue(second[j]));
            assertTrue("Loop jump " + style + " difference " + diff, diff<first.length/2);
        }
    }

    @Test public void theShouldersStayConnectedThroughTheLockMorph() {
        LockGlyph lock = new LockGlyph();
        int side = 168;
        int[] pixels = new int[side*side], queue = new int[pixels.length];
        int[] steps = {-side, -1, 1, side};
        canvas.translate(side/2f,side/2f);
        for (float scale : new float[]{1.4f, 3.5f}) {
            int save = canvas.save();
            canvas.scale(scale,scale);
            for (int i=0; i<=100; i++) {
                frame.eraseColor(Color.BLACK);
                lock.fromCircle(canvas,i/100f,Color.WHITE);
                frame.getPixels(pixels,0,side,0,0,side,side);
                int all = 0;
                for (int j=0; j<pixels.length; j++) {
                    if (Color.red(pixels[j]) >= 128) {
                        queue[0] = j;
                        all++;
                    }
                }
                assertTrue(all>0);
                pixels[queue[0]] = 0;
                int found = 1;
                for (int j=0; j<found; j++) {
                    for (int step : steps) {
                        int k = queue[j]+step;
                        if (Color.red(pixels[k]) >= 128) {
                            queue[found++] = k;
                            pixels[k] = 0;
                        }
                    }
                }
                assertEquals("Detached part at " + i + " scale " + scale,all,found);
                assertEquals(Color.BLACK,frame.getPixel(side/2,side/2-13));
            }
            canvas.restoreToCount(save);
        }
    }

    @Test public void theRibbonCrossesOnceAndRejoinsTheRimWithoutHotSpots() {
        UnlockFaceAnimationView v = view(AnimationStyle.FOCUS);
        for (int i=18; i<=37; i++) {
            draw(v,i*1000f/(60*v.scanCycleMs()),0);
            if (i>=22 && i<=35) {
                int crossing = frame.getPixel(308,154);
                assertTrue("No foreground strip at " + i,Math.max(Color.red(crossing),Color.blue(crossing))>144);
                assertEquals("A broken strand or a collapsed eye at " + i,2,closedSpaces());
            }
            int rose = 0, indigo = 0;
            for (int y=59; y<249; y+=2) {
                for (int x=213; x<403; x+=2) {
                    int p = frame.getPixel(x,y);
                    if (Color.red(p)>Color.green(p)+30 && Color.red(p)>105) rose++;
                    if (Color.blue(p)>Color.red(p)+35 && Color.blue(p)>90) indigo++;
                }
            }
            assertTrue("Missing layer at " + i, rose>120 && indigo>120);
        }
        ReflectionHelpers.setField(v,"phase",150f/v.scanCycleMs());
        v.showSuccessAt(150);
        for (int i=192; i<=208; i++) {
            float age = i*1000f/240;
            frame.eraseColor(Color.BLACK);
            v.drawFrameAt(canvas,(age-150)/v.resultDuration(),age);
            int brightest = 0;
            for (int y=-76; y<76; y++) {
                for (int x=-76; x<76; x++) {
                    float rr = (x+.5f)*(x+.5f)+(y+.5f)*(y+.5f);
                    if (rr<66*66 || rr>75*75) continue;
                    brightest = Math.max(brightest,Color.red(frame.getPixel(308+x,154+y)));
                }
            }
            assertTrue("Rim at " + i + " peak " + brightest, brightest>208 && brightest<248);
        }
    }

    // Count enclosed black spaces without assuming the angle of the moving strip.
    private int closedSpaces() {
        int side = 214;
        int[] pixels = new int[side*side], queue = new int[side*side];
        int[] steps = {-side,-1,1,side};
        frame.getPixels(pixels,0,side,308-side/2,154-side/2,side,side);
        int holes = 0;
        for (int i=0; i<pixels.length; i++) {
            if (pixels[i] != Color.BLACK) continue;
            queue[0] = i;
            int count = 1;
            pixels[i] = 0;
            boolean outside = false;
            for (int j=0; j<count; j++) {
                int k = queue[j];
                if (k<side || k>=pixels.length-side || k%side==0 || k%side==side-1) {
                    outside = true;
                    continue;
                }
                for (int d : steps) if (pixels[k+d] == Color.BLACK) {
                    pixels[k+d] = 0;
                    queue[count++] = k+d;
                }
            }
            if (!outside && count>360) holes++;
        }
        return holes;
    }

    @Test public void lightLockContainsAMovingTideAndFillsOnlyOnConfirmation() {
        UnlockFaceAnimationView v = view(AnimationStyle.PADLOCK);
        int low = Integer.MAX_VALUE, high = 0, left = 0, right = 0;
        for (int i=0; i<94; i++) {
            draw(v,i/94f,0);
            int wet = 0, air = 0, tilt = 0;
            for (int y=151; y<194; y++) {
                for (int x=274; x<342; x++) {
                    int c = frame.getPixel(x,y);
                    int red = Color.red(c), blue = Color.blue(c);
                    boolean water = blue>186 && blue-red>70 && Color.green(c)>60;
                    if (x<280 || x>335 || y>191)
                        assertFalse("Light escaped the case at " + i,water);
                    if (x<289 || x>326 || y<156 || y>181) continue;
                    if (water) {
                        wet++;
                        if (x<305) tilt++;
                        if (x>310) tilt--;
                    }
                    if (blue<162 && red<109) air++;
                }
            }
            assertTrue("Lost the surface at " + i,wet>260 && air>53);
            low = Math.min(low,wet);
            high = Math.max(high,wet);
            left = Math.max(left,tilt);
            right = Math.min(right,tilt);
        }
        assertTrue("Static level",high-low>280);
        assertTrue("Wave did not travel",left>49 && right<-78);
        v.showSuccessAt(v.scanCycleMs());
        draw(v,1,1);
        assertEquals(Color.WHITE,frame.getPixel(301,165));
    }

    @Test public void bothLegsStaySeatedThroughARejectionFromEveryAngle() {
        for (int i=0; i<12; i++) {
            UnlockFaceAnimationView v = view(AnimationStyle.PADLOCK);
            draw(v,i/12f,0);
            v.showFailure(true);
            for (int ms=0; ms<185; ms+=5) {
                draw(v,i/12f,ms/(float)v.resultDuration());
                // There must be a connected section of the shackle on each
                // side of the dark opening, even as the lock turns and recoils.
                int x = Math.round(WIDTH/2f + .65f*3.5f*FocusMotion.lockOffset(ms));
                for (int side : new int[]{-1,1}) {
                    for (int y=141; y<=146; y++) {
                        int leg = 0;
                        for (int d=8; d<=21; d++)
                            leg = Math.max(leg,Color.red(frame.getPixel(x+side*d,y)));
                        assertTrue("Unseated leg at " + i + " + " + ms,leg>120);
                    }
                }
                assertTrue(Color.red(frame.getPixel(x,142))<120);
            }
        }
    }

    @Test public void chooserShowsRealSearchPosesWithoutStartingAnimations() {
        for (int i=0; i<AnimationStyle.COUNT; i++) {
            int style = AnimationStyle.at(i);
            UnlockFaceAnimationView v = view(style);
            frame.eraseColor(Color.BLACK);
            v.drawThumbnail(canvas);
            Bitmap still = frame.copy(Bitmap.Config.ARGB_8888,false);
            draw(v,.69f,0);
            assertFalse(still.sameAs(frame));
            frame.eraseColor(Color.BLACK);
            v.drawThumbnail(canvas);
            assertTrue(still.sameAs(frame));
            android.animation.ValueAnimator ticker = ReflectionHelpers.getField(v,"ticker");
            assertFalse(ticker.isStarted());
            if (style == AnimationStyle.ISLAND) {
                int green = 0;
                for (int y=74; y<234; y++) {
                    for (int x=228; x<388; x++) {
                        int p = frame.getPixel(x,y);
                        if (Color.green(p)-Color.red(p)>60) green++;
                    }
                }
                assertTrue(green>600);
            }
            still.recycle();
        }
    }

    @Test public void theWarmAndCoolRowsTravelWithoutPulsingTheWholeHalo() {
        UnlockFaceAnimationView v = view(AnimationStyle.FACE);
        long dimmest = Long.MAX_VALUE, brightest = 0;
        for (int i=0; i<48; i++) {
            draw(v,i/48f,0);
            int warm = 0, cool = 0;
            long light = 0;
            double a = 2*Math.PI*i/48;
            double inFront = 0;
            for (int y=-107; y<107; y++) {
                for (int x=-107; x<107; x++) {
                    float r2 = x*x+y*y;
                    if (r2<2500 || r2>11236) continue;
                    int p = frame.getPixel(308+x,154+y);
                    light += Color.red(p)+Color.green(p)+Color.blue(p);
                    if (Color.green(p)>Color.red(p)+52 && Color.green(p)>Color.blue(p)+16)
                        fail("Premature mint on halo, step " + i + ", pixel " + x + "," + y);
                    if (Color.red(p)>95 && Color.red(p)-Color.blue(p)>35) {
                        warm++;
                        inFront += x*Math.sin(a)-y*Math.cos(a);
                    }
                    if (Color.blue(p)>95 && Color.blue(p)-Color.red(p)>35) cool++;
                }
            }
            assertTrue("Missing latitude at " + i,warm>450 && cool>1800);
            assertTrue("Warm reflection lost its orbit at " + i,inFront/warm>16);
            dimmest = Math.min(dimmest,light);
            brightest = Math.max(brightest,light);
        }
        assertTrue("Halo flashes",brightest<1.18*dimmest);
    }
}
