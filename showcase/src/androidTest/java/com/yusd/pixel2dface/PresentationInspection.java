package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Instrumentation;
import android.os.Handler;
import android.os.Looper;
import android.os.Trace;
import android.view.FrameMetrics;
import android.view.Choreographer;
import android.view.Window;

import java.io.ByteArrayInputStream;
import org.json.JSONObject;

/** Correlate a real four-style export with FrameTimeline. Test APK only. */
final class PresentationInspection extends ReportDriver implements
        Choreographer.FrameCallback, Window.OnFrameMetricsAvailableListener {
    private Choreographer clock;

    PresentationInspection(Instrumentation test, ShowcaseActivity activity) {
        super(test, activity);
    }

    String run(byte[] scene) throws Exception {
        check(Trace.isEnabled(), "Start the FrameTimeline trace before measuring");
        check(ValueAnimator.areAnimatorsEnabled(), "Animated playback required");
        check(folder.isDirectory() || folder.mkdir(), "Report directory");
        ClipFile.Result clip = ClipFile.parse(new ByteArrayInputStream(scene));
        new ClipInspection(test,activity).importClip(scene,clip.clip,clip.style);
        onUi(() -> {
            clock = Choreographer.getInstance();
            clock.postFrameCallback(this);
            activity.getWindow().addOnFrameMetricsAvailableListener(this,new Handler(Looper.getMainLooper()));
            return null;
        });
        try {
            begin("measure-all");
            waitForReport();
        } finally {
            onUi(() -> {
                clock.removeFrameCallback(this);
                activity.getWindow().removeOnFrameMetricsAvailableListener(this);
                return null;
            });
        }
        check(onUi(() -> activity.activeReport().comparing()), "Four-style comparison");
        JSONObject data = save("save-comparison","presentation");
        check(data.getJSONArray("records").length()==AnimationStyle.COUNT, "Complete comparison");
        return "PASS: presentation capture and window export.\n";
    }

    // Use the callback's own timestamp. An OnDrawListener may still see the
    // preceding traversal's View.getDrawingTime() when the window invalidates.
    @Override public void doFrame(long vsync) {
        Trace.beginSection("MotionVsync/" + vsync);
        Trace.endSection();
        clock.postFrameCallback(this);
    }

    @Override public void onFrameMetricsAvailable(Window window,FrameMetrics metrics,int dropped) {
        Trace.beginSection("MotionMetrics/" + metrics.getMetric(FrameMetrics.VSYNC_TIMESTAMP) +
                "/" + metrics.getMetric(FrameMetrics.TOTAL_DURATION) + "/" + metrics.getMetric(FrameMetrics.DRAW_DURATION));
        Trace.endSection();
    }
}
