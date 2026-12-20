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

/** The two planes must settle from the displayed angle, even during the first fold. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, qualifiers = "560dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public final class IslandInterruptionTest {
    private static final int SIZE = 192;
    private final Bitmap bitmap = Bitmap.createBitmap(616,308,Bitmap.Config.ARGB_8888);
    private final Canvas canvas = new Canvas(bitmap);
    private int[] current = new int[SIZE*SIZE], last = new int[SIZE*SIZE];

    private static UnlockFaceAnimationView island() {
        UnlockFaceAnimationView view = new UnlockFaceAnimationView(
                RuntimeEnvironment.getApplication(),AnimationStyle.ISLAND);
        view.layout(0,0,616,308);
        return view;
    }

    private void sample(UnlockFaceAnimationView view, float age, float fraction) {
        bitmap.eraseColor(Color.BLACK);
        view.drawFrameAt(canvas,fraction,age);
        int[] swap = last;
        last = current;
        current = swap;
        bitmap.getPixels(current,0,SIZE,308-SIZE/2,154-SIZE/2,SIZE,SIZE);
    }

    @Test public void everyRejectionConvergesToTheSameClosedLock() {
        int[] lock = null;
        for (int age : new int[]{170,360,380,381,419,450,479,480,525,550,564,685,
                724,811,982,1070,1224,1396,1499,1500,1910,2671,4160}) {
            UnlockFaceAnimationView view = island();
            sample(view,age,0);
            view.showFailure(true);
            sample(view,age,0);
            assertArrayEquals("Rejection snap at " + age,last,current);
            for (int dt=8; dt<=192; dt+=8) {
                sample(view,age+dt,dt/(float)view.resultDuration());
                int lit = 0;
                for (int pixel : current) if (Color.green(pixel) > 70) lit++;
                // The 170 ms failure arrives before focus reaches full brightness.
                if (age >= 360 || dt > 60)
                    assertTrue("Missing contour at " + age + " + " + dt,lit > 475);
            }
            // During very early rejection the entire container is still
            // expanding at 192 ms. Compare once it has reached the hint size.
            sample(view,age+650,650f/view.resultDuration());
            if (lock == null) lock = current.clone();
            else assertArrayEquals("Unsettled symbol after " + age,lock,current);
        }
    }

    @Test public void greenSearchDoesNotCarryAWhiteVertexAcrossTheSeam() {
        UnlockFaceAnimationView view = island();
        for (int frame = 139; frame <= 520; frame++) {
            float t = frame*1000f/240;
            sample(view,t,0);
            for (int pixel : current)
                if (Color.green(pixel)>190 && Color.red(pixel)>160)
                    fail("White vertex on the orbit at " + t);
        }
    }

    @Test public void theReceiptFrameDoesNotChangeVelocityOrRestartTheTurn() {
        for (int age : new int[]{150,350,545,715,801,938,1040,1067,1350,1499,1500,1730,3088}) {
            UnlockFaceAnimationView scan = island(), accepted = island();
            accepted.showSuccessAt(age);
            // The first half millisecond of the response should follow the
            // moving scan, even when the result arrives on a cycle boundary.
            sample(scan,age+.5f,0);
            sample(accepted,age+.5f,.5f/accepted.resultDuration());
            long delta = 0;
            for (int k=0;k<last.length;k++)
                delta += Math.abs(Color.green(current[k])-Color.green(last[k]));
            assertTrue("Lost momentum at " + age,delta < last.length);
            float signed = accepted.resultDuration()-500;
            sample(accepted,age+signed,signed/accepted.resultDuration());
            assertTrue("Missing short stroke at " + age,green(-22,7)>190);
            assertTrue("Missing corner at " + age,green(-8,19)>190);
            assertTrue("Missing upstroke at " + age,green(16,-5)>190);
            assertTrue("Unexpected face at " + age,green(-28,-12)<32 && green(0,38)<32);
        }
    }

    @Test public void confirmationWritesOneCheckAndDepartsWithTheRing() {
        for (int age : new int[]{50,150,900,4300}) {
            UnlockFaceAnimationView view = island();
            view.showSuccessAt(age);
            at(view,age,320);
            assertTrue("Early check at " + age,green(-22,7)<32);
            at(view,age,390);
            assertTrue(green(-22,7)>190 && green(-8,19)>190);
            assertTrue("Long stroke preceded its corner",green(16,-5)<32);
            at(view,age,520);
            assertTrue(green(16,-5)>190 && green(30,-20)>190);
            at(view,age,738.75f);
            // The signature stays inside the same defocused layer as its rim.
            assertTrue(green(-19,-2)>100 && green(14,-13)>100 && green(56,-8)>100);
            at(view,age,846);
            for (int pixel : current) assertTrue(Color.green(pixel)<16);
        }
    }

    private void at(UnlockFaceAnimationView view, int age, float msFromTurn) {
        float elapsed = view.resultDuration()-IslandMotion.RESULT_MS+msFromTurn;
        sample(view,age+elapsed,elapsed/view.resultDuration());
    }

    private int green(int x, int y) {
        return Color.green(bitmap.getPixel(308+x,154+y));
    }
}
