package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.app.Dialog;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowDialog;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35})
public final class ResultHapticsTest {
    private int reject() {
        return Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
    }

    @Test public void keyguardOnlyPlaysTheExplicitResultAndHonorsTheHostSetting() {
        try (ActivityController<Activity> a = Robolectric.buildActivity(Activity.class).setup().visible()) {
            int[] calls = {0};
            FrameLayout host = new FrameLayout(a.get()) {
                @Override public boolean performHapticFeedback(int effect) {
                    assertEquals(reject(), effect);
                    calls[0]++;
                    return false; // No motor or feedback disabled. Never force a second attempt.
                }
            };
            a.get().setContentView(host);
            host.layout(0,0,1080,2280);
            SystemUiFeedback feedback = new SystemUiFeedback(new Handler(Looper.getMainLooper()));
            feedback.captureRoot(host);
            feedback.scanning(AnimationStyle.ISLAND);
            assertEquals(0, calls[0]);
            feedback.resultHaptic(false);
            feedback.failure(false, () -> {});
            assertEquals(1, calls[0]);
            host.setHapticFeedbackEnabled(false);
            feedback.resultHaptic(false);
            host.setHapticFeedbackEnabled(true);
            host.setVisibility(View.GONE);
            feedback.resultHaptic(false);
            assertEquals(1, calls[0]);
            feedback.remove();
        }
    }

    @Test public void previewButtonsUseTheSameResultEffects() {
        try (ActivityController<Activity> a = Robolectric.buildActivity(Activity.class).setup().visible()) {
            AnimationGallery.preview(a.get(), AnimationStyle.ISLAND).show();
            Dialog dialog = ShadowDialog.getLatestDialog();
            View root = dialog.getWindow().getDecorView();
            View stage = (View) find(root, null).getParent();
            find(root, "失败").performClick();
            assertEquals(reject(), shadowOf(stage).lastHapticFeedbackPerformed());
            find(root, "成功").performClick();
            assertEquals(Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM
                    : HapticFeedbackConstants.KEYBOARD_TAP, shadowOf(stage).lastHapticFeedbackPerformed());
            dialog.dismiss();
        }
    }

    @Test public void tappingSearchAfterRejectionUsesTheSameViewAsSwipingTheHint() {
        try (ActivityController<Activity> a = Robolectric.buildActivity(Activity.class).setup().visible()) {
            AnimationGallery.preview(a.get(), AnimationStyle.ISLAND).show();
            Dialog dialog = ShadowDialog.getLatestDialog();
            View root = dialog.getWindow().getDecorView();
            UnlockFaceAnimationView active = (UnlockFaceAnimationView)find(root,null);
            find(root, "失败").performClick();
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(1000));
            assertTrue(active.isFailure());
            find(root, "识别中").performClick();
            assertFalse(active.isFailure());
            assertSame(active,find(root,null));
            assertEquals(1, ((ViewGroup)active.getParent()).getChildCount());
            find(root, "失败").performClick();
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(1000));
            find(root, "成功").performClick();
            assertFalse(active.isFailure());
            assertSame(active,find(root,null));
            assertEquals(1, ((ViewGroup)active.getParent()).getChildCount());
            dialog.dismiss();
        }
    }

    private static View find(View v, String label) {
        if (label == null && v instanceof UnlockFaceAnimationView) return v;
        if (label != null && v instanceof TextView && label.contentEquals(((TextView)v).getText())) return v;
        if (v instanceof ViewGroup) {
            ViewGroup group = (ViewGroup)v;
            for (int i = 0; i < group.getChildCount(); i++) {
                View match = find(group.getChildAt(i), label);
                if (match != null) return match;
            }
        }
        return null;
    }
}
