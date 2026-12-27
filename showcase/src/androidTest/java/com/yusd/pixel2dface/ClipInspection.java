package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.widget.SeekBar;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Exercise the document boundary using the same bytes supplied by the desktop editor. */
final class ClipInspection extends MotionDriver {
    ClipInspection(Instrumentation test, ShowcaseActivity activity) { super(test, activity); }

    String run(byte[] exported, boolean measure, boolean samples) throws Exception {
        ClipFile.Result expected = ClipFile.parse(new ByteArrayInputStream(exported));
        invalidScenes();

        tap("choose-clip");
        tap("clip-option-1");
        verify(MotionClip.DIRECT);
        check(onUi(() -> find("style-1").isSelected()), "preset keeps style");
        if (!ValueAnimator.areAnimatorsEnabled()) {
            tap("step-0");
            tap("play");
            check(time() == MotionClip.DIRECT.preview(3), "static skip to success");
            tap("play");
            check(time() == MotionClip.DIRECT.preview(0), "static wrap to scan");
        }
        tap("step-3");
        int saved = time();
        choose(null);
        check(time() == saved, "cancel preserves position");
        choose("{}".getBytes(StandardCharsets.UTF_8));
        await(() -> ((TextView)find("guidance")).getText().toString().contains("JSON"), "invalid scene feedback");
        check(time() == saved && onUi(() -> find("style-1").isSelected()), "bad import preserves clip and style");

        MotionClip single = new MotionClip(-1, -1, 0, 3000);
        importClip(document(single), single, 6);
        tap("step-3");
        check(onUi(() -> find("step-0") == null && find("step-1") == null && find("step-2") == null), "single phase");
        check(onUi(() -> find("play").isEnabled()) == ValueAnimator.areAnimatorsEnabled(), "single phase playback");
        MotionClip adjacent = new MotionClip(0, 650, 650, 3000);
        importClip(document(adjacent), adjacent, 6);
        verify(adjacent);

        MotionClip clip = expected.clip;
        importClip(exported, clip, expected.style);
        verify(clip);
        tap("step-" + (clip.preview(1) >= 0 ? 1 : 3));
        int before = time();
        recreate();
        check(time() == before && matches(clip), "import and millisecond restore");
        tap("choose-clip");
        check(onUi(() -> find("clip-option-0") != null), "presets retained");
        recreate();
        check(onUi(() -> activity.activePicker() != null && activity.activePicker().isShowing()), "reopened scene list");
        ShowcaseInspection.checkLabels(activity.activePicker().getWindow().getDecorView());
        SystemClock.sleep(350);
        capture("scenes");
        tap("close-picker");
        check(time() == before, "cancelled switch preserves paused frame");
        SystemClock.sleep(280);
        capture("imported");
        importClip(exported, clip, expected.style);
        tap("choose-clip");
        int custom = clip.equals(MotionClip.RETRY) || clip.equals(MotionClip.DIRECT)
                || clip.equals(adjacent) || clip.equals(single) ? 2 : 3;
        check(onUi(() -> find("clip-option-" + (custom+1)) != null
                && find("clip-option-" + (custom+2)) == null), "deduplicate imported timings");
        tap("close-picker");
        String result = "PASS: presets, zero-length phases, document import, restore and invalid files.\n";
        if (!measure) return result;

        FrameInspection frames = new FrameInspection(test, activity);
        result += frames.run(clip, samples);
        activity = frames.activity;
        if (ValueAnimator.areAnimatorsEnabled()) {
            int other = clip.equals(MotionClip.RETRY) ? 1 : 0;
            tap("choose-clip");
            tap("clip-option-" + other);
            check(onUi(() -> ((TextView)find("measure")).getText().toString().equals("测量帧耗时")), "separate reports");
            importClip(exported, clip, expected.style);
            tap("measure");
            check(onUi(() -> find("style-comparison") != null), "reports follow matching scene");
            tap("close-report");
            result += "PASS: four measurements retained only for the same scene.\n";
        }
        return result;
    }

    private void verify(MotionClip clip) throws Exception {
        check(matches(clip), "duration on transport");
        for (int i = 0; i < 4; i++) {
            String id = "step-" + i;
            int position = clip.preview(i);
            if (position < 0) {
                check(onUi(() -> find(id) == null), "empty phase hidden " + i);
                continue;
            }
            tap(id);
            check(time() == position, "stage jump " + i);
            check(onUi(() -> find(id).isSelected() && find("stage").getContentDescription().toString()
                    .contains(clip.caption(position))), "caption at " + position);
        }
        ShowcaseInspection.checkLabels(activity.getWindow().getDecorView());
    }

    private boolean matches(MotionClip clip) throws Exception {
        return onUi(() -> ((SeekBar)find("time")).getMax() == clip.end
                && clip.summary().contentEquals(((TextView)find("active-clip")).getText()));
    }

    private static byte[] document(MotionClip clip) {
        return ("{\"format\":\"motion-scene\",\"version\":1,\"style\":6," + clip.cues()
                + ",\"durationMs\":" + clip.end + "}").getBytes(StandardCharsets.UTF_8);
    }

    private void invalidScenes() throws Exception {
        String base = new String(document(MotionClip.RETRY), StandardCharsets.UTF_8);
        String[] invalid = {
                "", "[]", base + "{}", base + "!", "{\"style\":6," + base.substring(1),
                base.replace("scene", "frames"), base.replace("version\":1", "version\":2"),
                base.replace("style\":6", "style\":3"), base.replace("style\":6", "style\":\"6\""),
                base.replace("style\":6", "style\":6.1"), base.replace("style\":6", "style\":2147483648"),
                base.replace("durationMs\":7100", "durationMs\":7101"),
                base.replace("1800", "3100"), base.replace("5320", "-1"),
                base.replace("style", "site"), base.replace("1800", "false"),
                base.substring(0, base.length() - 1) + ",\"more\":1}", base + new String(new char[4096])
        };
        for (int i = 0; i < invalid.length; i++) {
            try {
                ClipFile.parse(new ByteArrayInputStream(invalid[i].getBytes(StandardCharsets.UTF_8)));
                throw new AssertionError("Invalid document accepted " + i);
            } catch (IOException | IllegalStateException | IllegalArgumentException expected) {
                // Invalid JSON, an unsupported document or inconsistent timing.
            }
        }
    }

    private void importClip(byte[] bytes, MotionClip clip, int style) throws Exception {
        choose(bytes);
        String styleTag = "style-" + AnimationStyle.positionOf(style);
        await(() -> find("time").isEnabled() && find(styleTag).isSelected()
                && clip.summary().contentEquals(((TextView)find("active-clip")).getText()), "import " + clip.summary());
    }

    private void await(java.util.concurrent.Callable<Boolean> ready, String message) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 8000;
        do {
            if (onUi(ready)) return;
            SystemClock.sleep(50);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError(message + " " + onUi(() -> ((TextView)find("guidance")).getText().toString()));
    }

    private void choose(byte[] bytes) throws Exception {
        ContentResolver resolver = activity.getContentResolver();
        Uri file = null;
        if (bytes != null) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, "motion-scene-" + System.nanoTime() + ".json");
            values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
            file = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            try (OutputStream output = resolver.openOutputStream(file)) { output.write(bytes); }
        }
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("application/json");
        Instrumentation.ActivityResult result = file == null
                ? new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null)
                : new Instrumentation.ActivityResult(Activity.RESULT_OK, new Intent().setData(file));
        Instrumentation.ActivityMonitor monitor = test.addMonitor(filter, result, true);
        try {
            tap("choose-clip");
            tap("import-clip");
            check(monitor.getHits() == 1, "one open document");
            await(() -> find("time").isEnabled(), "completed read");
        } finally {
            test.removeMonitor(monitor);
            if (file != null) resolver.delete(file, null, null);
        }
    }
}
