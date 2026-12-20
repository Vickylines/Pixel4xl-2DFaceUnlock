package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.mix;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;

/** A seated shackle above a tide of light. Only a confirmed result can lift it. */
final class PadlockGlyph {
    static final long DURATION_MS = 430;
    static final long CYCLE_MS = 1560;
    private static final float PIN = LockGlyph.SHOULDER;
    private final Paint pin = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint shadow = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arch = new Path(), arm = new Path();
    private final PadlockGlass glass = new PadlockGlass();
    private final LockGlyph lock = new LockGlyph();
    private final Shader hinge = new LinearGradient(0,-18.9f,0,-8.8f,
            new int[]{0xffffffff,0xff9cbee7,0xff7f9fc6,0xffb2d9ff},
            new float[]{0,.38f,.76f,1},Shader.TileMode.CLAMP);
    private final Shader porcelain = new LinearGradient(-7,-5,7,-12,
            new int[]{0xffa0ddff,0xffffffff,0xfff0f7ff,0xffadbbec,0xffe9f4ff},
            new float[]{0,.31f,.57f,.77f,1},Shader.TileMode.CLAMP);

    PadlockGlyph() {
        pin.setColor(Color.WHITE);
        pin.setStrokeCap(Paint.Cap.ROUND);
        pin.setStrokeWidth(LockGlyph.WALL);
        pin.setStyle(Paint.Style.STROKE);
        shadow.set(pin);
        shadow.setShadowLayer(2.7f,0,1.2f,0x99071d41);
    }

    void draw(Canvas canvas, float phase, float ms, float closed, boolean motion) {
        if (closed >= 1) {
            canvas.scale(FocusFailure.COMPACT_SCALE,FocusFailure.COMPACT_SCALE);
            lock.fromCircle(canvas,1,Color.WHITE);
            return;
        }
        double a = motion ? 2*Math.PI*(phase+ms/CYCLE_MS) : 0;
        float sine = (float)Math.sin(a), cosine = (float)Math.cos(a);
        float idle = motion ? (1-ease(0,158,ms))*(1-closed) : 0;
        float dip = ease(0,43,ms)*(1-ease(43,128,ms));
        float lift = ease(8,119,ms);
        float swing = ease(80,332,ms);
        float seat = ease(235,348,ms)*(1-ease(348,DURATION_MS,ms));
        float height = 7.12f*lift-2.37f*ease(234,412,ms)-.46f*seat;
        // Project the free leg around the right pivot. At the edge-on pose
        // the crown is still a rounded bend and the hinge remains seated.
        double angle = Math.PI*(swing+.037f*seat);
        float depth = (float)Math.sin(angle);
        float reach = PIN*(float)Math.cos(angle)*(1+.074f*depth);
        float center = PIN-reach, free = PIN-2*reach;
        float top = -14.1f-height-1.28f*depth;
        float roll = -1.56f*depth;
        arch.rewind();
        arch.moveTo(PIN,-1.69f);
        arch.lineTo(PIN,top+7.05f);
        arch.cubicTo(PIN,top+2.65f,center+.60f*reach+roll,top,center+roll,top);
        arm.rewind();
        arm.moveTo(center+roll,top);
        arm.cubicTo(center-.60f*reach+roll,top,free,top+2.65f+2*depth,free,top+7.05f+2*depth);
        arm.lineTo(free,-1.69f-height+1.44f*depth);
        arch.addPath(arm);

        float size = mix(.64f+.01f*sine*idle,FocusFailure.COMPACT_SCALE,closed);
        canvas.translate(-2.47f*swing,-.34f*sine*idle+.69f*dip+.42f*lift-.77f*depth+.30f*seat);
        canvas.rotate(1.94f*sine*idle-3.3f*depth+.98f*seat);
        canvas.scale(size*(1+.015f*dip),size*(1-.045f*dip));
        shadow.setStyle(Paint.Style.STROKE);
        shadow.setColor(0xff15233a);
        shadow.setAlpha(Math.round(162*(1-closed)));
        canvas.drawPath(arch,shadow);
        shadow.setStyle(Paint.Style.FILL);
        canvas.drawRoundRect(-LockGlyph.HALF_WIDTH,-2.7f,LockGlyph.HALF_WIDTH,15.25f,4.7f,4.7f,shadow);
        pin.setShader(null);
        float overlap = ease(.4f,1,depth);
        pin.setColor(Color.WHITE);
        canvas.drawPath(arch,pin);
        float reflection = (1-closed)*(1-ease(96,305,ms));
        if (reflection>0) {
            pin.setShader(porcelain);
            pin.setAlpha(Math.round(255*reflection*(1-overlap)));
            canvas.drawPath(arch,pin);
        }
        if (overlap > 0) {
            // Carry the near highlight around the crown and let the hinge
            // recede behind the free leg as their projections overlap.
            pin.setShader(hinge);
            pin.setAlpha(Math.round(255*overlap));
            canvas.drawPath(arch,pin);
            pin.setShader(null);
            pin.setColor(Color.WHITE);
            pin.setAlpha(Math.round(255*overlap));
            canvas.drawPath(arm,pin);
        }
        glass.draw(canvas,sine,cosine,ms,closed,depth);
    }
}
