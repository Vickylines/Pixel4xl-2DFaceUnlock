package com.yusd.pixel2dface;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;

/** The picker creates one strip per clip. FramePlot shares its time scale and colors. */
@SuppressLint("ViewConstructor")
final class PhaseBand extends View {
    private final Paint paint = new Paint();
    private final MotionClip clip;

    PhaseBand(Context context, MotionClip clip, DemoUi ui) {
        super(context);
        this.clip = clip;
        setBackground(ui.shape(DemoUi.INK, 4, 0));
        setClipToOutline(true);
    }

    @Override protected void onDraw(Canvas canvas) {
        draw(canvas,paint,clip,0,getWidth(),0,getHeight());
    }

    static void draw(Canvas canvas, Paint paint, MotionClip clip, float left, float right, float top, float bottom) {
        float from = left, scale = (right-left)/clip.end;
        for (int phase=0; phase<4; phase++) {
            int end = switch (phase) {
                case 0 -> clip.failure < 0 ? clip.success : clip.failure;
                case 1 -> clip.retry;
                case 2 -> clip.success;
                default -> clip.end;
            };
            float next = left + end*scale;
            if (next <= from) continue;
            paint.setColor(DemoUi.PHASE_COLORS[phase]);
            canvas.drawRect(from,top,next,bottom,paint);
            from = next;
        }
    }
}
