package com.yusd.pixel2dface;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.format.Formatter;
import android.widget.LinearLayout;
import android.widget.Toast;

import androidx.appcompat.app.AlertDialog;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.progressindicator.LinearProgressIndicator;

import org.json.JSONException;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Owns the manual update request and its dialogs for one settings activity. */
final class UpdateDialog {
    // Socket timeouts apply to individual reads. Bound the entire check, including any fallback.
    private static final long CHECK_TIMEOUT_MS = 20_000;
    private static final String TIMEOUT_MESSAGE = "连接超时";

    @FunctionalInterface
    interface Checker {
        GitHubUpdates.Release check(String installedVersion, GitHubUpdates.RequestHandle handle)
                throws IOException, JSONException;
    }

    private final Activity activity;
    private final Checker checker;
    private final ExecutorService worker;
    private final ExecutorService disconnectExecutor;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::expire;
    private AlertDialog dialog;
    private GitHubUpdates.RequestHandle activeCheck;
    private Future<?> task;

    UpdateDialog(Activity activity) {
        this(activity, GitHubUpdates::check, createWorkerPool());
    }

    UpdateDialog(Activity activity, Checker checker, ExecutorService worker) {
        this.activity = activity;
        this.checker = checker;
        this.worker = worker;
        this.disconnectExecutor = new ThreadPoolExecutor(
                0, 4, 15L, TimeUnit.SECONDS, new SynchronousQueue<>(), new ThreadPoolExecutor.DiscardPolicy());
    }

    private static ExecutorService createWorkerPool() {
        return new ThreadPoolExecutor(0, 4, 30L, TimeUnit.SECONDS, new SynchronousQueue<>());
    }

    void check() {
        if (dialog != null || worker.isShutdown() || activity.isFinishing() || activity.isDestroyed()) return;
        LinearProgressIndicator progressBar = new LinearProgressIndicator(activity);
        progressBar.setIndeterminate(true);
        LinearLayout content = Ui.column(activity);
        int inset = Ui.dp(activity, 24);
        content.setPadding(inset, Ui.dp(activity, 16), inset, Ui.dp(activity, 12));
        content.addView(progressBar, new LinearLayout.LayoutParams(-1, -2));
        AlertDialog progress = new MaterialAlertDialogBuilder(activity)
                .setTitle("检查更新")
                .setView(content)
                .setNegativeButton("取消", null)
                .create();
        GitHubUpdates.RequestHandle handle = new GitHubUpdates.RequestHandle();
        show(progress, handle);
        main.postDelayed(timeout, CHECK_TIMEOUT_MS);
        try {
            task = worker.submit(() -> runCheck(progress, handle));
        } catch (RejectedExecutionException busy) {
            complete(progress, handle, null, "请稍后重试");
        }
    }

    private void expire() {
        GitHubUpdates.RequestHandle handle = activeCheck;
        if (handle == null) return;
        cancelAsync(handle);
        complete(dialog, handle, null, TIMEOUT_MESSAGE);
    }

    private void runCheck(AlertDialog progress, GitHubUpdates.RequestHandle handle) {
        try {
            GitHubUpdates.Release release = checker.check(BuildConfig.VERSION_NAME, handle);
            postResult(progress, handle, release, null);
        } catch (GitHubUpdates.RateLimitedException e) {
            postResult(progress, handle, null, "GitHub 查询次数已达上限");
        } catch (GitHubUpdates.HttpStatusException e) {
            postResult(progress, handle, null, "GitHub 请求失败（HTTP " + e.status + "）");
        } catch (JSONException e) {
            postResult(progress, handle, null, "发布信息格式有误");
        } catch (SocketTimeoutException e) {
            postResult(progress, handle, null, TIMEOUT_MESSAGE);
        } catch (IOException e) {
            postResult(progress, handle, null, "GitHub 连接异常");
        } catch (SecurityException e) {
            postResult(progress, handle, null, "请允许应用联网");
        } catch (RuntimeException e) {
            postResult(progress, handle, null, "版本信息读取失败");
        }
    }

    private void postResult(AlertDialog progress, GitHubUpdates.RequestHandle handle,
                            GitHubUpdates.Release release, String error) {
        if (handle.isCancelled()) return;
        main.post(() -> complete(progress, handle, release, error));
    }

    private void complete(AlertDialog progress, GitHubUpdates.RequestHandle handle,
                          GitHubUpdates.Release release, String error) {
        if (handle != activeCheck || dialog != progress || !progress.isShowing()
                || activity.isFinishing() || activity.isDestroyed()) return;
        main.removeCallbacks(timeout);
        task = null;
        activeCheck = null;
        progress.dismiss();
        MaterialAlertDialogBuilder result = new MaterialAlertDialogBuilder(activity);
        if (release == null) {
            result.setCustomTitle(linkedTitle("检查更新失败", GitHubUpdates.RELEASES_URL))
                    .setMessage(error)
                    .setNegativeButton("关闭", null)
                    .setPositiveButton("重试", (d, which) -> {
                        // A button callback runs before the framework dismisses the current dialog.
                        dialog = null;
                        activeCheck = null;
                        check();
                    });
        } else {
            if (release.newer) {
                String details = BuildConfig.VERSION_NAME + " → " + release.version;
                if (release.downloadUrl != null)
                    details += "\n" + Formatter.formatShortFileSize(activity, release.bytes);
                if ("validation".equals(BuildConfig.BUILD_TYPE))
                    details += "\n正式版将独立安装";
                if (!release.notes.isEmpty()) details += "\n\n" + release.notes;
                result.setMessage(details).setNegativeButton("稍后", null);
                boolean large = activity.getResources().getConfiguration().fontScale > 1.3f;
                if (release.downloadUrl != null) {
                    result.setCustomTitle(linkedTitle("发现新版本", release.pageUrl))
                            .setPositiveButton(large ? "下载" : "下载 APK", (d, which) -> open(release.downloadUrl));
                } else {
                    result.setTitle("发现新版本")
                            .setPositiveButton(large ? "详情" : "查看详情", (d, which) -> open(release.pageUrl));
                }
            } else {
                result.setTitle("已是最新版本").setMessage("当前版本 " + BuildConfig.VERSION_NAME)
                        .setNeutralButton("GitHub 发布页", (d, which) -> open(release.pageUrl))
                        .setPositiveButton("完成", null);
            }
        }
        show(result.create(), null);
    }

    private LinearLayout linkedTitle(String title, String url) {
        // Keep the two decision buttons together even with long release notes.
        MaterialButton link = Ui.iconButton(activity, "GitHub 发布页", R.drawable.ic_open_link);
        link.setId(R.id.release_page);
        link.setOnClickListener(v -> open(url));
        return Ui.dialogTitle(activity, title, link);
    }

    private void show(AlertDialog next, GitHubUpdates.RequestHandle handle) {
        dialog = next;
        activeCheck = handle;
        next.setOnDismissListener(d -> {
            if (dialog != next) return;
            dialog = null;
            if (activeCheck == handle && handle != null) {
                activeCheck = null;
                cancelAsync(handle);
            }
        });
        next.show();
    }

    private void cancelAsync(GitHubUpdates.RequestHandle handle) {
        main.removeCallbacks(timeout);
        handle.markCancelled();
        if (task != null) task.cancel(true);
        task = null;
        disconnectExecutor.execute(handle::disconnect);
    }

    private void open(String url) {
        Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            activity.startActivity(browser);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(activity, "请先安装浏览器", Toast.LENGTH_SHORT).show();
        } catch (SecurityException denied) {
            Toast.makeText(activity, "请检查浏览器设置", Toast.LENGTH_SHORT).show();
        }
    }

    void close() {
        if (activeCheck != null) {
            cancelAsync(activeCheck);
            activeCheck = null;
        }
        disconnectExecutor.shutdown();
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
        if (dialog != null) dialog.dismiss();
        dialog = null;
    }
}
