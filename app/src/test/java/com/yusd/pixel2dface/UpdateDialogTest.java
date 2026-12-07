package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.Dialog;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.appcompat.app.AlertDialog;
import java.io.InterruptedIOException;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONException;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowDialog;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, shadows = AtomicFileHostShadow.class)
public final class UpdateDialogTest {

    @Test public void cancellingHungCheckDoesNotBlockImmediateRetry() throws Exception {
        CountDownLatch firstStarted = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        List<GitHubUpdates.RequestHandle> handles = new ArrayList<>();
        AtomicInteger calls = new AtomicInteger();

        ExecutorService worker = Executors.newCachedThreadPool();
        try (ActivityController<MainActivity> controller = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity activity = controller.get();
            UpdateDialog dialog = new UpdateDialog(activity, (installed, handle) -> {
                handles.add(handle);
                if (calls.incrementAndGet() == 1) {
                    firstStarted.countDown();
                    try {
                        releaseFirst.await(5, TimeUnit.SECONDS);
                    } catch (InterruptedException e) {
                        throw new InterruptedIOException("interrupted");
                    }
                    return new GitHubUpdates.Release("0.13.34", false, "", GitHubUpdates.RELEASES_URL, null, 0);
                }
                return new GitHubUpdates.Release("0.13.35", true, "新版本说明",
                        GitHubUpdates.RELEASES_URL + "/tag/v0.13.35",
                        GitHubUpdates.RELEASES_URL + "/download/v0.13.35/Pixel2DFaceUnlock-universal-0.13.35.apk",
                        78000000L);
            }, worker);

            try {
                dialog.check();
                assertTrue(firstStarted.await(2, TimeUnit.SECONDS));
                AlertDialog progress = awaitDialog("检查更新");

                progress.getButton(AlertDialog.BUTTON_NEGATIVE).performClick();
                shadowOf(Looper.getMainLooper()).idle();
                assertFalse(progress.isShowing());
                assertTrue(handles.get(0).isCancelled());

                // A new check must run immediately without waiting for the hung first request.
                dialog.check();
                AlertDialog result = awaitDialog("发现新版本");
                assertEquals("下载 APK", result.getButton(AlertDialog.BUTTON_POSITIVE).getText().toString());
            } finally {
                releaseFirst.countDown();
                dialog.close();
            }
        } finally {
            worker.shutdownNow();
        }
    }

    @Test public void errorTypesReportSpecificMessagesAndRetryRecovers() throws Exception {
        AtomicInteger attempt = new AtomicInteger();
        ExecutorService worker = Executors.newCachedThreadPool();
        try (ActivityController<MainActivity> controller = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity activity = controller.get();
            UpdateDialog dialog = new UpdateDialog(activity, (installed, handle) -> {
                int index = attempt.getAndIncrement();
                if (index == 0) throw new GitHubUpdates.HttpStatusException(404);
                if (index == 1) throw new JSONException("Invalid version");
                if (index == 2) throw new SocketTimeoutException("timed out");
                if (index == 3) throw new SecurityException("blocked");
                return new GitHubUpdates.Release("0.13.34", false, "", GitHubUpdates.RELEASES_URL, null, 0);
            }, worker);

            try {
                dialog.check();
                assertFailureAndRetry("HTTP 404");
                assertFailureAndRetry("发布信息格式无法识别");
                assertFailureAndRetry("连接超时");
                assertFailureAndRetry("没有网络访问权限");

                awaitDialog("暂无可用更新");
            } finally {
                dialog.close();
            }
        } finally {
            worker.shutdownNow();
        }
    }

    @Test public void diagnosticsDialogClosesCleanlyOnActivityDestroy() {
        try (ActivityController<MainActivity> controller = Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity activity = controller.get();
            View about = findByContentDescription(activity.getWindow().getDecorView(), "连接与关于");
            assertNotNull(about);
            about.performClick();
            shadowOf(Looper.getMainLooper()).idle();

            Dialog first = ShadowDialog.getLatestDialog();
            assertNotNull(first);
            assertTrue(first.isShowing());

            about.performClick();
            shadowOf(Looper.getMainLooper()).idle();
            Dialog second = ShadowDialog.getLatestDialog();
            assertNotNull(second);
            assertTrue(second.isShowing());
            assertFalse(first.isShowing());

            controller.pause().stop().destroy();
            assertFalse(second.isShowing());
        }
    }

    private static void assertFailureAndRetry(String expectedFragment) throws InterruptedException {
        AlertDialog failure = awaitDialog("检查更新失败");
        TextView message = failure.findViewById(android.R.id.message);
        assertNotNull(message);
        assertTrue("Unexpected message: " + message.getText(), message.getText().toString().contains(expectedFragment));
        failure.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(failure.isShowing());
    }

    private static AlertDialog awaitDialog(String expectedTitle) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(3);
        while (System.nanoTime() < deadline) {
            shadowOf(Looper.getMainLooper()).idle();
            Dialog latest = ShadowDialog.getLatestDialog();
            if (latest instanceof AlertDialog alert && alert.isShowing()
                    && expectedTitle.equals(titleText(alert))) {
                return alert;
            }
            Thread.sleep(10);
        }
        fail("Timed out waiting for dialog: " + expectedTitle);
        return null;
    }

    private static String titleText(AlertDialog dialog) {
        TextView title = dialog.findViewById(androidx.appcompat.R.id.alertTitle);
        return title == null ? "" : title.getText().toString();
    }

    private static View findByContentDescription(View root, CharSequence description) {
        if (description.equals(root.getContentDescription())) return root;
        if (root instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) {
                View match = findByContentDescription(group.getChildAt(i), description);
                if (match != null) return match;
            }
        }
        return null;
    }
}
