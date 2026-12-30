package com.yusd.pixel2dface;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.view.MotionEvent;
import android.animation.ValueAnimator;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import android.widget.SeekBar;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;

/** Exercises the actual packaged demo on an emulator with no lock-screen module installed. */
public final class ShowcaseInspection extends Instrumentation {
    private volatile ShowcaseActivity activity;
    private boolean export, measure, compact, samples, batch, presentation;
    private byte[] scene;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        export = args != null && "true".equals(args.getString("exportFrames"));
        measure = args != null && "true".equals(args.getString("measureFrames"));
        compact = args != null && "true".equals(args.getString("compact"));
        batch = args != null && "true".equals(args.getString("batchFrames"));
        presentation = args != null && "true".equals(args.getString("presentation"));
        samples = args != null && "true".equals(args.getString("captureSamples"));
        if (args != null && args.containsKey("scene64"))
            scene = android.util.Base64.decode(args.getString("scene64"), android.util.Base64.DEFAULT);
        start();
    }

    @Override public Activity newActivity(ClassLoader loader, String name, Intent intent)
            throws ClassNotFoundException, InstantiationException, IllegalAccessException {
        Activity owner = super.newActivity(loader, name, intent);
        if (compact && owner instanceof ShowcaseActivity) {
            // Adjust the target activity only. System density and user preferences stay intact.
            Configuration preview = new Configuration();
            preview.fontScale = 1.7f;
            int width = getTargetContext().getResources().getDisplayMetrics().widthPixels;
            int height = getTargetContext().getResources().getDisplayMetrics().heightPixels;
            preview.screenWidthDp = 320;
            preview.screenHeightDp = 320 * height / width;
            preview.densityDpi = width / 2;
            owner.applyOverrideConfiguration(preview);
        }
        return owner;
    }

    @Override public void callActivityOnResume(Activity owner) {
        super.callActivityOnResume(owner);
        if (owner instanceof ShowcaseActivity current) activity = current;
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        int status = Activity.RESULT_CANCELED;
        try {
            PackageInfo info = getTargetContext().getPackageManager().getPackageInfo(
                    getTargetContext().getPackageName(), PackageManager.GET_PERMISSIONS | PackageManager.GET_PROVIDERS);
            require(info.requestedPermissions == null || info.requestedPermissions.length == 0, "Unexpected permission");
            require(info.providers == null || info.providers.length == 0, "Unexpected provider");
            activity = (ShowcaseActivity) startActivitySync(new Intent(getTargetContext(), ShowcaseActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            waitForIdleSync();
            if (presentation) {
                require(scene != null, "A motion scene is required");
                result.putString("stream", new PresentationInspection(this,activity).run(scene));
                status = Activity.RESULT_OK;
                return;
            }
            new FrameInspection(this, activity).checkRepeatedTimes();
            tap("step-0");
            int time = position();
            if (ValueAnimator.areAnimatorsEnabled()) {
                checkPlayback(time);
                tap("step-0");
            }
            swipe("time", .33f, .5f, .65f, .5f);
            require(position() > DemoTimeline.RETRY && position() < DemoTimeline.SUCCESS, "Seek");
            tap("step-0");
            for (int i = 0; i < AnimationStyle.COUNT; i++) {
                tap("style-" + i);
                require(find("style-" + i).isSelected(), "Selection " + i);
                require(position() == time, "Changing style changed the time");
                require(find("stage").getContentDescription().toString().contains(
                        AnimationStyle.name(AnimationStyle.at(i))), "Selected style label");
            }
            tap("style-0");
            capture("scan");
            checkPlayerLayout();
            checkLabels(activity.getWindow().getDecorView());
            if (compact) {
                Configuration active = activity.getResources().getConfiguration();
                require(active.screenWidthDp == 320 && active.fontScale == 1.7f, "320 dp / 170% font");
            }
            if (ValueAnimator.areAnimatorsEnabled()) checkRetryThreshold();
            tap("step-1");
            require(find("stage").getContentDescription().toString().contains("上滑重试"), "Retry hint");
            capture("failure");
            swipe("stage", .50f, .65f, .50f, .24f);
            require(position() >= DemoTimeline.RETRY, "Swipe to retry");
            tap("step-1");
            tap("stage");
            require(position() >= DemoTimeline.RETRY, "Accessible retry action");
            tap("step-3");
            capture("success");
            require(find("stage").getContentDescription().toString().contains("成功"), "Success state");
            tap("style-1");
            tap("step-0");
            capture("island");
            if (export) exportFrames();
            String metrics = "";
            if (batch) metrics = new BatchInspection(this, activity).run();
            else if (scene != null) metrics = new ClipInspection(this, activity).run(scene, measure, samples);
            else if (measure) metrics = new FrameInspection(this, activity).run(MotionClip.RETRY, false);
            result.putString("stream", "PASS: four styles, play, pause, drag, position retention, swipe and tap retry, success, zero permissions and providers.\n" + metrics);
            status = Activity.RESULT_OK;
        } catch (Throwable e) {
            result.putString("stream", "FAIL: " + android.util.Log.getStackTraceString(e) + "\n");
        } finally {
            if (activity != null) runOnMainSync(() -> activity.finish());
            finish(status, result);
        }
    }

    private void checkPlayerLayout() {
        ViewGroup content = activity.findViewById(android.R.id.content);
        PlayerLayout layout = (PlayerLayout) content.getChildAt(0);
        ScrollView screen = layout.viewport;
        int available = screen.getHeight() - screen.getPaddingTop() - screen.getPaddingBottom();
        int total = screen.getChildAt(0).getHeight();
        int stage = find("stage").getHeight();
        float density = activity.getResources().getDisplayMetrics().density;
        int minimum = Math.round((layout.split ? 174 : 202) * density);
        require(stage >= minimum, "Short window shrank the preview");
        require(total == available || total > available && stage == minimum,
                "Unexpected scroll before all controls fit: " + total + "/" + available + " stage " + stage);
        for (int i = 0; i < AnimationStyle.COUNT; i++) {
            View button = find("style-" + i);
            require(button.getHeight() >= Math.round(48 * density), "Small style target " + i);
            if (layout.split) {
                int[] stageLocation = new int[2], buttonLocation = new int[2];
                find("stage").getLocationOnScreen(stageLocation);
                button.getLocationOnScreen(buttonLocation);
                require(buttonLocation[0] >= stageLocation[0] + find("stage").getWidth(),
                        "Styles must stay beside the animation in landscape");
            }
        }
    }

    static void checkLabels(View root) {
        if (root.getVisibility() != View.VISIBLE) return;
        if (root instanceof TextView text && text.length() > 0) {
            android.text.Layout layout = text.getLayout();
            String message = "Clipped text on " + text.getTag() + " " + text.getText();
            require(layout != null && layout.getHeight() <= text.getHeight()
                    - text.getCompoundPaddingTop() - text.getCompoundPaddingBottom(), message);
            for (int line = 0; line < layout.getLineCount(); line++) {
                require(layout.getEllipsisCount(line) == 0 && layout.getLineMax(line) <= layout.getWidth() + 1,
                        message + ", width " + layout.getLineMax(line) + "/" + layout.getWidth()
                                + ", line [" + text.getText().subSequence(layout.getLineStart(line), layout.getLineEnd(line)) + "]");
            }
        }
        if (root instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) checkLabels(group.getChildAt(i));
        }
    }

    private View find(String tag) { return activity.getWindow().getDecorView().findViewWithTag(tag); }
    private void tap(String tag) {
        runOnMainSync(() -> find(tag).performClick());
        waitForIdleSync();
    }

    private void checkPlayback(int before) throws Exception {
        // A slow emulator may draw its first visible frame after hundreds of milliseconds.
        // Pause on a real animation callback instead of waiting for the looper to go idle.
        CountDownLatch stopped = new CountDownLatch(1);
        int[] pausedAt = {-1};
        runOnMainSync(() -> {
            SeekBar time = (SeekBar)find("time");
            View play = find("play");
            play.performClick();
            time.postOnAnimation(new Runnable() {
                @Override public void run() {
                    int now = time.getProgress();
                    if (now == before) {
                        time.postOnAnimation(this);
                        return;
                    }
                    pausedAt[0] = now;
                    play.performClick();
                    time.postOnAnimation(stopped::countDown);
                }
            });
        });
        require(stopped.await(15, TimeUnit.SECONDS), "Timed out waiting for playback");
        require(pausedAt[0] > before && pausedAt[0] < DemoTimeline.END, "Play did not advance to a mid-frame");
        require(position() == pausedAt[0], "Paused frame changed");
    }

    private void seekTo(int at) throws Exception {
        runOnMainSync(() -> {
            Bundle args = new Bundle();
            args.putFloat(android.view.accessibility.AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, at);
            find("time").performAccessibilityAction(
                    android.view.accessibility.AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId(), args);
        });
        waitForIdleSync();
        require(position() == at, "Seek to threshold " + at);
    }

    private void checkRetryThreshold() throws Exception {
        int ready = DemoTimeline.FAILURE + FocusFailure.RETRY_READY_MS;
        seekTo(ready - 1);
        swipe("stage", .50f, .65f, .50f, .24f);
        require(position() == ready - 1, "Swipe before hint");
        int[] result = new int[2];
        for (int i = 0; i < 2; i++) {
            final int slot = i;
            seekTo(ready - 1 + i);
            runOnMainSync(() -> {
                find("stage").performClick();
                result[slot] = ((SeekBar)find("time")).getProgress();
                find("play").performClick();
            });
        }
        require(result[0] == ready - 1 && result[1] == DemoTimeline.RETRY, "Tap on retry boundary");
        seekTo(ready);
        swipe("stage", .50f, .65f, .50f, .24f);
        require(position() >= DemoTimeline.RETRY, "Swipe on retry boundary");
    }

    private int position() throws Exception {
        FutureTask<Integer> task = new FutureTask<>(() -> ((SeekBar)find("time")).getProgress());
        runOnMainSync(task);
        return task.get();
    }

    private void swipe(String tag, float x0, float y0, float x1, float y1) {
        int[] point = new int[2];
        View target = find(tag);
        runOnMainSync(() -> target.getLocationOnScreen(point));
        long start = SystemClock.uptimeMillis();
        for (int i = 0; i <= 8; i++) {
            int action = i == 0 ? MotionEvent.ACTION_DOWN : i == 8 ? MotionEvent.ACTION_UP : MotionEvent.ACTION_MOVE;
            MotionEvent touch = MotionEvent.obtain(start, SystemClock.uptimeMillis(), action,
                    point[0] + (x0 + (x1 - x0) * i / 8) * target.getWidth(),
                    point[1] + (y0 + (y1 - y0) * i / 8) * target.getHeight(), 0);
            sendPointerSync(touch);
            touch.recycle();
            SystemClock.sleep(18);
        }
        waitForIdleSync();
    }

    private void capture(String name) throws Exception {
        SystemClock.sleep(320);
        Bitmap shot = getUiAutomation().takeScreenshot();
        write(shot, name + ".png");
        shot.recycle();
    }

    // Sample the same production renderer at fixed positions. Exporting is an
    // opt-in test operation and is never packaged into the user-facing APK.
    private void exportFrames() throws Exception {
        int w = 680, h = 488;
        MotionStage[] stages = new MotionStage[4];
        runOnMainSync(() -> {
            for (int i = 0; i < 4; i++) {
                stages[i] = new MotionStage(activity);
                stages[i].layout(0, 0, w, h);
            }
        });
        Bitmap frame = Bitmap.createBitmap(w * 2, h * 2, Bitmap.Config.ARGB_8888);
        // Match the opaque FrameLayout behind the real stage. On older software renderers
        // a transparent destination can retain fractional alpha at antialiased edges.
        frame.setHasAlpha(false);
        Canvas canvas = new Canvas(frame);
        int[] first = new int[4];
        boolean[] varied = new boolean[4];
        int[] row = new int[w];
        for (int n = 0; n < 213; n++) {
            frame.eraseColor(DemoUi.PANEL);
            int ms = Math.round(n * 1000f / 30);
            runOnMainSync(() -> {
                for (int i = 0; i < 4; i++) {
                    stages[i].update(AnimationStyle.at(i), ms, true, MotionClip.RETRY);
                    int saved = canvas.save();
                    canvas.translate((i % 2) * w, (i / 2) * h);
                    canvas.clipRect(0, 0, w, h);
                    stages[i].draw(canvas);
                    canvas.restoreToCount(saved);
                }
            });
            if (n % 7 == 0) for (int i = 0; i < 4; i++) {
                frame.getPixels(row, 0, w, i % 2 * w, i / 2 * h + h / 2, w, 1);
                int hash = Arrays.hashCode(row);
                if (n == 0) first[i] = hash;
                if (first[i] != hash) varied[i] = true;
            }
            write(frame, "frame-" + n + ".png");
        }
        for (int i = 0; i < 4; i++) require(varied[i], "Static frame export for style " + i);
        frame.recycle();
    }

    private void write(Bitmap bitmap, String name) throws Exception {
        File folder = new File(getTargetContext().getCacheDir(), "motion");
        if (!folder.isDirectory()) require(folder.mkdir(), "Frame directory");
        try (FileOutputStream output = new FileOutputStream(new File(folder, name))) {
            require(bitmap.compress(Bitmap.CompressFormat.PNG, 100, output), name);
        }
    }

    private static void require(boolean valid, String message) {
        if (!valid) throw new AssertionError(message);
    }
}
