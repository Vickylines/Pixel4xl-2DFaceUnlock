package com.yusd.pixel2dface;

import static org.junit.Assert.*;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, qualifiers = "560dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public final class IslandLensTest {
    private final Bitmap image = Bitmap.createBitmap(616,308,Bitmap.Config.ARGB_8888);
    private final Canvas canvas = new Canvas(image);

    @Test public void aBlurredStrokeKeepsItsCenterAndDoesNotLeaveAnOldImage() {
        IslandLens lens = new IslandLens();
        Paint brush = new Paint();
        brush.setColor(0xff29e766);
        canvas.translate(308,154);
        for (float sigma : new float[]{1.25f,3,6.25f,9.25f}) {
            image.eraseColor(Color.TRANSPARENT);
            Canvas mark = lens.begin(canvas,sigma,false);
            mark.drawRect(-5,-50,5,50,brush);
            lens.end(canvas,mark);
            float center = 0, energy = 0, second = 0;
            for (int x=-48; x<48; x++) {
                int pixel = image.getPixel(308+x,154);
                float a = Color.alpha(pixel)/255f;
                energy += a;
                center += (x+.5f)*a;
                second += (x+.5f)*(x+.5f)*a;
            }
            assertEquals("Energy at sigma " + sigma,10,energy,.15f);
            assertEquals("Centroid at sigma " + sigma,0,center/energy,.12f);
            assertEquals("Profile at sigma " + sigma,sigma,
                    Math.sqrt(second/energy-8.25),.22);
            image.eraseColor(Color.TRANSPARENT);
            mark = lens.begin(canvas,sigma,false);
            lens.end(canvas,mark);
            assertEquals(Color.TRANSPARENT,image.getPixel(308,154));
        }
    }

    @Test public void confirmationStaysSharpUntilTheDismissalPullsItOutOfFocus() {
        UnlockFaceAnimationView v = new UnlockFaceAnimationView(
                RuntimeEnvironment.getApplication(),AnimationStyle.ISLAND);
        v.layout(0,0,616,308);
        v.showSuccessAt(150);
        int[] softRim = new int[3];
        int n = 0;
        for (int t : new int[]{1150,1319,1358}) {
            image.eraseColor(Color.BLACK);
            v.drawFrameAt(canvas,(t-150f)/v.resultDuration(),t);
            int peak = 0;
            for (int x=341; x<=399; x++)
                peak = Math.max(peak,Color.green(image.getPixel(x,154)));
            for (int x=341; x<=399; x++) {
                int p = Color.green(image.getPixel(x,154));
                if (p>.05f*peak && p<.8f*peak) softRim[n]++;
            }
            if (n==0) assertTrue(peak>245);
            if (n==2) assertTrue(peak>45 && peak<125);
            n++;
        }
        assertTrue("No crisp rest",softRim[0]<=3);
        assertTrue("No focus change",softRim[1]>softRim[0]+2);
        assertTrue("Blur lost as ring shrinks",softRim[2]>softRim[1]);
    }

    @Test public void quietStatesAndTheClosedLockNeverBorrowBlur() {
        assertEquals(0,IslandLens.sigma(92,92,1,0,false),0);
        assertEquals(0,IslandLens.sigma(57,44,1,0,true),0);
        assertEquals(0,IslandLens.sigma(72,62,1,1,false),0);
        assertTrue(IslandLens.sigma(49,45,1,0,false)>4);
        assertTrue(IslandLens.sigma(68,58,1,0,false)>0);
    }
}
