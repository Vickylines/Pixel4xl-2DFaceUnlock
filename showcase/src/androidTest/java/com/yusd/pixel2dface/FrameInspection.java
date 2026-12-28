package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Instrumentation;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs real Window frame sampling and intercepts only this app's document chooser. */
final class FrameInspection extends ReportDriver {
    FrameInspection(Instrumentation test, ShowcaseActivity activity) { super(test, activity); }

    void checkRepeatedTimes() throws Exception {
        onUi(() -> {
            FrameTrace.Collector capture = new FrameTrace.Collector(5, 35);
            int[] times = {0, 0, 17, 17, 34};
            for (int i = 0; i < times.length; i++) {
                long tick = 3400L + i * 17L;
                capture.drawing(tick, times[i]);
                capture.metrics(tick * 1_000_000L, 1600L + i, -1, 12, -1, 0);
            }
            FrameTrace trace = capture.finish();
            int[] selected = {-1};
            FramePlot plot = new FramePlot(activity, trace, index -> selected[0] = index);
            int action = AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId();
            Bundle data = new Bundle();
            for (int start : new int[]{1, 3}) {
                selected[0] = start;
                plot.select(start, "选定帧");
                data.putFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, times[start]);
                boolean handled = plot.performAccessibilityAction(action, data);
                check(selected[0] == start - 1 && handled, "seek to first duplicate at " + times[start] + " ms");
            }
            data.putFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, 33);
            check(plot.performAccessibilityAction(action, data) && selected[0] == 4, "seek to nearest frame");
            return null;
        });
    }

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
            check(onUi(() -> find("compare-tab") != null) == (i > 0), "comparison export availability");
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

            JSONObject json = save("save-recording", "trace-" + i);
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
            if (i == AnimationStyle.COUNT - 1) {
                checkComparison(captures, peak);
                log.append("PASS: stable frame reference, recreation and comparison file.\n");
            }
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
            switchTo(AnimationStyle.at(0));
            int selected = onUi(() -> activity.activeReport().index());
            int aligned = captures[0].getJSONArray(selected).getInt(0);
            check(aligned == captures[0].getJSONArray(other).getInt(0), "matched style position");
            current(captures[0],selected);
            switchTo(AnimationStyle.at(style));
            current(frames,peak);
        }
        key(KeyEvent.KEYCODE_MOVE_HOME);
        if (peak != 0) tap("slowest-frame");
        current(frames,peak);
    }

    private void checkComparison(JSONArray[] captures, int peak) throws Exception {
        // Start on the last style and visit every other style before returning.
        int source = captures.length - 1;
        int time = captures[source].getJSONArray(peak).getInt(0);
        for (int style = 0; style < source; style++) {
            switchTo(AnimationStyle.at(style));
            int selected = onUi(() -> activity.activeReport().index());
            int shown = captures[style].getJSONArray(selected).getInt(0);
            int closest = captures[style].getJSONArray(nearest(captures[style], time)).getInt(0);
            check(shown == closest, "matched original time across styles");
            if (style == 1) recreate();
            current(captures[style], selected);
            int skew = shown - time;
            String label = skew == 0 ? "时间一致" : (skew > 0 ? "晚 " : "早 ") + Math.abs(skew) + " ms";
            String anchor = onUi(() -> find("reference").getContentDescription().toString());
            check(anchor.contains(label) && anchor.contains("第 " + (peak + 1) + " 帧"), "alignment " + anchor);
            ShowcaseInspection.checkLabels(activity.activeReport().getWindow().getDecorView());
        }
        openGroup();
        JSONObject group = save("save-comparison", "comparison");
        tap("frames-tab");
        check(group.getString("format").equals("motion-comparison") && group.getInt("version") == 1, "comparison format");
        check(group.getInt("referenceRecord") == source + 1 && group.getInt("referenceFrame") == peak + 1,
                "one-based reference ordinals");
        check(group.getInt("selectedRecord") == source, "selected record");
        JSONArray records = group.getJSONArray("records");
        check(records.length() == captures.length, "one record per style");
        for (int i = 0; i < captures.length; i++) {
            JSONObject item = records.getJSONObject(i);
            check(item.getInt("style") == AnimationStyle.at(i), "style order");
            check(item.getJSONArray("frames").toString().equals(captures[i].toString()), "original rows");
        }
        tap("reference");
        current(captures[source], peak);
        check(onUi(() -> !find("reference").isEnabled()), "back at reference");
        switchTo(AnimationStyle.at(0));
        key(KeyEvent.KEYCODE_MOVE_END);
        check(onUi(() -> !find("reference").isEnabled()), "explicit seek sets new reference");
        switchTo(AnimationStyle.at(source));
        tap("reference");
        current(captures[0], captures[0].length() - 1);
        switchTo(AnimationStyle.at(source));
        key(KeyEvent.KEYCODE_MOVE_HOME);
        if (peak != 0) tap("slowest-frame");
        current(captures[source], peak);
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
}
