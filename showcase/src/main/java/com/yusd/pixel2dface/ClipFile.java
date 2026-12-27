package com.yusd.pixel2dface;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.JsonReader;
import android.util.JsonToken;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.function.Consumer;

/** Import a small, numeric motion-scene document through the system picker. */
final class ClipFile {
    static final int OPEN = 92;
    static final int MAX_BYTES = 4096;

    static final class Result {
        final MotionClip clip;
        final int style;
        final String error;
        Result(MotionClip clip, int style, String error) {
            this.clip = clip;
            this.style = style;
            this.error = error;
        }
    }

    private Consumer<Result> listener;
    private Result pending;
    private boolean busy;

    static void choose(Activity owner) {
        Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json");
        try { owner.startActivityForResult(open, OPEN); }
        catch (ActivityNotFoundException error) {
            Toast.makeText(owner, "请启用系统文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    // Only a resumed activity can receive an import. A configuration change
    // may happen while a document provider is still delivering its bytes.
    void listen(Consumer<Result> client) {
        listener = client;
        deliver();
    }

    boolean reading() { return busy; }

    private void deliver() {
        if (listener != null && pending != null) {
            Result next = pending;
            pending = null;
            listener.accept(next);
        }
    }

    void read(Context app, Uri uri) {
        busy = true;
        Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            Result result;
            try (InputStream input = app.getContentResolver().openInputStream(uri)) {
                if (input == null) throw new IOException();
                result = parse(input);
            } catch (IllegalArgumentException error) {
                result = new Result(null, 0, error.getMessage());
            } catch (IOException | IllegalStateException | SecurityException error) {
                result = new Result(null, 0, "请选择实验室导出的时序 JSON 文件");
            }
            Result complete = result;
            main.post(() -> {
                busy = false;
                pending = complete;
                deliver();
            });
        }, "motion-scene").start();
    }

    static Result parse(InputStream input) throws IOException {
        byte[] data = new byte[MAX_BYTES + 1];
        int used = 0;
        while (used < data.length) {
            int n = input.read(data, used, data.length - used);
            if (n < 0) break;
            used += n;
        }
        if (used > MAX_BYTES) throw new IllegalArgumentException("请选择时序文件，帧记录可在浏览器里打开");
        ByteArrayInputStream bytes = new ByteArrayInputStream(data, 0, used);
        HashMap<String,Integer> fields = new HashMap<>();
        boolean format = false;
        try (JsonReader json = new JsonReader(new InputStreamReader(bytes, StandardCharsets.UTF_8))) {
            json.beginObject();
            while (json.hasNext()) {
                String name = json.nextName();
                if (name.equals("format")) {
                    if (format || json.peek() != JsonToken.STRING || !"motion-scene".equals(json.nextString()))
                        throw new IOException();
                    format = true;
                } else {
                    if (json.peek() != JsonToken.NUMBER || fields.containsKey(name)) throw new IOException();
                    fields.put(name, json.nextInt());
                }
            }
            json.endObject();
            if (!format || json.peek() != JsonToken.END_DOCUMENT || fields.size() != 7
                    || number(fields, "version") != 1) throw new IOException();
        } catch (NumberFormatException error) {
            throw new IOException(error);
        }
        int style = number(fields, "style");
        if (AnimationStyle.normalize(style) != style) throw new IllegalArgumentException("请选择四种动画样式之一");
        MotionClip clip = new MotionClip(number(fields,"failureMs"), number(fields,"retryMs"),
                number(fields,"successMs"), number(fields,"horizonMs"));
        if (number(fields, "durationMs") != clip.end) throw new IllegalArgumentException("请检查时序文件中的播放长度");
        return new Result(clip, style, null);
    }

    private static int number(HashMap<String,Integer> fields, String name) throws IOException {
        Integer value = fields.get(name);
        if (value == null) throw new IOException();
        return value;
    }
}
