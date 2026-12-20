package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.IslandMotion.sample;

import android.annotation.TargetApi;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.graphics.RenderEffect;
import android.graphics.RenderNode;
import android.graphics.Shader;
import android.os.Build;

/** Focus the mark as a single image. Never sample the keyguard or blur the caption. */
final class IslandLens {
    // Standard deviations measured in the shell's coordinate space, independent
    // of the early scan turn and of the mark's own magnification.
    private static final float[] ENTER = {6f,5.5f,5.11f,4.77f,4.56f,4.14f,3.54f,2.97f,2.38f,1.83f,1.14f,.47f,0};
    private static final float[] LEAVE = {0,.57f,1.34f,2.62f,4.02f,5.32f,6.56f,7.15f};
    private static final int HALF = 128;
    private static final int SIZE = 2*HALF;
    private static final int STEPS = 8, MAX = 11*STEPS;
    private Gpu gpu;
    private Software cpu;
    private int level;

    static float sigma(float frame, float shell, float size, float lock, boolean retry) {
        float enter = retry ? 0 : sample(ENTER,shell-42);
        float exit = sample(LEAVE,shell-102);
        float spin = 1.36f * ease(62,69,frame) * (1-ease(77,86,frame));
        float radius = (float)Math.sqrt(enter*enter+exit*exit+spin*spin);
        return radius * (1-ease(0,.48f,lock)) / size;
    }

    Canvas begin(Canvas out, float sigma, boolean mesh) {
        level = Math.min(MAX,Math.round(STEPS*sigma));
        boolean hardware = out.isHardwareAccelerated();
        if (level < 3 && (hardware || !mesh)) return out;
        if (hardware && Build.VERSION.SDK_INT >= 31) {
            if (gpu == null) gpu = new Gpu();
            return gpu.begin(level);
        }
        if (cpu == null) cpu = new Software();
        return cpu.begin();
    }

    void end(Canvas out, Canvas mark) {
        if (out == mark) return;
        if (Build.VERSION.SDK_INT >= 31 && mark.isHardwareAccelerated()) {
            gpu.end(out);
        } else {
            cpu.end(out,level);
        }
    }

    @TargetApi(31)
    private static final class Gpu {
        private final RenderEffect[] effects = new RenderEffect[MAX+1];
        private final RenderNode node = new RenderNode("Island mark");

        Gpu() { node.setPosition(-HALF,-HALF,HALF,HALF); }

        Canvas begin(int level) {
            if (effects[level] == null) {
                float radius = Math.max(.01f,(level/(float)STEPS-.5f)*1.73205f);
                effects[level] = RenderEffect.createBlurEffect(radius,radius,Shader.TileMode.DECAL);
            }
            node.setRenderEffect(effects[level]);
            Canvas canvas = node.beginRecording();
            canvas.translate(HALF,HALF);
            return canvas;
        }

        void end(Canvas out) {
            node.endRecording();
            out.drawRenderNode(node);
        }
    }

    // Bitmap previews and API 29/30. Use two separable Gaussian passes on
    // premultiplied pixels. A bilinear tap covers two adjacent kernel weights.
    private static final class Software {
        // Preserve fractional light through both passes. Eight-bit additive
        // blending rounds a dim sample up again on every tap.
        private final Bitmap art = Bitmap.createBitmap(SIZE,SIZE,Bitmap.Config.RGBA_F16);
        private final Bitmap scratch = Bitmap.createBitmap(SIZE,SIZE,Bitmap.Config.RGBA_F16);
        private final Canvas mark = new Canvas(art), pass = new Canvas(scratch);
        private final RectF bounds = new RectF(-HALF,-HALF,HALF,HALF);
        private final Paint filter = new Paint(Paint.FILTER_BITMAP_FLAG);
        private final Paint add = new Paint(Paint.FILTER_BITMAP_FLAG);
        private final Kernel[] kernels = new Kernel[MAX+1];

        Software() { add.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.ADD)); }

        Canvas begin() {
            art.eraseColor(Color.TRANSPARENT);
            mark.save();
            mark.translate(HALF,HALF);
            return mark;
        }

        void end(Canvas out, int level) {
            mark.restore();
            if (level >= 3) {
                Kernel k = kernels[level];
                if (k == null) kernels[level] = k = new Kernel(level/(float)STEPS);
                scratch.eraseColor(Color.TRANSPARENT);
                apply(k,pass,art,1,0);
                art.eraseColor(Color.TRANSPARENT);
                apply(k,mark,scratch,0,1);
            }
            out.drawBitmap(art,null,bounds,filter);
        }

        private void apply(Kernel k, Canvas dst, Bitmap src, int dx, int dy) {
            for (int i=0; i<k.weight.length; i++) {
                if (k.weight[i] == 0) continue;
                add.setAlpha(k.weight[i]);
                float shift = k.offset[i];
                dst.drawBitmap(src,dx*shift,dy*shift,add);
                if (i>0) dst.drawBitmap(src,-dx*shift,-dy*shift,add);
            }
        }
    }

    private static final class Kernel {
        final float[] offset;
        final int[] weight;

        Kernel(float sigma) {
            int n = 1+(int)Math.ceil(1.6*sigma);
            offset = new float[n];
            weight = new int[n];
            double sum = 1;
            for (int j=1; j<=2*n-2; j++) sum += 2*Math.exp(-.5*j*j/(sigma*sigma));
            int used = 0;
            double area = 0;
            for (int i=n-1; i>0; i--) {
                int j = 2*i-1;
                double a = Math.exp(-.5*j*j/(sigma*sigma));
                double b = Math.exp(-.5*(j+1)*(j+1)/(sigma*sigma));
                offset[i] = j+(float)(b/(a+b));
                area += (a+b)*255/sum;
                weight[i] = (int)Math.round(area)-used;
                used += weight[i];
            }
            weight[0] = 255-2*used;
        }
    }
}
