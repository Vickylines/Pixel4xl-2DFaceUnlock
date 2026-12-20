package com.yusd.pixel2dface;

import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

/** Inspect the native renderer through the same view used by the animation preview. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, qualifiers = "560dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public final class IslandOrbitRenderingTest {
    private static final int SIZE = 160;
    private final int[] pixels = new int[SIZE*SIZE];
    private UnlockFaceAnimationView view;
    private Bitmap image;
    private Canvas canvas;

    @Before public void startQuickConfirmation() {
        view = new UnlockFaceAnimationView(RuntimeEnvironment.getApplication(), AnimationStyle.ISLAND);
        view.layout(0,0,616,308);
        view.showSuccessAt(150);
        image = Bitmap.createBitmap(SIZE,SIZE,Bitmap.Config.ARGB_8888);
        canvas = new Canvas(image);
        canvas.translate((SIZE-view.getWidth())/2f,(SIZE-view.getHeight())/2f);
    }

    private void render(float ms) {
        image.eraseColor(Color.BLACK);
        view.drawFrameAt(canvas,(ms-150f)/view.resultDuration(),ms);
        image.getPixels(pixels,0,SIZE,0,0,SIZE,SIZE);
    }

    @Test public void noWhiteFragmentsBetweenDisplayFrames() {
        // At 1104.17 ms the back meridian used to generate a nearly collinear
        // triangle. Sample the full view, including that subframe and its neighbours.
        Bitmap full = Bitmap.createBitmap(view.getWidth(),view.getHeight(),Bitmap.Config.ARGB_8888);
        Canvas target = new Canvas(full);
        for (int i = 126; i < 320; i++) {
            float ms = i*1000f/240;
            full.eraseColor(Color.BLACK);
            view.drawFrameAt(target,(ms-150f)/view.resultDuration(),ms);
            full.getPixels(pixels,0,SIZE,228,74,SIZE,SIZE);
            for (int pixel : pixels) {
                if (Color.green(pixel) > 190 && Color.red(pixel) > 160)
                    throw new AssertionError("White fragment in the green orbit at " + ms + " ms");
            }
        }
    }

    @Test public void lowerRimHasNoCutWhereTheCornersMeet() {
        // The scanning turn now starts 387 ms earlier. Keep checking the
        // original junction at the same pose, independent of the new clock.
        render(IslandMotion.TURN_MS+200);
        // The projected lower arc crosses this strip at the seam between its halves.
        // Follow the brightest point of the stroke rather than relying on one row.
        for (int x = 58; x <= 71; x++) {
            int peak = 0;
            for (int y = 102; y <= 114; y++)
                peak = Math.max(peak,Color.green(pixels[y*SIZE+x]));
            assertTrue("Open seam at x=" + x,peak > 32);
        }
    }

    @Test public void samplingChangesKeepTheSameContourAtTheHandoff() {
        // Test the actual new timing of the open/closed rim boundary, the
        // sustained orbit entering cruise, and its wrap at each full turn.
        int[] previous = new int[SIZE*SIZE];
        for (float ms : new float[]{IslandMotion.TURN_MS, IslandMotion.TURN_MS+100,
                IslandMotion.TURN_MS+5.45f/IslandMotion.FRAMES_PER_MS,
                IslandMotion.TURN_MS+10/IslandMotion.FRAMES_PER_MS,
                IslandMotion.CYCLE_MS,2*IslandMotion.CYCLE_MS}) {
            view = new UnlockFaceAnimationView(RuntimeEnvironment.getApplication(), AnimationStyle.ISLAND);
            view.layout(0,0,616,308);
            for (float dt : new float[]{-.1f,.1f}) {
                image.eraseColor(Color.BLACK);
                view.drawFrameAt(canvas,0,ms+dt);
                image.getPixels(dt < 0 ? previous : pixels,0,SIZE,0,0,SIZE,SIZE);
            }
            long difference = 0;
            for (int i = 0; i < pixels.length; i++)
                difference += Math.abs(Color.green(previous[i])-Color.green(pixels[i]));
            assertTrue("Contour pop at " + ms + " ms",difference < 2L*pixels.length);
        }
    }

    @Test public void turningRimsDoNotSparkleAtTheirPoles() {
        for (int i = 34; i <= 82; i++) {
            render(Math.round(i*1000f/60));
            for (int y = 1; y < SIZE-1; y++) {
                for (int x = 1; x < SIZE-1; x++) {
                    int p = y*SIZE+x;
                    int limit = Color.green(pixels[p])-64;
                    if (limit <= 0) continue;
                    int dim = 0;
                    for (int r = -1; r <= 1; r++)
                        for (int c = -1; c <= 1; c++)
                            if (Color.green(pixels[p+r*SIZE+c]) < limit) dim++;
                    // A lone pixel much brighter than the local median is a folded triangle.
                    if (dim >= 5) throw new AssertionError("Bright spike on frame " + i + " at " + x + "," + y);
                }
            }
        }
    }

    @Test public void faceAndRimsExchangeLightGradually() {
        long previous = -1;
        for (int i = 23; i <= 80; i++) {
            render(Math.round(i*1000f/60));
            long light = 0;
            for (int pixel : pixels) light += Color.green(pixel);
            if (previous >= 0)
                assertTrue("Brightness flash on frame " + i, Math.abs(light-previous) < 7L*pixels.length);
            previous = light;
        }
    }
}
