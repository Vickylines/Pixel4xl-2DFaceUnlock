package com.yusd.pixel2dface;

import android.app.Activity;
import android.app.Instrumentation;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.SeekBar;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.Callable;
import java.util.concurrent.FutureTask;

class MotionDriver {
    final Instrumentation test;
    ShowcaseActivity activity;
    final File folder;

    MotionDriver(Instrumentation test, ShowcaseActivity activity) {
        this.test = test;
        this.activity = activity;
        folder = new File(activity.getCacheDir(), "motion");
    }

    void recreate() throws Exception {
        Instrumentation.ActivityMonitor monitor = test.addMonitor(ShowcaseActivity.class.getName(), null, false);
        test.runOnMainSync(activity::recreate);
        Activity replacement = test.waitForMonitorWithTimeout(monitor, 10_000);
        check(replacement instanceof ShowcaseActivity && replacement != activity, "activity recreation");
        activity = (ShowcaseActivity)replacement;
        test.waitForIdleSync();
    }

    void capture(String name) throws Exception {
        Bitmap bitmap = test.getUiAutomation().takeScreenshot();
        try (FileOutputStream out = new FileOutputStream(new File(folder,name+".png"))) {
            bitmap.compress(Bitmap.CompressFormat.PNG,100,out);
        }
        bitmap.recycle();
    }

    <T> T onUi(Callable<T> request) throws Exception {
        FutureTask<T> future = new FutureTask<>(request);
        test.runOnMainSync(future);
        return future.get();
    }

    int time() throws Exception {
        return onUi(() -> ((SeekBar)activity.getWindow().getDecorView().findViewWithTag("time")).getProgress());
    }

    View find(String tag) {
        ClipPicker picker = activity.activePicker();
        if (picker != null && picker.isShowing()) return picker.getWindow().getDecorView().findViewWithTag(tag);
        FrameReport report = activity.activeReport();
        if (report != null && report.isShowing()) return report.getWindow().getDecorView().findViewWithTag(tag);
        return activity.getWindow().getDecorView().findViewWithTag(tag);
    }

    void tap(String tag) throws Exception {
        check(onUi(() -> find(tag).performClick()), "tap " + tag);
        test.waitForIdleSync();
    }

    static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
