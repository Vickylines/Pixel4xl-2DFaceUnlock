package com.yusd.pixel2dface;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Keep the selected measurement until the system document picker returns. */
final class TraceFile {
    static final int SAVE = 91;
    private FrameTrace pending;

    void choose(Activity owner, FrameTrace trace) {
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, "帧耗时-" + AnimationStyle.name(trace.style) + "-" + trace.clip.end + "ms.json");
        pending = trace;
        try { owner.startActivityForResult(save, SAVE); }
        catch (ActivityNotFoundException error) {
            pending = null;
            Toast.makeText(owner, "请启用系统文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    void complete(Context context, Uri uri) {
        FrameTrace target = pending;
        pending = null;
        if (uri == null || target == null) return;
        Context app = context.getApplicationContext();
        Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try (OutputStream file = app.getContentResolver().openOutputStream(uri, "wt")) {
                if (file == null) throw new IOException("Document provider unavailable");
                file.write(target.json().getBytes(StandardCharsets.UTF_8));
            } catch (IOException | SecurityException failure) {
                main.post(() -> Toast.makeText(app, "保存失败，请换一个目录", Toast.LENGTH_SHORT).show());
                return;
            }
            main.post(() -> Toast.makeText(app, "帧记录已保存", Toast.LENGTH_SHORT).show());
        }, "motion-report").start();
    }
}
