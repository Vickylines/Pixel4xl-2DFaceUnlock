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
@Config(sdk = 35, qualifiers = "560dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public final class ScanningMotionTest {
    private static final int WIDTH = 616, HEIGHT = 308;
    private final Bitmap image = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
    private final Canvas canvas = new Canvas(image);

    private UnlockFaceAnimationView view(int style) {
        UnlockFaceAnimationView v = new UnlockFaceAnimationView(RuntimeEnvironment.getApplication(), style);
        v.layout(0, 0, WIDTH, HEIGHT);
        return v;
    }

    private Bitmap draw(UnlockFaceAnimationView v, float age, float progress) {
        image.eraseColor(Color.BLACK);
        v.drawFrameAt(canvas, progress, age);
        return image;
    }

    @Test public void capsuleHasNoSimulatedCameraAtRestOrDuringMotion() {
        UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
        for (int age : new int[]{0, 100, 280, 600, 900, 2500}) {
            assertBlackTop(draw(v, age, 0));
        }
        v.showSuccessAt(2500);
        for (float p : new float[]{.05f,.38f,.60f,.78f,.9f,1}) {
            assertBlackTop(draw(v, 2500 + p*v.resultDuration(), p));
        }
    }

    private static void assertBlackTop(Bitmap frame) {
        for (int y = 42; y <= 60; y++) {
            for (int x = 214; x <= 402; x++) {
                if (frame.getPixel(x,y) != Color.BLACK) fail("Sensor mark at " + x + "," + y);
            }
        }
    }

    @Test public void islandKeepsTurningInGreenWithoutShowingTheConfirmedCheck() {
        UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
        int[] prev = new int[160*160], now = new int[prev.length];
        for (int age = 525; age <= 8450; age += 75) {
            draw(v, age, 0).getPixels(now, 0, 160, 228, 74, 160, 160);
            int changed = 0, green = 0;
            for (int i = 0; i < now.length; i++) {
                if (Math.abs(Color.green(now[i]) - Color.green(prev[i])) > 24) changed++;
                if (Color.green(now[i]) - Color.red(now[i]) > 60 && Color.green(now[i]) > 95) green++;
            }
            assertTrue("No green orbit at " + age + " count " + green, green > 620);
            assertTrue("Stalled orbit at " + age, changed > 700);
            // A complete, illuminated checkmark inside a full rim is reserved for success.
            assertFalse("Premature check at " + age, hasConfirmedCheck());
            int[] swap = prev; prev = now; now = swap;
        }
        v.showSuccessAt(8450);
        draw(v,8970,520f/v.resultDuration());
        assertTrue(hasConfirmedCheck());
    }

    private boolean hasConfirmedCheck() {
        int cx = WIDTH/2, cy = HEIGHT/2;
        if (Color.green(image.getPixel(cx-22,cy+7)) < 192
                || Color.green(image.getPixel(cx-8,cy+19)) < 192
                || Color.green(image.getPixel(cx+16,cy-5)) < 192
                || Color.green(image.getPixel(cx-28,cy-12)) > 60
                || Color.green(image.getPixel(cx,cy+38)) > 60) return false;
        for (int j=0; j<24; j++) {
            double a = Math.PI*j/12;
            int x = cx+(int)Math.round(63*Math.cos(a));
            int y = cy+(int)Math.round(63*Math.sin(a));
            if (Color.green(image.getPixel(x,y)) < 192) return false;
        }
        return true;
    }

    @Test public void startingFaceBecomesAnOrbitWhileTheOutcomeIsStillUnknown() {
        UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
        Bitmap face = draw(v,305,0).copy(Bitmap.Config.ARGB_8888,false);
        for (int x : new int[]{277,327}) {
            int eye = face.getPixel(x,139);
            assertTrue("Missing silver eye at " + x,
                    Color.red(eye) > 130 && Math.abs(Color.green(eye)-Color.red(eye)) < 32);
        }
        int[] pixels = new int[160*160];
        for (int age : new int[]{640,740,960,1210,1700,2310}) {
            draw(v,age,0).getPixels(pixels,0,160,228,74,160,160);
            int bright = 0, halfTone = 0;
            for (int pixel : pixels) {
                int value = Color.green(pixel);
                if (value > 160 && Color.red(pixel)<110) bright++;
                if (value > 30 && value < 130 && Color.red(pixel) < 45) halfTone++;
            }
            assertTrue("No bright foreground " + age + " " + bright, bright > 130);
            assertTrue("Lost the rear projection " + age, halfTone > 440);
        }
        face.recycle();
    }

    @Test public void greenLoopClosesExactlyAndThePreviewThumbnailIsStatic() {
        UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
        for (int age : new int[]{890, 1250, 1500, 1820}) {
            Bitmap a = draw(v, age, 0).copy(Bitmap.Config.ARGB_8888, false);
            assertTrue(a.sameAs(draw(v, age + v.scanCycleMs(), 0)));
            a.recycle();
        }
        image.eraseColor(Color.BLACK);
        v.drawThumbnail(canvas);
        Bitmap still = image.copy(Bitmap.Config.ARGB_8888, false);
        assertFalse(still.sameAs(draw(v, 1300, 0)));
        image.eraseColor(Color.BLACK);
        v.drawThumbnail(canvas);
        assertTrue(still.sameAs(image));
        still.recycle();
    }

    @Test public void fractionalScanTimesRepeatExactlyAcrossTheOrbit() {
        UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
        for (int hz : new int[]{60,90,120,144,240}) {
            for (int step=0; step<5; step++) {
                int i=hz+4+step*11;
                float age=i*1000f/hz;
                float repeat=(i+hz*3/2)*1000f/hz;
                Bitmap a=draw(v,age,0).copy(Bitmap.Config.ARGB_8888,false);
                assertTrue("Shifted orbit at " + hz + " Hz, sample " + i,
                        a.sameAs(draw(v,repeat,0)));
                a.recycle();
            }
        }
    }

    @Test public void rejectionAndReverseHandoffKeepOneVisibleSymbol() {
        UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
        v.showFailure(true);
        for (int step = 0; step <= 60; step++) {
            float ms = step * 1000f / 240;
            assertVisible(draw(v, 1350 + ms, ms/v.resultDuration()), ms);
        }
        ReflectionHelpers.setField(v, "stateStartedAt", android.os.SystemClock.elapsedRealtime()-1200L);
        Bitmap hint = draw(v, 2550, 1).copy(Bitmap.Config.ARGB_8888, false);
        v.retrySearching(false);
        assertTrue(hint.sameAs(draw(v, 0, 0)));
        hint.recycle();
        for (int i = 0; i < 360; i += 5) assertVisible(draw(v, i, 0), i);
    }

    private static void assertVisible(Bitmap frame, float ms) {
        int count = 0;
        for (int y = 30; y < HEIGHT-30; y += 3) {
            for (int x = 60; x < WIDTH-60; x += 3) {
                if (Color.green(frame.getPixel(x, y)) > 90) count++;
            }
        }
        assertTrue("Empty symbol at " + ms, count > 100);
    }

    @Test public void haloWritesTheShortArmFirstAndFinishesAtTheSameRadiusFromEveryAngle() {
        Bitmap finished = null;
        for (int i = 0; i < 12; i++) {
            UnlockFaceAnimationView v = view(AnimationStyle.FACE);
            ReflectionHelpers.setField(v, "phase", i / 12f);
            Bitmap scan = draw(v, 900, 0).copy(Bitmap.Config.ARGB_8888, false);
            v.showSuccessAt(900);
            assertTrue(scan.sameAs(draw(v, 900, 0)));
            scan.recycle();
            draw(v, 1200, .45f);
            assertTrue(mint(-6.8f, 4.3f));
            assertFalse(mint(8, -5));
            draw(v, 1570, 1);
            assertTrue(mint(8, -5));
            for (int a=0; a<360; a+=6) {
                double angle = Math.toRadians(a);
                assertTrue(mint(20.4f*(float)Math.cos(angle), 20.4f*(float)Math.sin(angle)));
            }
            if (finished == null) finished = image.copy(Bitmap.Config.ARGB_8888, false);
            else assertTrue(finished.sameAs(image));
        }
        finished.recycle();
    }

    private boolean mint(float x, float y) {
        int c = image.getPixel(Math.round(WIDTH/2f + x*3.5f), Math.round(HEIGHT/2f + y*3.5f));
        return Color.green(c) > Color.red(c)+35;
    }

    @Test public void focusKeepsMovingAfterTheTurnAndReservesGreenForTheResult() {
        UnlockFaceAnimationView v = view(AnimationStyle.FOCUS);
        Bitmap previous = null;
        for (int step = 0; step <= 40; step++) {
            float phase = step / 40f;
            ReflectionHelpers.setField(v, "phase", phase);
            draw(v, phase * v.scanCycleMs(), 0);
            if (previous != null) {
                assertFalse("Frozen aperture at " + phase, image.sameAs(previous));
                previous.recycle();
            }
            previous = image.copy(Bitmap.Config.ARGB_8888, false);
            for (int y=70; y<238; y+=3) {
                for (int x=224; x<392; x+=3) {
                    int c = image.getPixel(x,y);
                    if (Color.green(c) - Color.blue(c) > 36) fail("Green during search");
                }
            }
        }
        previous.recycle();
        for (int step = 0; step < 12; step++) {
            v = view(AnimationStyle.FOCUS);
            ReflectionHelpers.setField(v, "phase", step/12f);
            Bitmap before = draw(v, 1000, 0).copy(Bitmap.Config.ARGB_8888, false);
            v.showSuccessAt(1000);
            assertTrue(before.sameAs(draw(v, 1000, 0)));
            before.recycle();
            draw(v, 1000+v.resultDuration(), 1);
            assertTrue(mint(20.3f,0));
            assertTrue(mint(-5.25f,3.5f));
        }
    }

    @Test public void quickSecondResultKeepsTheCurrentPillEvenWhenRetryIsNoLongerAllowed() {
        for (int i = 0; i < AnimationStyle.COUNT; i++) {
            for (int age : new int[]{0, 85, 116, 170, 230, 320}) {
                for (boolean success : new boolean[]{true, false}) {
                    UnlockFaceAnimationView v = view(AnimationStyle.at(i));
                    v.showFailure(true);
                    ReflectionHelpers.setField(v, "stateStartedAt", android.os.SystemClock.elapsedRealtime()-1200L);
                    v.pullRetry(.8f);
                    Bitmap release = draw(v, 2400, 1).copy(Bitmap.Config.ARGB_8888, false);
                    v.retrySearching(false);
                    assertTrue("Jump on release " + i, release.sameAs(draw(v, 0, 0)));
                    release.recycle();
                    ReflectionHelpers.setField(v, "phase", age / (float) v.scanCycleMs());
                    Bitmap before = draw(v, age, 0).copy(Bitmap.Config.ARGB_8888, false);
                    if (success) v.showSuccessAt(age); else v.showFailure(false);
                    assertTrue("Second result " + i + " at " + age, before.sameAs(draw(v, age, 0)));
                    before.recycle();
                }
            }
        }
    }

    @Test public void lightLockStaysShutDuringSearchAndReleasesOnlyAfterSuccess() {
        UnlockFaceAnimationView v = view(AnimationStyle.PADLOCK);
        Bitmap previous = null;
        for (int step=0; step<=18; step++) {
            ReflectionHelpers.setField(v, "phase", step / 18f);
            draw(v, step*v.scanCycleMs()/18f, 0);
            // The two legs enter the body at the same height.
            assertTrue(Color.red(image.getPixel(293,146)) > 120);
            assertTrue(Color.red(image.getPixel(323,146)) > 120);
            if (previous != null) {
                assertFalse(image.sameAs(previous));
                previous.recycle();
            }
            previous = image.copy(Bitmap.Config.ARGB_8888, false);
        }
        v.showSuccessAt(v.scanCycleMs());
        assertTrue(previous.sameAs(draw(v, v.scanCycleMs(), 0)));
        previous.recycle();
        draw(v, v.scanCycleMs()+v.resultDuration(), 1);
        assertTrue(Color.red(image.getPixel(285,141)) < 100);
        assertTrue(Color.red(image.getPixel(314,141)) > 200);
        assertTrue(Color.red(image.getPixel(343,133)) > 200);
    }

    @Test public void enlargedCaptionsKeepBothRoundedEndsInsideTheDrawingArea() {
        for (float scale : new float[]{1, 1.25f, 1.5f, 2f}) {
            FocusFailure hint = new FocusFailure(scale);
            android.graphics.Paint label = ReflectionHelpers.getField(hint, "text");
            assertTrue(label.getTextSize() >= 16f);
            assertTrue(label.descent() - label.ascent() <= 36f);
            for (boolean retry : new boolean[]{true,false}) {
                // Even with the swipe stretch there should be room for the keyline.
                assertTrue("Clipped hint at " + scale, hint.pillWidth(retry)*1.014f <= 173f);
                String caption = retry ? FocusFailure.SWIPE_HINT : FocusFailure.PASSCODE_HINT;
                assertTrue(label.measureText(caption) + 40f <= hint.pillWidth(retry));
            }
        }
    }

    @Test public void resultsContinueFromTheCurrentPoseAtEveryPartOfTheLoop() {
        for (int age = 240; age < 3700; age += 137) {
            for (boolean success : new boolean[]{true, false}) {
                UnlockFaceAnimationView v = view(AnimationStyle.ISLAND);
                ReflectionHelpers.setField(v, "phase", age / (float) v.scanCycleMs() % 1);
                Bitmap before = draw(v, age, 0).copy(Bitmap.Config.ARGB_8888, false);
                if (success) v.showSuccessAt(age); else v.showFailure(true);
                assertTrue("Handoff at " + age, before.sameAs(draw(v, age, 0)));
                before.recycle();
            }
        }
    }
}
