package com.yusd.pixel2dface;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.View;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Exercise real Window metrics and intercept the system file picker for this activity. */
class ReportDriver extends MotionDriver {
    ReportDriver(Instrumentation test, ShowcaseActivity activity) { super(test,activity); }

    // On software rendering a continuous animation can keep the looper busy until the final draw.
    // Observe the lock before yielding the UI thread, without waiting for an idle animation.
    void begin(String tag) throws Exception {
        onUi(() -> {
            check(find(tag).performClick(), "start " + tag);
            check(!activity.getWindow().getDecorView().findViewWithTag("time").isEnabled(), "recording locks seek");
            check(!activity.getWindow().getDecorView().findViewWithTag("choose-clip").isEnabled(), "recording locks scene");
            return null;
        });
    }

    void openGroup() throws Exception {
        if (!onUi(() -> activity.activeReport().comparing())) tap("compare-tab");
        check(onUi(() -> find("save-comparison").isShown()), "visible group export");
        ShowcaseInspection.checkLabels(activity.activeReport().getWindow().getDecorView());
    }

    void switchTo(int style) throws Exception {
        openGroup();
        tap("result-" + style);
        check(onUi(() -> find("frame-plot").isShown()), "detail shown after comparison");
    }

    private enum Playback { MEASURING, COMPLETE, STOPPED }

    void waitForReport() throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 100_000;
        while (true) {
            Playback state = onUi(() -> {
                FrameReport report = activity.activeReport();
                if (report != null && report.isShowing()) return Playback.COMPLETE;
                View seek = activity.getWindow().getDecorView().findViewWithTag("time");
                return seek.isEnabled() ? Playback.STOPPED : Playback.MEASURING;
            });
            if (state == Playback.COMPLETE) return;
            if (state == Playback.STOPPED || SystemClock.elapsedRealtime() > deadline) {
                capture("report-error");
                throw new AssertionError("Missing frame report at " + time() + " (" + state + ")");
            }
            SystemClock.sleep(160);
        }
    }

    JSONObject save(String action, String name) throws Exception {
        ContentResolver resolver = activity.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, "motion-inspection-" + System.nanoTime() + ".json");
        values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        Uri dest = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        IntentFilter filter = new IntentFilter(Intent.ACTION_CREATE_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("application/json");
        Instrumentation.ActivityMonitor monitor = test.addMonitor(filter,
                new Instrumentation.ActivityResult(Activity.RESULT_OK, new Intent().setData(dest)),true);
        try {
            tap(action);
            check(monitor.getHits() == 1, "one document export");
            long end = SystemClock.elapsedRealtime() + 5000;
            do {
                SystemClock.sleep(120);
                try (InputStream input = resolver.openInputStream(dest)) {
                    byte[] block = new byte[8192];
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    int n;
                    while ((n = input.read(block)) > 0) bytes.write(block,0,n);
                    String text = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
                    if (!text.endsWith("]}") || (action.equals("save-comparison") && !text.endsWith("]}]}"))) continue;
                    try (FileOutputStream file = new FileOutputStream(new File(folder, name + ".json"))) {
                        bytes.writeTo(file);
                    }
                    return new JSONObject(text);
                }
            } while (SystemClock.elapsedRealtime()<end);
            throw new AssertionError("Timed out waiting for saved report");
        } finally {
            test.removeMonitor(monitor);
            resolver.delete(dest,null,null);
        }
    }
}
