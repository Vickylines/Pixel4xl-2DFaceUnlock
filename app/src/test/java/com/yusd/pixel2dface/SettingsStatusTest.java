package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.content.Context;
import android.os.Bundle;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.appcompat.app.AlertDialog;
import com.google.android.material.button.MaterialButton;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowBinder;
import org.robolectric.shadows.ShadowDialog;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35}, shadows = AtomicFileHostShadow.class)
public final class SettingsStatusTest {
    private Context context;
    private ConfigProvider provider;

    @Before public void setup() {
        context = RuntimeEnvironment.getApplication();
        Settings.Global.putInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 8);
        ShadowBinder.setCallingUid(context.getApplicationInfo().uid);
        provider = Robolectric.buildContentProvider(ConfigProvider.class).create().get();
    }

    @Test public void sameVersionWithoutBuildReportCannotClaimUpdatedModule() throws Exception {
        Bundle old = new Bundle();
        old.putInt("module_version", BuildConfig.VERSION_CODE);
        assertTrue(provider.call("heartbeat", null, old).getBoolean("ok"));
        assertTrue(diagnostics().contains("重启手机后生效"));
    }

    @Test public void diagnosticDistinguishesTwoBuildsWithTheSameVersionCode() throws Exception {
        Bundle report = new Bundle();
        report.putInt("module_version", BuildConfig.VERSION_CODE);
        report.putString("module_build", "b11db11db11db11d");
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        assertTrue(diagnostics().contains("重启手机后生效"));
        report.putString("module_build", BuildConfig.MODULE_BUILD);
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        provider.call("state", null, null);
        assertTrue(diagnostics().contains("模块已连接"));
        report.putString("module_build", "bad:build");
        assertThrows(IllegalArgumentException.class, () -> provider.call("heartbeat", null, report));
        assertTrue(HookRuntimeStore.runtimeVersion(context).matchesInstalled());
        Settings.Global.putInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 9);
        assertFalse(HookRuntimeStore.runtimeVersion(context).matchesInstalled());
    }

    @Test public void checkedProfileMatchesSavedSettingOnFirstLoad() throws Exception {
        assertTrue(TemplateStore.trySetRecognitionProfile(context, 2));
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            drain();
            MaterialButton selected = ReflectionHelpers.getField(task.get(), "comfortRecognitionButton");
            assertTrue(selected.isEnabled());
            assertTrue("saved profile should be visibly checked", selected.isChecked());
        }
    }

    @Test public void onlyAnActiveLockoutKeepsTheSummaryClockRunning() throws Exception {
        shadowOf(context.getSystemService(android.app.KeyguardManager.class)).setIsDeviceSecure(true);
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(android.Manifest.permission.CAMERA);
        float[] vector = new float[EmbeddingIdentity.DIMENSIONS];
        vector[0] = 1f;
        assertTrue(TemplateStore.saveIdentityModel(context, new EmbeddingIdentity(vector, .22f)));
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            drain();
            android.os.Handler main = ReflectionHelpers.getField(task.get(), "main");
            Runnable tick = ReflectionHelpers.getField(task.get(), "statusTick");
            assertFalse(main.hasCallbacks(tick));
            task.pause();
            for (int i = 0; i < StorePolicy.FAILURE_LIMIT; i++)
                assertTrue(TemplateStore.tryRecordFailure(context));
            task.resume();
            drain();
            assertTrue(main.hasCallbacks(tick));
            TextView status = ReflectionHelpers.getField(task.get(), "statusView");
            assertTrue(status.getText().toString().endsWith("秒后恢复"));
            task.pause();
            assertFalse(main.hasCallbacks(tick));
            task.resume();
            drain();
            assertTrue(main.hasCallbacks(tick));
            // Handler delays run on uptime. The stored lockout is a wall-clock deadline.
            long deadline = TemplateStore.getLockoutUntil(context);
            task.get().renderSummary(deadline - 1);
            assertEquals("1 秒后恢复", status.getText().toString());
            assertTrue(main.hasCallbacks(tick));
            task.get().renderSummary(deadline);
            assertFalse(main.hasCallbacks(tick));
            assertEquals("等待模块连接", status.getText().toString());
        }
    }

    @Test public void refreshReplacesDiagnosticsInPlaceAndNeverReopensADismissedDialog()
            throws Exception {
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            drain();
            assertTrue(findAbout(task.get().getWindow().getDecorView()).performClick());
            shadowOf(Looper.getMainLooper()).idle();
            AlertDialog dialog = (AlertDialog) ShadowDialog.getLatestDialog();
            TextView message = dialog.findViewById(android.R.id.message);
            assertTrue(message.getText().toString().contains("等待模块连接"));
            assertTrue(message.getText().toString().split("\n").length <= 2);
            assertTrue(message.getTextSize() >= Ui.dp(context, 16));
            assertTrue(dialog.getButton(AlertDialog.BUTTON_NEGATIVE).getTextSize() >= Ui.dp(context, 16));
            Bundle report = new Bundle();
            report.putInt("module_version", BuildConfig.VERSION_CODE);
            report.putString("module_build", BuildConfig.MODULE_BUILD);
            assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
            View refresh = dialog.findViewById(R.id.refresh_connection);
            assertEquals("刷新", refresh.getContentDescription());
            assertTrue(refresh.performClick());
            assertFalse(refresh.isEnabled());
            drain();
            assertTrue(dialog.isShowing());
            assertTrue(message.getText().toString().contains("模块已连接"));
            String details = message.getText().toString();
            assertEquals(details.indexOf(BuildConfig.VERSION_NAME), details.lastIndexOf(BuildConfig.VERSION_NAME));
            assertTrue(refresh.isEnabled());
            refresh.performClick();
            dialog.dismiss();
            drain();
            assertFalse(dialog.isShowing());
            assertNull(ReflectionHelpers.getField(task.get(), "activeDialog"));
        }
    }

    @Test public void duplicatePrimaryTapOnlyOpensOneCaptureUntilItReturns() throws Exception {
        shadowOf(context.getSystemService(android.app.KeyguardManager.class)).setIsDeviceSecure(true);
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            drain();
            MainActivity screen = task.get();
            MaterialButton button = ReflectionHelpers.getField(screen, "primaryButton");
            button.performClick();
            button.performClick();
            int request = shadowOf(screen).getNextStartedActivityForResult().requestCode;
            assertNull(shadowOf(screen).getNextStartedActivityForResult());
            screen.onActivityResult(request, android.app.Activity.RESULT_CANCELED, null);
            drain();
            button.performClick();
            assertNotNull(shadowOf(screen).getNextStartedActivityForResult());
        }
    }

    private Bundle currentReport() {
        Bundle report = new Bundle();
        report.putInt("module_version", BuildConfig.VERSION_CODE);
        report.putString("module_build", BuildConfig.MODULE_BUILD);
        report.putString("platform", "PRIVATE_TEST_PLATFORM");
        report.putString("authentication_adapter", "PRIVATE_TEST_ADAPTER");
        report.putBoolean("wake_method", true);
        report.putBoolean("power_broadcast", true);
        report.putBoolean("native_overlay", true);
        report.putBoolean("occlusion_guard", true);
        return report;
    }

    @Test public void runtimeChecksRefreshAndCopyOnlyTheDisplayedStatus() throws Exception {
        Bundle report = currentReport();
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            drain();
            assertTrue(findAbout(task.get().getWindow().getDecorView()).performClick());
            shadowOf(Looper.getMainLooper()).idle();
            AlertDialog about = (AlertDialog) ShadowDialog.getLatestDialog();
            assertTrue(about.getButton(AlertDialog.BUTTON_NEUTRAL).performClick());
            shadowOf(Looper.getMainLooper()).idle();
            AlertDialog checks = (AlertDialog) ShadowDialog.getLatestDialog();
            TextView message = checks.findViewById(android.R.id.message);
            assertTrue(message.getText().toString().contains("回调和广播"));
            assertFalse(message.getText().toString().contains("PRIVATE_TEST"));
            report.putBoolean("wake_method", false);
            assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
            View refresh = checks.findViewById(R.id.refresh_report);
            assertTrue(refresh.performClick());
            assertFalse(checks.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled());
            drain();
            assertTrue(refresh.isEnabled());
            assertTrue(message.getText().toString().contains("系统广播"));
            String displayed = message.getText().toString();
            assertFalse(displayed.contains(BuildConfig.MODULE_BUILD));
            assertTrue(checks.getButton(AlertDialog.BUTTON_POSITIVE).performClick());
            shadowOf(Looper.getMainLooper()).idle();
            android.content.ClipboardManager clipboard = context.getSystemService(android.content.ClipboardManager.class);
            assertEquals(displayed, clipboard.getPrimaryClip().getItemAt(0).getText().toString());
        }
    }

    @Test public void partialReportsAndRebootsDoNotReusePriorCapabilityBits() {
        Bundle report = currentReport();
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        assertEquals(ConnectionReport.ALL, HookRuntimeStore.runtimeVersion(context).capabilities);
        report.remove("wake_method");
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        assertEquals(ConnectionReport.UNKNOWN, HookRuntimeStore.runtimeVersion(context).capabilities);
        assertTrue(provider.call("heartbeat", null, currentReport()).getBoolean("ok"));
        Settings.Global.putInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 9);
        assertEquals(ConnectionReport.UNKNOWN, HookRuntimeStore.runtimeVersion(context).capabilities);
    }

    @Test public void repeatedIdenticalReportsSkipAllThreeDurableRewrites() {
        Bundle report = currentReport();
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        java.io.File[] files = {
            new java.io.File(context.getFilesDir(), "hook.version"),
            new java.io.File(context.getFilesDir(), "hook.compatibility"),
            new java.io.File(context.getFilesDir(), "hook.heartbeat")
        };
        for (java.io.File file : files) assertTrue(file.setLastModified(1234000));
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        for (java.io.File file : files) assertEquals(1234000, file.lastModified());
        report.putBoolean("native_overlay", false);
        assertTrue(provider.call("heartbeat", null, report).getBoolean("ok"));
        for (java.io.File file : files) assertNotEquals(1234000, file.lastModified());
    }

    @Test public void freshHeartbeatReplacesOversizedRuntimeReports() throws Exception {
        for (String name : new String[]{"hook.heartbeat", "hook.version", "hook.compatibility"}) {
            AtomicStoreFiles.writeText(new java.io.File(context.getFilesDir(), name), "x".repeat(2049), 2049);
        }
        assertTrue(provider.call("heartbeat", null, currentReport()).getBoolean("ok"));
        assertEquals(ConnectionReport.ALL, HookRuntimeStore.runtimeVersion(context).capabilities);
        assertTrue(HookRuntimeStore.heartbeat(context) > 0);
        assertTrue(HookRuntimeStore.compatibility(context).contains("PRIVATE_TEST"));
    }

    @Test public void legacyBuildRecordsLoadWithoutInferringSupport() throws Exception {
        java.io.File file = new java.io.File(context.getFilesDir(), "hook.version");
        AtomicStoreFiles.writeText(file, "8:" + BuildConfig.VERSION_CODE + ":" + BuildConfig.MODULE_BUILD, 64);
        HookRuntimeStore.RuntimeVersion current = HookRuntimeStore.runtimeVersion(context);
        assertTrue(current.matchesInstalled());
        assertEquals(ConnectionReport.UNKNOWN, current.capabilities);
        AtomicStoreFiles.writeText(file, "8:" + BuildConfig.VERSION_CODE, 64);
        assertFalse(HookRuntimeStore.runtimeVersion(context).matchesInstalled());
    }

    private static String diagnostics() throws Exception {
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            drain();
            View about = findAbout(task.get().getWindow().getDecorView());
            assertNotNull(about);
            assertTrue(about.performClick());
            shadowOf(Looper.getMainLooper()).idle();
            AlertDialog dialog = (AlertDialog) ShadowDialog.getLatestDialog();
            TextView description = dialog.findViewById(android.R.id.message);
            return description.getText().toString();
        }
    }

    private static View findAbout(View view) {
        if ("连接与关于".equals(view.getContentDescription())) return view;
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) {
                View child = findAbout(group.getChildAt(i));
                if (child != null) return child;
            }
        }
        return null;
    }

    private static void drain() throws Exception {
        CountDownLatch drained = new CountDownLatch(1);
        StoreTasks.execute(drained::countDown);
        assertTrue(drained.await(5, TimeUnit.SECONDS));
        shadowOf(Looper.getMainLooper()).idle();
    }
}
