package com.yusd.pixel2dface;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.view.MotionEvent;
import android.view.View;

/** One active renderer. The contours are computed when the viewport changes. */
@SuppressLint("ViewConstructor")
final class MotionStage extends View {
    private final float density = getResources().getDisplayMetrics().density;
    private final DemoTimeline frame = new DemoTimeline();
    private final Paint sky = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint hairline = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path contours = new Path();
    private LockscreenStyleRenderer renderer;
    private int style = -1, time;
    private float startX, startY;
    private boolean motion, retryReady, swipeStarted;
    private FrameTrace.Collector capture;

    MotionStage(Context context) {
        super(context);
        setClickable(true);
        setFocusable(true);
        hairline.setStyle(Paint.Style.STROKE);
        hairline.setStrokeWidth(.7f * density);
    }

    void record(FrameTrace.Collector collector) { capture = collector; }

    void update(int selected, int position, boolean animate, MotionClip clip) {
        if (style != selected) {
            style = selected;
            renderer = new LockscreenStyleRenderer(getResources().getConfiguration().fontScale, style);
        }
        time = position;
        motion = animate;
        retryReady = clip.canRetry(position);
        clip.sample(frame, style, time, motion);
        invalidate();
    }

    @Override protected void onSizeChanged(int w, int h, int oldWidth, int oldHeight) {
        if (w == 0 || h == 0) return;
        sky.setShader(new RadialGradient(w * .48f, h * .24f, Math.max(w, h) * .88f,
                new int[]{0xff435881, 0xff213350, 0xff172035}, new float[]{0, .58f, 1}, Shader.TileMode.CLAMP));
        hairline.setShader(new LinearGradient(0, 0, w * .86f, h,
                new int[]{0x77a8bce6, 0x107788bb, 0x557ba8c7}, null, Shader.TileMode.CLAMP));
        contours.rewind();
        for (int i = 0; i < 22; i++) {
            float k = i / 21f;
            contours.moveTo(-w * .05f, h * (.64f + k * .44f));
            contours.cubicTo(w * (.26f + .24f * k), h * (1.42f - k * .28f),
                    w * (.75f - k * .4f), h * (.16f + k * .75f), w * 1.09f, h * (.51f + k * .61f));
        }
    }

    @Override protected void onDraw(Canvas canvas) {
        if (capture != null) capture.drawing(getDrawingTime(), time);
        float w = getWidth(), h = getHeight();
        canvas.drawRect(0, 0, w, h, sky);
        canvas.drawPath(contours, hairline);
        float scale = Math.min(w / 186, Math.min(h / 129, 2.2f * density));
        int save = canvas.save();
        canvas.translate(w * .5f, h * .45f);
        canvas.scale(scale, scale);
        renderer.draw(canvas, frame.state, frame.phase, frame.progress, frame.age, frame.duration,
                true, frame.retryFrom, 0, motion);
        canvas.restoreToCount(save);
    }

    @Override public boolean performClick() {
        return super.performClick();
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        if (!isEnabled()) return false;
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN -> {
                startX = event.getX();
                startY = event.getY();
                swipeStarted = retryReady;
                // Own the whole failure gesture. An early swipe should neither
                // skip the hint nor leave the enclosing ScrollView flinging.
                if (frame.state == DemoTimeline.REJECT) getParent().requestDisallowInterceptTouchEvent(true);
            }
            case MotionEvent.ACTION_UP -> {
                getParent().requestDisallowInterceptTouchEvent(false);
                float dy = startY - event.getY();
                float dx = Math.abs(event.getX() - startX);
                if (swipeStarted && retryReady && dy > 24 * density && dy > dx) return performClick();
                if (dx < 10 * density && Math.abs(dy) < 10 * density) return performClick();
            }
            case MotionEvent.ACTION_CANCEL -> getParent().requestDisallowInterceptTouchEvent(false);
        }
        return true;
    }
}
