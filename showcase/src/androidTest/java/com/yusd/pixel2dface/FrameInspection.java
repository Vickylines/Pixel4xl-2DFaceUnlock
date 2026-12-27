package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs real Window frame sampling and intercepts only this app's document chooser. */
final class FrameInspection extends MotionDriver {
    FrameInspection(Instrumentation test, ShowcaseActivity activity) { super(test, activity); }

    String run(MotionClip clip, boolean samples) throws Exception {
        if (!ValueAnimator.areAnimatorsEnabled()) {
            check(!onUi(() -> find("measure").isEnabled()), "static motion sampling control");
            return "PASS: system motion disabled, timing control disabled.\n";
        }
        StringBuilder log = new StringBuilder();
        tap("step-" + clip.phase(0));
        int start = time();
        begin("measure");
        SystemClock.sleep(180);
        tap("measure");
        check(time() == start && onUi(() -> find("time").isEnabled()), "cancel restores position");

        JSONArray[] captures = new JSONArray[AnimationStyle.COUNT];
        for (int i=0; i<AnimationStyle.COUNT; i++) {
            tap("style-" + i);
            begin("measure");
            waitForReport();
            SystemClock.sleep(450);
            capture("report-" + i);
            ShowcaseInspection.checkLabels(activity.activeReport().getWindow().getDecorView());
            check(onUi(() -> find("style-comparison") != null) == (i > 0), "same scene only");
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
            captures[i] = frames;
            check(frames.length() > 5 && frames.length() <= json.getInt("drawings"), "frame count");
            check(json.getInt("style") == AnimationStyle.at(i), "style ID");
            check(json.getInt("durationMs") == clip.end, "duration matches imported scene");
            if (clip.equals(MotionClip.RETRY)) check(json.getInt("version") == 1, "original format");
            else {
                check(json.getInt("version") == 2, "scene format");
                check(json.getInt("successMs") == clip.success && json.getInt("horizonMs") == clip.horizon, "end times");
                check(json.getInt("failureMs") == clip.failure && json.getInt("retryMs") == clip.retry, "retry times");
            }
            long offset = -1, peakTotal = frames.getJSONArray(peak).getLong(2);
            long[] totals = new long[frames.length()];
            int position = -1;
            for (int n = 0; n < frames.length(); n++) {
                JSONArray row = frames.getJSONArray(n);
                check(row.getLong(1) > offset && row.getInt(0) >= position, "time order");
                check(row.getLong(2) > 0 && row.getLong(2) <= peakTotal, "duration");
                totals[n] = row.getLong(2);
                position = row.getInt(0);
                offset = row.getLong(1);
            }
            check(frames.getJSONArray(0).getLong(1) == 0, "relative start");
            java.util.Arrays.sort(totals);
            metric(0, totals[(int)Math.ceil(.50 * totals.length) - 1]);
            metric(1, totals[(int)Math.ceil(.95 * totals.length) - 1]);
            metric(2, totals[totals.length - 1]);
            checkTargets(clip,captures,i,peak);
            log.append("PASS: phase targets, style alignment, late frames and breakdown for style ").append(i).append(".\n");
            log.append("PASS: median, P95 and max from ").append(frames.length()).append(" exported rows match report.\n");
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
        if (samples) {
            int count = MotionSheets.capture(activity.getCacheDir(), clip, captures);
            log.append("PASS: rendered ").append(count).append(" Android reference samples.\n");
        }
        return log.toString();
    }

    // On software rendering a continuous animation can keep the looper busy until the final draw.
    // Observe the lock before yielding the UI thread, without waiting for an idle animation.
    private void begin(String tag) throws Exception {
        onUi(() -> {
            check(find(tag).performClick(), "start " + tag);
            check(!activity.getWindow().getDecorView().findViewWithTag("time").isEnabled(), "recording locks seek");
            check(!activity.getWindow().getDecorView().findViewWithTag("choose-clip").isEnabled(), "recording locks scene");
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

    private static String millis(long nanos) {
        return String.format(java.util.Locale.ROOT, "%.2f\u00a0ms", nanos / 1_000_000.0);
    }

    private void current(JSONArray frames, int at) throws Exception {
        check(onUi(() -> activity.activeReport().index()) == at, "selected " + at);
        String expected = String.format(activity.getResources().getConfiguration().getLocales().get(0),
                "第 %d 帧，共 %d 帧", at+1, frames.length());
        check(onUi(() -> expected.contentEquals(((TextView)find("selected-sample")).getText())), "sample ordinal");
        for (String tag : new String[]{"frame-draw", "frame-gpu", "frame-deadline"}) {
            long nanos = frames.getJSONArray(at).getLong(tag.endsWith("draw") ? 4 : tag.endsWith("gpu") ? 5 : 3);
            check(onUi(() -> {
                TextView field = (TextView)find(tag);
                return nanos < 0 ? !field.isShown() : field.isShown() && millis(nanos).contentEquals(field.getText());
            }), tag);
        }
    }

    private static int nearest(JSONArray rows, int ms) throws Exception {
        int best = 0;
        for (int n=1; n<rows.length(); n++) {
            int t = rows.getJSONArray(n).getInt(0), last = rows.getJSONArray(best).getInt(0);
            if (Math.abs(t-ms) < Math.abs(last-ms)) best = n;
        }
        return best;
    }

    private void checkTargets(MotionClip clip, JSONArray[] captures, int style, int peak) throws Exception {
        JSONArray frames = captures[style];
        int n = frames.length();
        current(frames,peak);
        int[] count = new int[4], peaks = {-1,-1,-1,-1};
        long[][] totals = new long[4][n];
        java.util.ArrayList<Integer> late = new java.util.ArrayList<>();
        for (int i=0; i<n; i++) {
            JSONArray frame = frames.getJSONArray(i);
            int t = frame.getInt(0);
            int phase = t >= clip.success ? 3 : clip.failure < 0 || t < clip.failure ? 0 : t < clip.retry ? 1 : 2;
            totals[phase][count[phase]++] = frame.getLong(2);
            if (peaks[phase] < 0 || frame.getLong(2) > frames.getJSONArray(peaks[phase]).getLong(2)) peaks[phase] = i;
            if (frame.getLong(3) > 0 && frame.getLong(2) >= frame.getLong(3)) late.add(i);
        }
        for (int phase=0; phase<4; phase++) {
            String tag = "phase-" + phase;
            check(onUi(() -> find(tag)!=null) == (count[phase] > 0), tag + " availability");
            if (count[phase] == 0) continue;
            java.util.Arrays.sort(totals[phase],0,count[phase]);
            String p95 = millis(totals[phase][(int)Math.ceil(.95*count[phase])-1]);
            check(onUi(() -> find(tag).getContentDescription().toString().contains("P95 " + p95)), tag + " P95");
            tap(tag);
            current(frames,peaks[phase]);
        }
        key(KeyEvent.KEYCODE_MOVE_END);
        check(onUi(() -> find("next-late")!=null) == !late.isEmpty(), "deadline availability");
        if (!late.isEmpty()) {
            if (late.get(0) == n-1) key(KeyEvent.KEYCODE_MOVE_HOME);
            tap("next-late");
            current(frames,late.get(0));
            if (late.size() == 1) check(onUi(() -> !find("next-late").isEnabled()), "only one late frame");
            else {
                tap("next-late");
                current(frames,late.get(1));
            }
        }
        if (style > 0) {
            key(KeyEvent.KEYCODE_MOVE_HOME);
            if (peak != 0) tap("slowest-frame");
            int other = nearest(captures[0],frames.getJSONArray(peak).getInt(0));
            tap("result-" + AnimationStyle.at(0));
            int selected = onUi(() -> activity.activeReport().index());
            int aligned = captures[0].getJSONArray(selected).getInt(0);
            check(aligned == captures[0].getJSONArray(other).getInt(0), "matched style position");
            current(captures[0],selected);
            tap("result-" + AnimationStyle.at(style));
            int back = onUi(() -> activity.activeReport().index());
            check(frames.getJSONArray(back).getInt(0) == frames.getJSONArray(nearest(frames,aligned)).getInt(0),
                    "matched return position");
            current(frames,back);
        }
        key(KeyEvent.KEYCODE_MOVE_HOME);
        if (peak != 0) tap("slowest-frame");
        current(frames,peak);
    }

    private void metric(int slot, long nanos) throws Exception {
        String rendered = onUi(() -> ((TextView)find("stat-" + slot)).getText().toString());
        String expected = millis(nanos);
        check(expected.equals(rendered), "metric " + slot + " expected " + expected + ", found " + rendered);
    }

    private void key(int code) throws Exception {
        check(onUi(() -> find("frame-plot").dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code))),
                "chart key " + code);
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
}
