package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.IslandMotion.sample;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PathMeasure;

/** Draw in the shell's design coordinates. All marks share the moving optical centre. */
final class IslandGlyph {
    static final int SILVER = 0xff999999;
    static final int GREEN = 0xff34fd61;
    private static final float[] REVEAL = {0,5,16,32,52,71,88,102,114,124,133,140,146,150,152,153};
    private static final float[] MAGNIFY = {.62f,.69f,.76f,.82f,.87f,.91f,.945f,.965f,.985f,1,1.01f,1.015f,1.015f,1.01f,1};
    private static final float[] IN_Y = {10,6,1,-2,-3,-4,-4,-3,-2,-1,0,0,1,1,2};
    private static final float[] DISMISS = {1,.986f,.945f,.884f,.823f,.76f,.705f,.67f};
    private static final float[] OUT_Y = {2,2,3,6,10,14,17,18};
    private static final float[] FADE = {1,.975f,.896f,.77f,.585f,.358f,.112f,0};
    // Distance along the stroke. Ease into the corner, then accelerate up the long arm.
    private static final float[] SIGN = {0,.064f,.215f,.325f,.442f,.657f,.846f,.956f,.995f,1};
    private final Path check = new Path();
    private final PathMeasure measure = new PathMeasure();
    private final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final LockGlyph lockGlyph = new LockGlyph();
    private final IslandScan scan = new IslandScan();
    private final IslandOrbit orbit = new IslandOrbit();
    private final IslandLens lens = new IslandLens();

    IslandGlyph() {
        check.moveTo(-41,-1.5f);
        check.lineTo(-14,26);
        check.quadTo(-10,30,-6.5f,26);
        check.lineTo(42,-30);
        measure.setPath(check,false);
        ink.setStyle(Paint.Style.STROKE);
        ink.setStrokeCap(Paint.Cap.ROUND);
        ink.setStrokeJoin(Paint.Join.ROUND);
    }

    void draw(Canvas canvas, float shell, float surfaceFrame, float age, boolean motion, float lock, float lockScale, boolean retry) {
        float frame = IslandMotion.glyphFrame(age, shell, motion, retry);
        if ((frame <= 42 && lock == 0) || frame >= IslandMotion.CLOSE+FADE.length-1) return;
        scan.pose(age,frame,motion,lock);
        boolean spinning = frame > IslandMotion.WAIT && motion;
        float gather = spinning ? ease(0,.56f,lock) : 0;
        float closed = spinning ? ease(.56f,1,lock) : ease(.23f,1,lock);
        float reveal = sample(REVEAL, frame-42) / 153;
        float fade = sample(FADE, frame-102);
        float size = sample(MAGNIFY, frame-44) * sample(DISMISS, frame-102);
        size *= 1 - .043f*ease(59,62,frame)*(1-ease(63,66,frame));
        float offset = frame < 102 ? sample(IN_Y, frame-44) : sample(OUT_Y, frame-102);
        size = FocusRibbon.mix(size,lockScale,closed);
        canvas.translate(0,offset*(1-Math.max(gather,closed)));
        canvas.scale(size,size);
        if (closed > 0) reveal = FocusRibbon.mix(reveal,1,closed);
        boolean mesh = (scan.active() || frame > 62) && frame < 90;
        float sigma = motion ? IslandLens.sigma(frame,surfaceFrame,size,lock,retry) : 0;
        Canvas dst = lens.begin(canvas,sigma,mesh);
        if (closed > 0) {
            int saved = dst.save();
            dst.scale(1/IslandSurface.UNIT,1/IslandSurface.UNIT);
            if (spinning) lockGlyph.fromCircle(dst,closed,Color.WHITE);
            else lockGlyph.draw(dst,closed,FocusRibbon.blend(SILVER,Color.WHITE,closed),reveal);
            dst.restoreToCount(saved);
        } else if (frame <= 62 && !scan.active()) {
            stroke(SILVER,10.5f,reveal);
            for (int q = 0; q < 4; q++) {
                int save = dst.save();
                dst.rotate(q * 90);
                path.rewind();
                path.moveTo(-84.6f,-38);
                path.lineTo(-84.6f,-47);
                path.cubicTo(-84.6f,-69,-69.2f,-85.5f,-47,-85.5f);
                path.lineTo(-39,-85.5f);
                dst.drawPath(path,ink);
                dst.restoreToCount(save);
            }
        } else if (frame < 90) {
            orbit.draw(dst,frame,age,shell,scan,reveal,gather);
        } else {
            stroke(GREEN,11.7f,fade);
            dst.drawCircle(0,0,86,ink);
        }

        if (frame < 68) {
            float turn = ease(62,67.7f,frame);
            int save = dst.save();
            scan.aim(dst);
            float retreat = ease(.03f,.58f,lock);
            dst.scale(1 - .26f*retreat,1 - .26f*retreat);
            dst.translate(-1.6f + 34*turn, -1);
            dst.scale(1 - .48f*turn, 1 - .04f*turn);
            float exposure = ease(62.7f,65.5f,frame)*(1-ease(65.5f,68,frame));
            float light = reveal*(1-retreat)*(1-turn*turn)*(1-.23f*turn);
            int color = FocusRibbon.blend(scan.faceColor(),GREEN,turn*turn);
            if (exposure > 0) {
                // Sample a short, continuous horizontal shutter across the moving features.
                int trail = dst.save();
                dst.translate(-14*exposure,0);
                for (int i = 1; i <= 7; i++) {
                    face(dst,color,light*exposure*i*.023f);
                    dst.translate(2*exposure,0);
                }
                dst.restoreToCount(trail);
            }
            face(dst,color,light*(1-.35f*exposure));
            dst.restoreToCount(save);
        } else if (frame > 82 && lock == 0) {
            // Sign only after a confirmed result. The rim and the ink share one
            // optical layer, so they leave with identical focus, scale and opacity.
            float amount = sample(SIGN,frame-82);
            float pressure = ease(0,.072f,amount);
            stroke(GREEN,13.6f*pressure,fade*pressure);
            if (amount >= 1) {
                dst.drawPath(check,ink);
            } else if (pressure > 0) {
                path.rewind();
                if (measure.getSegment(0,measure.getLength()*amount,path,true))
                    dst.drawPath(path,ink);
            }
        }
        lens.end(canvas,dst);
    }

    private void face(Canvas canvas, int color, float light) {
        stroke(color,12.7f,light);
        canvas.drawLine(-34,-25,-34,-13,ink);
        canvas.drawLine(34,-25,34,-13,ink);
        stroke(color,8.8f,light);
        path.rewind();
        path.moveTo(3,-26);
        path.lineTo(3,4);
        path.cubicTo(3,10,0,12,-5,12);
        path.lineTo(-9,12);
        canvas.drawPath(path,ink);
        path.rewind();
        path.moveTo(-27,29);
        path.cubicTo(-13,44.5f,13,44.5f,27,29);
        canvas.drawPath(path,ink);
    }

    private void stroke(int color, float width, float light) {
        ink.setColor(color);
        ink.setStrokeWidth(width);
        ink.setAlpha(Math.round(255 * light));
    }
}
