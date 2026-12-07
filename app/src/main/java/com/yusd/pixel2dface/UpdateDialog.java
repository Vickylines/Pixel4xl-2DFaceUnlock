package com.yusd.pixel2dface;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.text.format.Formatter;
import android.widget.LinearLayout;
import android.widget.Toast;

import androidx.appcompat.app.AlertDialog;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.progressindicator.LinearProgressIndicator;

import org.json.JSONException;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Owns the manual update request and its dialogs for one settings activity. */
final class UpdateDialog {
    @FunctionalInterface
    interface Checker {
        GitHubUpdates.Release check(String installedVersion, GitHubUpdates.RequestHandle handle)
                throws IOException, JSONException;
    }

    private final Activity activity;
    private final Checker checker;
    private final ExecutorService worker;
    private final ExecutorService disconnectExecutor;
    private AlertDialog dialog;
    private GitHubUpdates.RequestHandle activeCheck;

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
        ThreadPoolExecutor pool = new ThreadPoolExecutor(
                4, 4, 30L, TimeUnit.SECONDS, new LinkedBlockingQueue<>());
        pool.allowCoreThreadTimeOut(true);
        return pool;
    }

    void check() {
        if (dialog != null || worker.isShutdown() || activity.isFinishing() || activity.isDestroyed()) return;
        LinearProgressIndicator progressBar = new LinearProgressIndicator(activity);
        progressBar.setIndeterminate(true);
        LinearLayout content = Ui.column(activity);
        int inset = Ui.dp(activity, 24);
        content.setPadding(inset, 0, inset, Ui.dp(activity, 12));
        content.addView(progressBar, new LinearLayout.LayoutParams(-1, -2));
        AlertDialog progress = new MaterialAlertDialogBuilder(activity)
                .setTitle("检查更新")
                .setMessage("正在从 GitHub 查询最新正式版…")
                .setView(content)
                .setNegativeButton("取消", null)
                .create();
        GitHubUpdates.RequestHandle handle = new GitHubUpdates.RequestHandle();
        show(progress, handle);
        worker.execute(() -> {
            try {
                GitHubUpdates.Release release = checker.check(BuildConfig.VERSION_NAME, handle);
                postResult(progress, handle, release, null);
            } catch (GitHubUpdates.RateLimitedException e) {
                postResult(progress, handle, null, "GitHub 暂时限制了查询次数，请稍后再试。");
            } catch (GitHubUpdates.HttpStatusException e) {
                postResult(progress, handle, null, "GitHub 返回异常状态（HTTP " + e.status + "），请稍后重试或前往发布页。");
            } catch (JSONException e) {
                postResult(progress, handle, null, "发布信息格式无法识别，请前往 GitHub 发布页查看。");
            } catch (SocketTimeoutException e) {
                postResult(progress, handle, null, "连接超时，请检查网络后重试。");
            } catch (IOException e) {
                postResult(progress, handle, null, "暂时无法获取更新信息。请检查网络后重试。");
            } catch (SecurityException e) {
                postResult(progress, handle, null, "没有网络访问权限，请检查系统联网设置。");
            } catch (RuntimeException e) {
                postResult(progress, handle, null, "检查更新时发生异常，请稍后重试。");
            }
        });
    }

    private void postResult(AlertDialog progress, GitHubUpdates.RequestHandle handle,
                            GitHubUpdates.Release release, String error) {
        if (handle.isCancelled()) return;
        activity.runOnUiThread(() -> complete(progress, handle, release, error));
    }

    private void complete(AlertDialog progress, GitHubUpdates.RequestHandle handle,
                          GitHubUpdates.Release release, String error) {
        if (handle.isCancelled() || dialog != progress || !progress.isShowing()
                || activity.isFinishing() || activity.isDestroyed()) return;
        activeCheck = null;
        progress.dismiss();
        MaterialAlertDialogBuilder result = new MaterialAlertDialogBuilder(activity);
        if (release == null) {
            result.setTitle("检查更新失败")
                    .setMessage(error)
                    .setNeutralButton("GitHub 发布页", (d, which) -> open(GitHubUpdates.RELEASES_URL))
                    .setNegativeButton("关闭", null)
                    .setPositiveButton("重试", (d, which) -> {
                        // A button callback runs before the framework dismisses the current dialog.
                        dialog = null;
                        activeCheck = null;
                        check();
                    });
        } else {
            String versions = "当前版本 " + BuildConfig.VERSION_NAME + "\n最新正式版 " + release.version;
            result.setNeutralButton("GitHub 发布页", (d, which) -> open(release.pageUrl));
            if (release.newer) {
                String details = versions;
                if (release.downloadUrl != null)
                    details += "\n安装包 " + Formatter.formatShortFileSize(activity, release.bytes);
                if ("validation".equals(BuildConfig.BUILD_TYPE))
                    details += "\n当前为独立验证版，正式包将作为独立应用安装。";
                if (!release.notes.isEmpty()) details += "\n\n" + release.notes;
                result.setTitle("发现新版本")
                        .setMessage(details)
                        .setNegativeButton("稍后", null);
                if (release.downloadUrl != null) {
                    result.setPositiveButton("下载 APK", (d, which) -> open(release.downloadUrl));
                } else {
                    result.setPositiveButton("查看发布详情", (d, which) -> open(release.pageUrl))
                            .setNeutralButton(null, null);
                }
            } else {
                result.setTitle("暂无可用更新").setMessage(versions).setPositiveButton("完成", null);
            }
        }
        show(result.create(), null);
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
        handle.markCancelled();
        if (!disconnectExecutor.isShutdown()) {
            disconnectExecutor.execute(handle::disconnect);
        } else {
            handle.disconnect();
        }
    }

    private void open(String url) {
        Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            activity.startActivity(browser);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(activity, "请安装浏览器后再打开 GitHub。", Toast.LENGTH_LONG).show();
        }
    }

    void close() {
        if (activeCheck != null) {
            cancelAsync(activeCheck);
            activeCheck = null;
        }
        disconnectExecutor.shutdown();
        worker.shutdownNow();
        if (dialog != null) dialog.dismiss();
        dialog = null;
    }
}
