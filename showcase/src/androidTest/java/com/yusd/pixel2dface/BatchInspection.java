package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Instrumentation;
import android.os.SystemClock;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

final class BatchInspection extends ReportDriver {
    BatchInspection(Instrumentation test, ShowcaseActivity activity) { super(test,activity); }

    String run() throws Exception {
        if (!ValueAnimator.areAnimatorsEnabled()) {
            check(onUi(() -> !find("measure-all").isEnabled()), "batch disabled in static mode");
            return "PASS: batch disabled with animations off.\n";
        }
        tap("choose-clip");
        tap("clip-option-1");
        tap("step-0");
        tap("style-2");
        int before = time();
        begin("measure-all");
        tap("measure");
        restored(before);
        check(onUi(() -> find("measure").isEnabled()), "quick cancellation");

        begin("measure-all");
        awaitStep(1,2);
        awaitStep(2,3);
        capture("batch-progress");
        awaitStep(3,0);
        awaitStep(4,1);
        waitForReport();
        check(onUi(() -> activity.activeReport().reference().source.style == 5), "first style in report");
        check(onUi(() -> activity.activeReport().comparing()), "open on comparison");
        openGroup();
        recreate();
        check(onUi(() -> activity.activeReport().comparing()), "comparison tab after rotation");
        SystemClock.sleep(400);
        capture("batch-results");
        switchTo(1);
        openGroup();
        JSONObject group = save("save-comparison", "batch");
        JSONArray reports = group.getJSONArray("records");
        check(reports.length() == AnimationStyle.COUNT && group.getInt("selectedRecord") == 2
                && group.getInt("referenceRecord") == 3, "batch order");
        int total = 0;
        for (int i = 0; i < reports.length(); i++) {
            JSONObject doc = reports.getJSONObject(i);
            check(doc.getInt("style") == AnimationStyle.at(i) && doc.getInt("durationMs") == MotionClip.DIRECT.end,
                    "correct style and timing");
            JSONArray rows = doc.getJSONArray("frames");
            check(rows.length() > 3 && rows.getJSONArray(0).getLong(1) == 0, "relative capture");
            total += rows.length();
        }
        tap("frames-tab");
        tap("reference");
        tap("close-report");

        tap("step-0");
        begin("measure-all");
        awaitStep(2,3);
        recreate();
        restored(before);
        tap("measure");
        switchTo(1);
        openGroup();
        JSONObject retained = save("save-comparison", "batch-retained");
        check(group.toString().equals(retained.toString()), "cancelled run must preserve all prior rows");
        if (onUi(() -> find("max-gap") != null)) {
            tap("max-gap");
            check(onUi(() -> find("reference").isEnabled()), "gap opens another record");
            tap("reference");
            check(onUi(() -> !find("reference").isEnabled()), "gap reference");
        }
        tap("close-report");
        return "PASS: batch captured " + total + " frames in four styles and preserved the group after interruption.\n";
    }

    private void restored(int before) throws Exception {
        check(time() == before, "restored original time");
        check(onUi(() -> !find("stage").getKeepScreenOn() && find("time").isEnabled()
                && find("style-2").isSelected()), "restored screen and style");
    }

    private void awaitStep(int ordinal, int style) throws Exception {
        long end = SystemClock.elapsedRealtime() + 30000;
        do {
            if (onUi(() -> find("style-" + style).isSelected()
                    && ((TextView)find("guidance")).getText().toString().contains(ordinal + " / 4")
                    && ((TextView)find("measure-all")).getText().toString().contains((ordinal - 1) + " / 4")
                    && find("stage").getKeepScreenOn() && !find("time").isEnabled())) return;
            SystemClock.sleep(80);
        } while (SystemClock.elapsedRealtime() < end);
        throw new AssertionError("Missing measurement " + ordinal);
    }
}
