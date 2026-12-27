package com.yusd.pixel2dface;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/** Repaint the exported Android timestamps only after all timing runs have ended. */
final class MotionSheets {
    private static final int WIDTH = 372, HEIGHT = 258, COLUMNS = 4, ROWS = 4;
    private static final int PAGE = COLUMNS * ROWS;

    static int capture(File cache, MotionClip clip, JSONArray[] samples) throws Exception {
        File folder = new File(cache, "motion-reference");
        if (!folder.isDirectory() && !folder.mkdir()) throw new AssertionError("Reference folder");
        Bitmap sheet = Bitmap.createBitmap(WIDTH * COLUMNS, HEIGHT * ROWS, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(sheet);
        DemoTimeline frame = new DemoTimeline();
        float scale = Math.min(WIDTH / 181f, HEIGHT / 124f);
        int count = 0;
        for (int i = 0; i < samples.length; i++) {
            int style = AnimationStyle.at(i);
            LockscreenStyleRenderer renderer = new LockscreenStyleRenderer(1f, style);
            JSONArray rows = samples[i];
            for (int n = 0; n < rows.length(); n++) {
                int tile = n % PAGE;
                if (tile == 0) sheet.eraseColor(Color.TRANSPARENT);
                clip.sample(frame, style, rows.getJSONArray(n).getInt(0), true);
                int saved = canvas.save();
                canvas.translate(tile % COLUMNS * WIDTH, tile / COLUMNS * HEIGHT);
                canvas.clipRect(0, 0, WIDTH, HEIGHT);
                canvas.translate(WIDTH * .5f, HEIGHT * .5f);
                canvas.scale(scale, scale);
                renderer.draw(canvas, frame.state, frame.phase, frame.progress, frame.age, frame.duration,
                        true, frame.retryFrom, 0, true);
                canvas.restoreToCount(saved);
                count++;
                if (tile == PAGE - 1 || n + 1 == rows.length()) {
                    File file = new File(folder, i + "-" + n / PAGE + ".png");
                    try (FileOutputStream out = new FileOutputStream(file)) {
                        if (!sheet.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new AssertionError(file);
                    }
                }
            }
        }
        sheet.recycle();
        JSONObject layout = new JSONObject().put("width", WIDTH).put("height", HEIGHT)
                .put("rows", ROWS).put("columns", COLUMNS).put("samples", count);
        try (FileOutputStream out = new FileOutputStream(new File(folder, "layout.json"))) {
            out.write(layout.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        return count;
    }
}
