package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.blend;
import static com.yusd.pixel2dface.FocusRibbon.mix;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

/** A small face follows the travelling light, blinks, then signs with its smile. */
final class FaceHalo {
    static final long CYCLE_MS = 2040;
    static final long RESULT_MS = 670;
    private static final int PEARL = 0xfff1fbff, MINT = 0xff80f5c0;
    private final HaloBand halo = new HaloBand();
    private final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final LockGlyph lock = new LockGlyph();

    FaceHalo() {
        ink.setStrokeCap(Paint.Cap.ROUND);
        ink.setStrokeJoin(Paint.Join.ROUND);
        ink.setStyle(Paint.Style.STROKE);
    }

    void draw(Canvas canvas, float phase, float success, float rejected, float lockScale) {
        if (rejected >= .46f) {
            float close = ease(.46f,1,rejected);
            float size = mix(1,lockScale,close);
            canvas.scale(size,size);
            lock.fromCircle(canvas,close,blend(PEARL,0xffffffff,close));
            return;
        }
        float arrest = ease(0,.46f,rejected);
        float bounce = ease(.37f,.60f,success)*(1-ease(.60f,.92f,success));
        float radius = LockGlyph.CIRCLE-.96f*bounce;
        int tint = blend(PEARL,MINT,ease(0,.49f,success));
        if (success < .62f) {
            halo.draw(canvas,phase,success,arrest,tint,radius);
        } else {
            ink.setStrokeWidth(LockGlyph.CIRCLE_WIDTH);
            ink.setColor(tint);
            canvas.drawCircle(0,0,radius,ink);
        }
        double a = Math.PI*2*phase;
        float turn = (float)Math.sin(a-.24);
        float nod = (float)Math.cos(a-.24);
        float look = (1-arrest)*(1-ease(0,.42f,success));
        float blink = ease(.628f,.661f,phase)*(1-ease(.661f,.717f,phase))*look;
        float open = (1-ease(.025f,.266f,success))*(1-arrest);
        float gather = ease(.08f,.397f,success);
        int save = canvas.save();
        canvas.translate(1.64f*turn*look,-1.25f*nod*look);
        canvas.rotate(4.1f*turn*look);
        float size = mix(.935f,1,1-look)*(1+.037f*bounce)*(1-.42f*arrest);
        canvas.scale(size*(1-.063f*turn*turn*look),size*(1-.042f*nod*nod*look));
        if (open > 0) {
            for (int side=-1; side<=1; side+=2) {
                float toward = side*turn*look;
                float half = (1.64f+.15f*toward)*(1-blink)*open;
                float x = side*(8.22f-.39f*toward);
                float y = -5.6f+.78f*blink+.35f*toward*nod;
                float curve = ease(.66f,1,blink);
                int blue = blend(tint,0xff89ccff,.37f*(1-toward)*look);
                color(blend(blue,0xffffebb8,.74f*ease(.12f,.98f,toward)),open,3.24f-.96f*curve);
                path.rewind();
                path.moveTo(x-1.34f*curve,y-half);
                path.quadTo(x,y+.94f*curve,x+1.34f*curve,y+half);
                canvas.drawPath(path,ink);
            }
            float bridge = .51f+.92f*turn*look;
            path.rewind();
            path.moveTo(bridge,-6.23f*open);
            path.lineTo(bridge,.52f);
            path.quadTo(bridge,2.52f,bridge-2.15f,2.52f);
            path.lineTo(bridge-3.3f,2.52f);
            color(tint,open,2.17f);
            canvas.drawPath(path,ink);
        }
        color(blend(tint,0xffa5e9fa,look*.55f),1-arrest,mix(2.53f,3.1f,gather));
        ResultGlyphs.traceSmileIntoCheck(path,1.16f,gather,ease(.4f,.84f,success));
        canvas.drawPath(path,ink);
        canvas.restoreToCount(save);
    }

    private void color(int tint, float alpha, float width) {
        ink.setColor(tint);
        ink.setAlpha(Math.round(255*alpha));
        ink.setStrokeWidth(width);
    }
}
