package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.View;
import android.widget.TextView;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.SeekBar;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Callable;
import java.util.concurrent.FutureTask;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs real Window frame sampling and intercepts only this app's document chooser. */
final class FrameInspection {
    private final Instrumentation test;
    private ShowcaseActivity activity;
    private final File folder;

    FrameInspection(Instrumentation test, ShowcaseActivity activity) {
        this.test = test;
        this.activity = activity;
        folder = new File(activity.getCacheDir(), "motion");
    }

    String run() throws Exception {
        if (!ValueAnimator.areAnimatorsEnabled()) {
            check(!onUi(() -> find("measure").isEnabled()), "static motion sampling control");
            return "PASS: system motion disabled, timing control disabled.\n";
        }
        StringBuilder log = new StringBuilder();
        tap("step-0");
        int start = time();
        begin("measure");
        SystemClock.sleep(180);
        tap("measure");
        check(time() == start && onUi(() -> find("time").isEnabled()), "cancel restores position");

        for (int i=0; i<AnimationStyle.COUNT; i++) {
            tap("style-" + i);
            begin("measure");
            waitForReport();
            SystemClock.sleep(450);
            capture("report-" + i);
            ShowcaseInspection.checkLabels(activity.activeReport().getWindow().getDecorView());
            if (i > 0) check(onUi(() -> find("style-comparison") != null), "compare styles");
            int peak = onUi(() -> activity.activeReport().index());
            onUi(() -> {
                Bundle data = new Bundle();
                data.putFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, 0);
                find("frame-plot").performAccessibilityAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId(), data);
                return null;
            });
            check(onUi(() -> activity.activeReport().index()) == 0, "accessibility seek");
            key(KeyEvent.KEYCODE_MOVE_END);
            int last = onUi(() -> activity.activeReport().index());
            check(last > 1, "keyboard end");
            key(KeyEvent.KEYCODE_DPAD_LEFT);
            check(onUi(() -> activity.activeReport().index()) == last - 1, "keyboard previous");
            key(KeyEvent.KEYCODE_MOVE_HOME);
            key(KeyEvent.KEYCODE_DPAD_RIGHT);
            check(onUi(() -> activity.activeReport().index()) == 1, "keyboard next");
            tap("prev-frame");
            tap("next-frame");
            check(onUi(() -> activity.activeReport().index()) == 1, "next sample");
            if (i == 2) {
                int cursor = peak == 1 ? 2 : 1;
                if (cursor > 1) tap("next-frame");
                recreate();
                check(onUi(() -> activity.activeReport().index()) == cursor, "retained selected frame");
                check(onUi(() -> find("style-comparison") != null), "retained comparison");
                if (cursor > 1) tap("prev-frame");
            }
            tap("prev-frame");
            if (peak != 0) tap("slowest-frame");
            check(onUi(() -> activity.activeReport().index()) == peak, "peak sample");

            JSONObject json = save(i);
            JSONArray frames = json.getJSONArray("frames");
            check(frames.length() > 5 && frames.length() <= json.getInt("drawings"), "frame count");
            check(json.getInt("style") == AnimationStyle.at(i), "style ID");
            long offset = -1, peakTotal = frames.getJSONArray(peak).getLong(2);
            int position = -1;
            for (int n = 0; n < frames.length(); n++) {
                JSONArray row = frames.getJSONArray(n);
                check(row.getLong(1) > offset && row.getInt(0) >= position, "time order");
                check(row.getLong(2) > 0 && row.getLong(2) <= peakTotal, "duration");
                position = row.getInt(0);
                offset = row.getLong(1);
            }
            check(frames.getJSONArray(0).getLong(1) == 0, "relative start");
            tap("inspect-frame");
            check(time() == frames.getJSONArray(peak).getInt(0), "inspect matched stage position");
            int selectedMs = time();
            String expected = String.format(java.util.Locale.ROOT, "%d.%03d s", selectedMs/1000, selectedMs%1000);
            check(onUi(() -> expected.contentEquals(((TextView)find("elapsed")).getText())), "paused millisecond stamp");
            tap("measure");
            if (i == AnimationStyle.COUNT - 1) {
                int previous = time();
                begin("measure-again");
                SystemClock.sleep(250);
                recreate();
                check(onUi(() -> activity.activeReport() == null && find("time").isEnabled()),
                        "cancel on pause");
                check(previous == time(), "cancel on pause restores position");
                tap("measure");
                check(onUi(() -> activity.activeReport().index()) == peak, "prior complete run retained");
                log.append("PASS: retained cursor, comparison and complete run across recreation.\n");
            }
            tap("close-report");
            log.append("PASS: style ").append(i).append(", matched ").append(frames.length())
                    .append("/").append(json.getInt("drawings")).append(", peak ").append(peak)
                    .append(", JSON saved and position recalled.\n");
        }
        return log.toString();
    }

    // On software rendering a continuous animation can keep the looper busy until the final draw.
    // Observe the lock before yielding the UI thread, without waiting for an idle animation.
    private void begin(String tag) throws Exception {
        onUi(() -> {
            check(find(tag).performClick(), "start " + tag);
            check(!activity.getWindow().getDecorView().findViewWithTag("time").isEnabled(), "recording locks seek");
            return null;
        });
    }

    private enum Playback { MEASURING, COMPLETE, STOPPED }

    private void waitForReport() throws Exception {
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

    private void key(int code) throws Exception {
        check(onUi(() -> find("frame-plot").dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code))),
                "chart key " + code);
    }

    private void recreate() throws Exception {
        Instrumentation.ActivityMonitor monitor = test.addMonitor(ShowcaseActivity.class.getName(), null, false);
        test.runOnMainSync(activity::recreate);
        Activity replacement = test.waitForMonitorWithTimeout(monitor, 10_000);
        check(replacement instanceof ShowcaseActivity && replacement != activity, "activity recreation");
        activity = (ShowcaseActivity)replacement;
        test.waitForIdleSync();
    }

    private JSONObject save(int index) throws Exception {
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
            tap("save-recording");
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
                    if (!text.endsWith("]}")) continue;
                    try (FileOutputStream file = new FileOutputStream(new File(folder, "trace-" + index + ".json"))) {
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

    private void capture(String name) throws Exception {
        Bitmap bitmap = test.getUiAutomation().takeScreenshot();
        try (FileOutputStream out = new FileOutputStream(new File(folder,name+".png"))) {
            bitmap.compress(Bitmap.CompressFormat.PNG,100,out);
        }
        bitmap.recycle();
    }

    private <T> T onUi(Callable<T> request) throws Exception {
        FutureTask<T> future = new FutureTask<>(request);
        test.runOnMainSync(future);
        return future.get();
    }

    private int time() throws Exception {
        return onUi(() -> ((SeekBar)activity.getWindow().getDecorView().findViewWithTag("time")).getProgress());
    }

    private View find(String tag) {
        FrameReport report = activity.activeReport();
        if (report != null && report.isShowing()) return report.getWindow().getDecorView().findViewWithTag(tag);
        return activity.getWindow().getDecorView().findViewWithTag(tag);
    }

    private void tap(String tag) throws Exception {
        check(onUi(() -> find(tag).performClick()), "tap " + tag);
        test.waitForIdleSync();
    }

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
