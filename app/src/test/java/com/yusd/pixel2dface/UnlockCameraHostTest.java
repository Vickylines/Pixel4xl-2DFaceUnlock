package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35})
public final class UnlockCameraHostTest {
    private static final String TOKEN = "host-power-regression-token-000001";
    private ActivityController<HostActivity> controller;
    private HostActivity activity;
    private UnlockCameraHost host;
    private int cancellations;

    @Before public void createHost() {
        controller = Robolectric.buildActivity(HostActivity.class).setup();
        activity = controller.get();
        host = new UnlockCameraHost(activity, TOKEN, () -> {
            cancellations++;
            host.close();
            activity.finish();
        });
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(
                "android.permission.STATUS_BAR_SERVICE");
    }

    @After public void closeHost() {
        host.close();
        controller.close();
    }

    @Test public void preparationAndAttachNeverKeepAwakeOrWakeTheScreen() {
        activity.setTurnScreenOn(true);
        activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        host.prepareWindow();
        assertNoWakeRequest();
        assertTrue(shadowOf(activity).getShowWhenLocked());
        host.attach();
        assertNoWakeRequest();
    }

    @Test public void screenOffCancelsBeforeModelInitializationFinishes() {
        host.prepareWindow();
        signal(new Intent(Intent.ACTION_SCREEN_OFF));
        assertEquals(1, cancellations);
        assertTrue(activity.isFinishing());
        assertFalse(shadowOf(activity).getShowWhenLocked());
        // A late model callback must not reattach or publish readiness after cancellation.
        host.attach();
        shadowOf(Looper.getMainLooper()).idle();
        assertNoWakeRequest();
        assertTrue(shadowOf(RuntimeEnvironment.getApplication()).getBroadcastIntents().stream()
                .noneMatch(intent -> Constants.ACTION_CAMERA_HOST_READY.equals(intent.getAction())));
    }

    @Test public void earlyCancellationIsBoundToTheCurrentSession() {
        host.prepareWindow();
        signal(new Intent(Constants.ACTION_CANCEL_CAPTURE)
                .putExtra(Constants.EXTRA_SESSION_TOKEN, "previous-session"));
        assertEquals(0, cancellations);
        signal(new Intent(Constants.ACTION_CANCEL_CAPTURE)
                .putExtra(Constants.EXTRA_SESSION_TOKEN, TOKEN));
        assertEquals(1, cancellations);
        assertTrue(activity.isFinishing());
    }

    @Test public void screenOffAfterAttachReleasesTheHostOnlyOnce() {
        host.attach();
        signal(new Intent(Intent.ACTION_SCREEN_OFF));
        signal(new Intent(Intent.ACTION_SCREEN_OFF));
        assertEquals(1, cancellations);
        assertFalse(shadowOf(activity).getShowWhenLocked());
    }

    @Test public void rejectedSecondListenerReleasesTheFirstAndCancelsCapture() {
        activity.rejectCancel = true;
        host.prepareWindow();
        host.attach();
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(1, cancellations);
        assertEquals(1, activity.unregisterCalls);
        assertEquals(1, activity.finishedSignals);
        assertTrue(activity.isFinishing());
        assertFalse(shadowOf(activity).getShowWhenLocked());
        assertNoWakeRequest();
    }

    @Test public void alreadyDetachedListenerDoesNotPreventClosingTheOtherOne() {
        host.prepareWindow();
        activity.alreadyRemoved = true;
        host.close();
        host.close();
        assertEquals(2, activity.unregisterCalls);
        assertEquals(1, activity.finishedSignals);
        assertFalse(shadowOf(activity).getShowWhenLocked());
        signal(new Intent(Constants.ACTION_CANCEL_CAPTURE)
                .putExtra(Constants.EXTRA_SESSION_TOKEN, TOKEN));
        assertEquals(0, cancellations);
    }

    @Test public void policyDeniedFinishSignalDoesNotCrashOrKeepTheWindow() {
        host.prepareWindow();
        activity.rejectSignal = true;
        host.close();
        host.close();
        assertEquals(2, activity.unregisterCalls);
        assertEquals(1, activity.finishedSignals);
        assertFalse(shadowOf(activity).getShowWhenLocked());
        assertNoWakeRequest();
    }

    public static final class HostActivity extends Activity {
        boolean rejectCancel, alreadyRemoved, rejectSignal;
        int unregisterCalls, finishedSignals;

        @Override public Intent registerReceiver(BroadcastReceiver listener, IntentFilter filter,
                String permission, Handler handler, int flags) {
            if (rejectCancel && filter.hasAction(Constants.ACTION_CANCEL_CAPTURE))
                throw new SecurityException("listener not available");
            return super.registerReceiver(listener, filter, permission, handler, flags);
        }

        @Override public void unregisterReceiver(BroadcastReceiver receiver) {
            unregisterCalls++;
            super.unregisterReceiver(receiver);
            if (alreadyRemoved && unregisterCalls == 1)
                throw new IllegalArgumentException("listener already gone");
        }

        @Override public void sendBroadcast(Intent intent) {
            if (Constants.ACTION_CAMERA_HOST_FINISHED.equals(intent.getAction())) {
                finishedSignals++;
                if (rejectSignal) throw new SecurityException("policy denied");
            }
            super.sendBroadcast(intent);
        }
    }

    private void assertNoWakeRequest() {
        assertFalse(shadowOf(activity).getTurnScreenOn());
        assertEquals(0, activity.getWindow().getAttributes().flags
                & (WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON));
    }

    private void signal(Intent intent) {
        activity.sendBroadcast(intent);
        shadowOf(Looper.getMainLooper()).idle();
    }
}
