package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.mix;
import static com.yusd.pixel2dface.IslandSurface.UNIT;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

/** The top pair of brackets meet at the crown. The bottom pair grow into the lock body. */
final class LockGlyph {
    static final float CIRCLE = 20.4f, CIRCLE_WIDTH = 2;
    static final float HALF_WIDTH = 11.6f;
    static final float WALL = 3.15f, SHOULDER = 6.675f;
    private final Path path = new Path();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    LockGlyph() {
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
    }

    // In the rotating styles the symbol is already one connected loop.
    // Its lower edge thickens into the body as the aperture closes. One
    // even-odd path keeps the shoulders joined even at fractional scales.
    void fromCircle(Canvas canvas, float closed, int color) {
        float outer = CIRCLE + CIRCLE_WIDTH/2, inner = CIRCLE - CIRCLE_WIDTH/2;
        float waist = -2.7f*closed;
        float foot = mix(outer,15.25f,closed);
        float half = mix(outer,HALF_WIDTH,closed);
        float corner = 3*closed;
        float bend = mix(outer,3,closed);

        path.rewind();
        path.setFillType(Path.FillType.EVEN_ODD);
        crown(outer,closed,SHOULDER+WALL/2,-14.1f-WALL/2,waist);
        path.lineTo(half-corner,waist);
        path.quadTo(half,waist,half,waist+corner);
        base(half,foot,bend);
        path.lineTo(-half,waist+corner);
        path.quadTo(-half,waist,-half+corner,waist);
        path.close();

        float aperture = mix(inner,SHOULDER-WALL/2,closed);
        float bottom = waist + inner*(1-ease(.03f,1,closed));
        crown(inner,closed,SHOULDER-WALL/2,-14.1f+WALL/2,waist);
        base(aperture,bottom,Math.min(bottom-waist,inner*(1-closed)));
        path.close();
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
        canvas.drawPath(path,paint);
    }

    private void crown(float r, float t, float pin, float peak, float waist) {
        float x = mix(r,pin,t), y = -7.05f*t, top = mix(-r,peak,t);
        float dx = mix(.552285f*r,.60f*pin,t);
        float dy = mix(.552285f*r,.62f*(-7.05f-peak),t);
        path.moveTo(-x,waist);
        path.lineTo(-x,y);
        path.cubicTo(-x,y-dy,-dx,top,0,top);
        path.cubicTo(dx,top,x,y-dy,x,y);
        path.lineTo(x,waist);
    }

    private void base(float x, float bottom, float r) {
        path.lineTo(x,bottom-r);
        path.cubicTo(x,bottom-.447715f*r,x-.447715f*r,bottom,x-r,bottom);
        path.lineTo(-x+r,bottom);
        path.cubicTo(-x+.447715f*r,bottom,-x,bottom-.447715f*r,-x,bottom-r);
    }

    void draw(Canvas canvas, float closed, int color, float opacity) {
        if (closed == 1 && opacity == 1) {
            fromCircle(canvas,1,color);
            return;
        }
        float size = 85 * UNIT, gap = 38 * UNIT, joint = 47 * UNIT, handle = 69 * UNIT;
        paint.setColor(color);
        paint.setAlpha(Math.round(255 * opacity));
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(mix(10.5f * UNIT, WALL, closed));
        path.rewind();
        path.setFillType(Path.FillType.WINDING);
        for (int side = -1; side <= 1; side += 2) {
            float x = side * mix(size, SHOULDER, closed);
            path.moveTo(x, mix(-gap, -1.8f, ease(0,.62f,closed)));
            path.lineTo(x, mix(-joint, -7.05f, closed));
            float top = mix(-size, -14.1f, closed);
            path.cubicTo(x, mix(-handle, -11.45f, closed),
                    side * mix(handle, 4, closed), top, side * mix(joint, 0, closed), top);
            path.lineTo(side * mix(gap, 0, closed), top);
        }
        canvas.drawPath(path, paint);

        float half = mix(size, HALF_WIDTH - WALL/2, closed);
        float base = mix(size, 15.25f - WALL/2, closed);
        float rim = mix(gap, -2.7f + WALL/2, closed);
        float bend = mix(size - joint, 3 - WALL/2, closed);
        path.rewind();
        for (int side = -1; side <= 1; side += 2) {
            float x = side * half;
            path.moveTo(x, rim + 3 * closed);
            path.lineTo(x, base - bend);
            path.cubicTo(x, base - .44f*bend, x - side*.44f*bend, base, x - side*bend, base);
            path.lineTo(side * mix(gap, 0, ease(0,.50f,closed)), base);
        }
        canvas.drawPath(path, paint);
        // Grow the solid body out of the joined base, never a detached dot.
        float fill = ease(.50f, .96f, closed);
        if (fill > 0) {
            float r = paint.getStrokeWidth() / 2;
            float top = mix(base-r, rim-r, fill);
            float corner = Math.min(bend+r, (base+r-top)/2);
            float extent = half - bend + corner;
            paint.setStyle(Paint.Style.FILL);
            canvas.drawRoundRect(-extent, top, extent, base+r, corner, corner, paint);
        }
    }
}
