package com.yusd.pixel2dface;

import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.FrameMetrics;
import android.view.Window;
import java.util.function.Consumer;

/** Joins asynchronous window metrics with the exact redraws of the animation stage. */
final class WindowSampler implements Window.OnFrameMetricsAvailableListener {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Window window;
    private final MotionStage stage;
    private final FrameTrace.Collector collector;
    private final Consumer<FrameTrace> onFinish;
    private final Runnable finish = this::finish;
    private boolean active = true, ending;

    WindowSampler(Window window, MotionStage stage, int style, MotionClip clip, Consumer<FrameTrace> onFinish) {
        this.window = window;
        this.stage = stage;
        this.onFinish = onFinish;
        collector = new FrameTrace.Collector(style, Build.VERSION.SDK_INT, clip);
        // Both sampling points use the UI thread. No locks, posting of samples, or FrameMetrics copies.
        window.addOnFrameMetricsAvailableListener(this, main);
        stage.record(collector);
    }

    @Override public void onFrameMetricsAvailable(Window view, FrameMetrics metrics, int dropped) {
        if (!active) return;
        long budget = FrameTrace.MISSING, gpu = FrameTrace.MISSING;
        if (Build.VERSION.SDK_INT >= 31) {
            budget = metrics.getMetric(FrameMetrics.DEADLINE);
            gpu = metrics.getMetric(FrameMetrics.GPU_DURATION);
        }
        boolean last = collector.metrics(metrics.getMetric(FrameMetrics.VSYNC_TIMESTAMP),
                metrics.getMetric(FrameMetrics.TOTAL_DURATION), budget, metrics.getMetric(FrameMetrics.DRAW_DURATION),
                gpu, dropped);
        if (ending && last) {
            main.removeCallbacks(finish);
            main.post(finish);
        }
    }

    void playbackFinished() {
        ending = true;
        // A skipped final draw or a dropped callback should still return all the earlier measurements.
        main.postDelayed(finish, 1000);
    }

    void cancel() {
        if (!active) return;
        active = false;
        main.removeCallbacks(finish);
        stage.record(null);
        window.removeOnFrameMetricsAvailableListener(this);
    }

    private void finish() {
        if (!active) return;
        cancel();
        onFinish.accept(collector.finish());
    }
}
