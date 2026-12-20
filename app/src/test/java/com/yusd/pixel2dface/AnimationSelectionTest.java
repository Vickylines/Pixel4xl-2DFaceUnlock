package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.widget.FrameLayout;
import java.time.Duration;
import java.util.Properties;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowBinder;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35}, shadows = AtomicFileHostShadow.class)
public final class AnimationSelectionTest {
    private ActivityController<Activity> activity;
    private FrameLayout keyguard;
    private SystemUiFeedback feedback;
    private ConfigProvider provider;
    private Context context;

    @Before public void setUp() {
        activity = Robolectric.buildActivity(Activity.class).setup().visible();
        context = activity.get();
        Settings.Global.putInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 3);
        keyguard = root();
        feedback = new SystemUiFeedback(new Handler(Looper.getMainLooper()));
        ShadowBinder.setCallingUid(context.getApplicationInfo().uid);
        provider = Robolectric.buildContentProvider(ConfigProvider.class).create().get();
    }
    @After public void tearDown() {
        feedback.remove();
        activity.pause().stop().destroy();
    }
    private FrameLayout root() {
        FrameLayout view = new FrameLayout(context);
        activity.get().setContentView(view);
        view.layout(0, 0, 1080, 2280);
        return view;
    }
    private UnlockFaceAnimationView shown() {
        return ReflectionHelpers.getField(feedback, "animation");
    }
    private int style() { return ReflectionHelpers.getField(shown(), "visualStyle"); }

    @Test public void everySavedStyleIsTheFirstFrameOfTheNextWake() {
        assertTrue(TemplateStore.saveIdentityModel(context,
                new EmbeddingIdentity(EmbeddingIdentityTest.vector(0), .22f)));
        feedback.captureRoot(keyguard);
        for (int position = 0; position < AnimationStyle.COUNT; position++) {
            int style = AnimationStyle.at(position);
            assertTrue(TemplateStore.trySetAnimationStyle(context, style));
            Bundle state = provider.call("prepare_unlock", "synthetic-animation-session-00000" + style, null);
            assertTrue(state.getBoolean("ok"));
            feedback.scanning(state.getInt("animation_style"));
            assertNotNull(shown().getParent());
            assertTrue(shown().isAttachedToWindow());
            // Native UiReviewInstrumentation checks frame advancement and ticker shutdown;
            // Robolectric's synthetic window remains GONE even with an attached root.
            assertEquals(style, style());
            // It lives above the native child/elevation ordering, not inside that ordering.
            assertEquals(0, keyguard.getChildCount());
            assertNotSame(keyguard, shown().getParent());
        }
    }
    @Test public void storedRemovedStylesReturnToFaceRing() {
        feedback.captureRoot(keyguard);
        for (int removed : new int[]{2, 3, 4}) {
            assertTrue(AtomicStoreFiles.locked(context, false, directory -> {
                Properties stored = AtomicStoreFiles.readProperties(context, directory);
                stored.setProperty("animation_style", Integer.toString(removed));
                AtomicStoreFiles.writeProperties(directory, stored);
                return true;
            }));
            Bundle state = provider.call("state", null, null);
            assertEquals(AnimationStyle.FACE, state.getInt("animation_style", -1));
            feedback.scanning(state.getInt("animation_style"));
            assertEquals(AnimationStyle.FACE, style());
        }
    }
    @Test public void wakeBeforeRootInflationIsReplayedWhenTheRootArrives() {
        feedback.scanning(AnimationStyle.FOCUS);
        assertNull(shown());
        feedback.captureRoot(keyguard);
        assertEquals(AnimationStyle.FOCUS, style());
    }
    @Test public void sleepCancelsAnAnimationWaitingForTheRoot() {
        feedback.scanning(AnimationStyle.FOCUS);
        feedback.remove();
        feedback.captureRoot(keyguard);
        assertNull(shown());
    }
    @Test public void replacedRootKeepsTheActiveStyleAndReleasesTheOldView() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.FOCUS);
        View previous = shown();
        feedback.captureRoot(root());
        assertEquals(AnimationStyle.FOCUS, style());
        assertNull(previous.getParent());
        assertTrue(shown().isAttachedToWindow());
    }
    @Test public void oldOutcomeCleanupCannotEraseANewerWake() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.FOCUS);
        feedback.failure(false,() -> {});
        feedback.scanning(AnimationStyle.ISLAND);
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(FocusMotion.FAILURE_DURATION_MS
                + FocusFailure.HINT_HOLD_MS + 300));
        assertEquals(AnimationStyle.ISLAND, style());
        assertEquals(1f, shown().getAlpha(), .01f);
    }
    @Test public void focusDoesNotInviteAnotherSwipeOverTheCredentialScreen() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.FOCUS);
        feedback.failure(true,() -> {});
        assertNull(shown());
        assertFalse(feedback.hasSwipeHint());
    }
    @Test
    @Config(instrumentedPackages = "com.yusd.pixel2dface", shadows = CredentialScreen.class)
    public void openingTheCredentialScreenDismissesATerminalFailure() {
        SystemUiSessionCoordinator coordinator = new SystemUiSessionCoordinator(new Handler(Looper.getMainLooper()));
        feedback = coordinator.feedback;
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.FOCUS);
        feedback.failure(false,null);
        CredentialScreen.showing = false;
        coordinator.bouncerStateChanged();
        assertTrue(feedback.hasSwipeHint());
        CredentialScreen.showing = true;
        coordinator.bouncerStateChanged();
        assertNull(shown());
    }
    @Test
    @Config(instrumentedPackages = "com.yusd.pixel2dface", shadows = CredentialScreen.class)
    public void committedBottomSwipeRequestsOneNewScanAndLeavesTheKeypadAvailable() {
        SystemUiSessionCoordinator coordinator = new SystemUiSessionCoordinator(new Handler(Looper.getMainLooper()));
        feedback = coordinator.feedback;
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.ISLAND);
        int[] requests = {0};
        feedback.failure(false,() -> requests[0]++);
        CredentialScreen.showing = false;
        coordinator.bouncerStateChanged();
        assertEquals(0,requests[0]);
        CredentialScreen.showing = true;
        coordinator.bouncerStateChanged();
        coordinator.bouncerStateChanged();
        assertEquals(1,requests[0]);
        assertTrue(feedback.waitingForCapture());
        assertTrue(feedback.retryOnCredentialPage());
        assertEquals(0,keyguard.getChildCount());
        feedback.scanning(AnimationStyle.ISLAND);
        assertFalse(feedback.waitingForCapture());
        assertFalse(shown().isFailure());
    }
    @Implements(value = SystemUiBouncer.class, isInAndroidSdk = false)
    public static class CredentialScreen {
        static boolean showing;
        @Implementation protected boolean isShowing() { return showing; }
    }
    @Test public void rotationRepositionsTheSameOverlay() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.FOCUS);
        View previous = shown();
        keyguard.layout(0, 0, 2280, 1080);
        assertSame(previous, shown());
        assertEquals(1140, (shown().getLeft() + shown().getRight()) / 2);
    }
    @Test public void repeatedFailureDoesNotLeaveAnOrphanRetryTarget() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.ISLAND);
        feedback.failure(false, () -> {});
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(980));
        assertEquals(1, keyguard.getChildCount());
        feedback.failure(false, () -> {});
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(980));
        assertEquals(1, keyguard.getChildCount());
        feedback.remove();
        assertEquals(0, keyguard.getChildCount());
    }

    @Test public void terminalFailureDropsTheOldRetryActionImmediately() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.FACE);
        int[] retries = {0};
        feedback.failure(false, () -> retries[0]++);
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(980));
        View target = keyguard.getChildAt(0);
        assertNotNull(target);
        feedback.failure(false, null);
        assertEquals(0, keyguard.getChildCount());
        assertTrue(shown().getContentDescription().toString().contains(FocusFailure.PASSCODE_HINT));
        assertFalse(target.performClick());
        feedback.credentialPageShown();
        assertEquals(0, retries[0]);
        assertNull(shown());
    }

    @Test public void terminalFailureCannotRegainRetryFromADuplicateCallback() {
        feedback.captureRoot(keyguard);
        feedback.scanning(AnimationStyle.PADLOCK);
        feedback.failure(false, null);
        feedback.failure(false, () -> fail("a terminal hint cannot own a swipe"));
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(980));
        assertEquals(0, keyguard.getChildCount());
        feedback.credentialPageShown();
        assertNull(shown());
    }

    @Test public void unsupportedParentFallsBackToPasscodeWithoutCrashing() {
        FrameLayout locked = new FrameLayout(context) {
            @Override public void addView(View view, int index, android.view.ViewGroup.LayoutParams params) {
                if (view instanceof RetrySwipeTarget) throw new IllegalStateException("container sealed");
                super.addView(view, index, params);
            }
        };
        activity.get().setContentView(locked);
        locked.layout(0, 0, 1080, 2280);
        feedback.captureRoot(locked);
        feedback.scanning(AnimationStyle.FOCUS);
        feedback.failure(false, () -> fail("missing touch target"));
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(980));
        assertEquals(0, locked.getChildCount());
        assertTrue(shown().getContentDescription().toString().contains(FocusFailure.PASSCODE_HINT));
        feedback.credentialPageShown();
        assertNull(shown());
    }
    @Test public void refusedRemovalCannotLeaveATappableOrAccessibleRetry() {
        FrameLayout sealed = new FrameLayout(context) {
            @Override public void removeView(View view) {
                if (view instanceof RetrySwipeTarget) throw new IllegalStateException("layout sealed");
                super.removeView(view);
            }
        };
        activity.get().setContentView(sealed);
        sealed.layout(0, 0, 1080, 2280);
        feedback.captureRoot(sealed);
        feedback.scanning(AnimationStyle.FOCUS);
        feedback.failure(false, () -> fail("retry outlived its result"));
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(980));
        View target = sealed.getChildAt(0);
        assertTrue(target.isClickable());
        feedback.remove();
        assertNull(shown());
        assertFalse(target.isClickable());
        assertFalse(target.isFocusable());
        assertFalse(target.isShown());
        assertFalse(target.performClick());
    }
    @Test public void runtimeVersionSurvivesStateReadsButNotABootOrLegacyHeartbeat() {
        Bundle runtime = new Bundle();
        runtime.putInt("module_version", BuildConfig.VERSION_CODE);
        assertTrue(provider.call("heartbeat", null, runtime).getBoolean("ok"));
        assertEquals(BuildConfig.VERSION_CODE, HookRuntimeStore.moduleVersion(context));
        provider.call("state", null, null);
        assertEquals(BuildConfig.VERSION_CODE, HookRuntimeStore.moduleVersion(context));
        Settings.Global.putInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 4);
        assertEquals(0, HookRuntimeStore.moduleVersion(context));
        provider.call("heartbeat", null, runtime);
        assertEquals(BuildConfig.VERSION_CODE, HookRuntimeStore.moduleVersion(context));
        provider.call("heartbeat", null, new Bundle());
        assertEquals(0, HookRuntimeStore.moduleVersion(context));
    }
    @Test public void malformedRuntimeVersionCannotOverwriteAValidReport() {
        Bundle runtime = new Bundle();
        runtime.putInt("module_version", BuildConfig.VERSION_CODE);
        provider.call("heartbeat", null, runtime);
        runtime.putString("module_version", "28");
        assertThrows(IllegalArgumentException.class, () -> provider.call("heartbeat", null, runtime));
        assertEquals(BuildConfig.VERSION_CODE, HookRuntimeStore.moduleVersion(context));
    }
}
