package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.mix;
import static com.yusd.pixel2dface.LockGlyph.HALF_WIDTH;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;

/** Two depths of moving light inside a single, small glass lock case. */
final class PadlockGlass {
    private static final int SEGMENTS = 32;
    private static final float TOP = -2.7f, FOOT = 15.25f, RIM = 1.72f;
    private static final float[] SIN = new float[SEGMENTS+1], COS = new float[SEGMENTS+1];
    static {
        for (int i=0; i<=SEGMENTS; i++) {
            double a = 2.63*(2.0*i/SEGMENTS-1);
            SIN[i] = (float)Math.sin(a);
            COS[i] = (float)Math.cos(a);
        }
    }

    private final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);
    private final Path window = new Path(), wave = new Path(), crest = new Path();
    private final Matrix drift = new Matrix();
    private final Shader glass = new LinearGradient(-3,TOP,0,FOOT,
            new int[]{0xee657cab,0xdc192950,0xcc173254,0xf3406ca6},
            new float[]{0,.27f,.6f,1},Shader.TileMode.CLAMP);
    private final Shader rear = new LinearGradient(-10,2,9,7,
            new int[]{0xff846cff,0xff5683ff,0xffb1dbff},null,Shader.TileMode.CLAMP);
    private final Shader water = new LinearGradient(-1.38f,0,0,10,
            new int[]{0xffa5ffff,0xff2aeaff,0xff108cfc,0xff434be9,0xff8d85ff},
            new float[]{0,.25f,.55f,.83f,1},Shader.TileMode.CLAMP);
    private final Shader rim = new LinearGradient(-3,TOP,3,FOOT,
            new int[]{0xffffffff,0xffcee8ff,0xff9cc5ff,0xffe6faff},
            new float[]{0,.4f,.86f,1},Shader.TileMode.CLAMP);
    private final Shader bevel = new LinearGradient(-10,0,10,0,
            new int[]{0xa4e4fcff,0x345499fd,0x15ffffff,0x00263163,0x73224485,0x98badeff},
            new float[]{0,.12f,.33f,.66f,.90f,1},Shader.TileMode.CLAMP);

    void draw(Canvas canvas, float sine, float cosine, float ms, float closed, float turn) {
        float lift = ease(39,247,ms);
        float pressure = ease(0,64,ms)*(1-lift);
        float white = mix(ease(123,353,ms),1,closed);
        float radius = mix(4.9f-.92f*lift,3,closed);
        if (white < 1) {
            float live = (1-ease(71,239,ms))*(1-closed);
            float level = mix(6.38f+1.91f*cosine+.76f*pressure,TOP-2,lift);
            level = mix(level,FOOT+1,closed);
            window.rewind();
            window.addRoundRect(-HALF_WIDTH+.56f,TOP+.56f,HALF_WIDTH-.56f,FOOT-.56f,
                    radius-.56f,radius-.56f,Path.Direction.CW);
            int save = canvas.save();
            canvas.clipPath(window);
            fill(glass);
            canvas.drawPath(window,ink);
            surface(canvas,level-1.12f,cosine,-sine,live,turn-pressure,true);
            surface(canvas,level,sine,cosine,live,turn-pressure,false);
            fill(bevel);
            canvas.drawPath(window,ink);
            canvas.restoreToCount(save);
            ink.setStyle(Paint.Style.STROKE);
            ink.setShader(rim);
            ink.setStrokeWidth(RIM);
            float r = RIM/2;
            canvas.drawRoundRect(-HALF_WIDTH+r,TOP+r,HALF_WIDTH-r,FOOT-r,radius-r,radius-r,ink);
        }
        if (white > 0) {
            ink.setShader(null);
            ink.setColor(Color.WHITE);
            ink.setAlpha(Math.round(255*white));
            ink.setStyle(Paint.Style.FILL);
            canvas.drawRoundRect(-HALF_WIDTH,TOP,HALF_WIDTH,FOOT,radius,radius,ink);
        }
    }

    private void surface(Canvas canvas, float level, float sine, float cosine,
            float live, float turn, boolean back) {
        wave.rewind();
        for (int i=0; i<=SEGMENTS; i++) {
            float u = 2f*i/SEGMENTS-1;
            float travel = SIN[i]*cosine-COS[i]*sine;
            float slope = u*(.64f*cosine + 2.25f*turn);
            // The meniscus curves up against both walls even on the way down.
            float y = level + live*((back ? -1.85f : 1.91f)*travel-slope-.96f*u*u*u*u);
            if (i==0) wave.moveTo(-HALF_WIDTH,y);
            else wave.lineTo(HALF_WIDTH*u,y);
        }
        if (!back) crest.set(wave);
        wave.lineTo(HALF_WIDTH,FOOT);
        wave.lineTo(-HALF_WIDTH,FOOT);
        wave.close();
        if (back) {
            fill(rear);
        } else {
            // Stretch the colour ramp with the depth of the liquid so its
            // lower edge never becomes a hard stop as the level rises.
            drift.setScale(1,Math.max(.35f,(FOOT-level+3.9f)*.1f));
            drift.postTranslate(0,level-1.9f);
            water.setLocalMatrix(drift);
            fill(water);
        }
        canvas.drawPath(wave,ink);
        if (!back) {
            ink.setStyle(Paint.Style.STROKE);
            ink.setShader(null);
            ink.setColor(0xe4d5ffff);
            ink.setStrokeWidth(.82f);
            canvas.drawPath(crest,ink);
        }
    }

    private void fill(Shader surface) {
        ink.setStyle(Paint.Style.FILL);
        ink.setColor(Color.WHITE);
        ink.setShader(surface);
    }
}
