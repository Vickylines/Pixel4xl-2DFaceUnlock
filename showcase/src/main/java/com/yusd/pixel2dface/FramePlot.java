package com.yusd.pixel2dface;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.SeekBar;
import java.util.function.IntConsumer;

/** A real seek bar so keyboard, switch access and touch can inspect the same time axis. */
@SuppressLint("ViewConstructor")
final class FramePlot extends SeekBar {
    private final FrameTrace trace;
    private final float density = getResources().getDisplayMetrics().density;
    private final Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path budget = new Path();
    private final long ceiling;
    private final String scale;
    private FrameBars bars;
    private int selected;

    FramePlot(Context context, FrameTrace trace, IntConsumer choose) {
        super(context);
        this.trace = trace;
        long top = trace.frames[trace.slowest].total;
        for (FrameTrace.Frame f : trace.frames) top = Math.max(top, f.deadline);
        ceiling = Math.max(5_000_000L, ((top + 4_999_999L) / 5_000_000L) * 5_000_000L);
        scale = (ceiling / 1_000_000L) + " ms";
        setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        setContentDescription("窗口帧耗时，拖动选择画面");
        setMax(trace.clip.end);
        setKeyProgressIncrement(33);
        setPadding(Math.round(5*density), 0, Math.round(5*density), 0);
        setProgressDrawable(new ColorDrawable(0));
        setBackgroundColor(0);
        setThumb(null);
        setTag("frame-plot");
        setAccessibilityDelegate(new AccessibilityDelegate() {
            @Override public boolean performAccessibilityAction(View view, int action, Bundle args) {
                // SeekBar suppresses callbacks when the millisecond value is
                // unchanged. A time seek still picks the first of equal frames.
                if (action == AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId()
                        && isEnabled() && args != null && selected > 0
                        && trace.frames[selected-1].position == getProgress()
                        && args.getFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, -1) == getProgress()) {
                    choose.accept(trace.nearest(getProgress()));
                    return true;
                }
                return super.performAccessibilityAction(view, action, args);
            }
        });
        setOnSeekBarChangeListener(new OnSeekBarChangeListener() {
            @Override public void onStartTrackingTouch(SeekBar bar) { }
            @Override public void onStopTrackingTouch(SeekBar bar) { choose.accept(selected); }
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean user) {
                if (user) choose.accept(trace.nearest(progress));
            }
        });
    }

    void select(int index, String spoken) {
        selected = index;
        setProgress(trace.frames[index].position);
        if (Build.VERSION.SDK_INT >= 30) setStateDescription(spoken);
        else setContentDescription("窗口帧耗时，" + spoken);
        invalidate();
    }

    private float x(FrameTrace.Frame frame) {
        return getPaddingLeft() + (getWidth()-getPaddingLeft()-getPaddingRight())
                * (frame.position / (float) trace.clip.end);
    }

    private float y(long nanos) {
        float top = 20*density, bottom = getHeight() - 10*density;
        return bottom - (bottom-top) * (nanos / (float) ceiling);
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w,h,oldW,oldH);
        int left = getPaddingLeft(), width = w - left - getPaddingRight();
        bars = new FrameBars(trace,left,width,y(ceiling),y(0),ceiling);
        budget.rewind();
        boolean previous = false;
        for (FrameTrace.Frame f : trace.frames) {
            if (f.deadline > 0) {
                if (previous) budget.lineTo(x(f), y(f.deadline));
                else budget.moveTo(x(f), y(f.deadline));
            }
            previous = f.deadline > 0;
        }
    }

    @Override protected synchronized void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float base = y(0);
        pen.setColor(DemoUi.MUTED);
        pen.setTextSize(11 * density);
        pen.setStyle(Paint.Style.FILL);
        canvas.drawText(scale,getPaddingLeft(),12*density,pen);
        pen.setStrokeWidth(density*.65f);
        pen.setColor(0x385d7299);
        for (int i=0; i<=4; i++) {
            float line = y(ceiling*i/4);
            canvas.drawLine(0,line,getWidth(),line,pen);
        }
        PhaseBand.draw(canvas,pen,trace.clip,getPaddingLeft(),getWidth()-getPaddingRight(),
                base+3*density,base+6*density);
        pen.setStrokeWidth(Math.max(1f, density*1.2f));
        pen.setColor(DemoUi.BLUE);
        canvas.drawLines(bars.all,pen);
        pen.setStyle(Paint.Style.STROKE);
        pen.setColor(0xb5e8eff8);
        pen.setStrokeWidth(density);
        canvas.drawPath(budget,pen);
        pen.setColor(DemoUi.GOLD);
        pen.setStrokeWidth(density * 1.8f);
        if (bars.late.length > 0) canvas.drawLines(bars.late,pen);
        FrameTrace.Frame active = trace.frames[selected];
        pen.setColor(active.late() ? DemoUi.GOLD : 0xffffffff);
        pen.setStrokeWidth(density*1.6f);
        canvas.drawLine(x(active), y(ceiling), x(active), base, pen);
        pen.setStyle(Paint.Style.FILL);
        canvas.drawCircle(x(active), y(active.total), 4*density, pen);
        pen.setColor(DemoUi.INK);
        canvas.drawCircle(x(active), y(active.total), 2*density, pen);
    }
}
