package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.Dialog;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.card.MaterialCardView;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowDialog;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35}, shadows = AtomicFileHostShadow.class)
public final class GalleryLifecycleTest {
    @Test public void chooserIsOwnedBySettings() throws Exception { check("animationStyleButton"); }
    @Test public void previewIsOwnedBySettings() throws Exception { check("previewButton"); }

    @Test public void replayReusesOneRendererAndCancelsPendingRetryHint() {
        try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
            Dialog dialog = AnimationGallery.preview(task.get(), AnimationStyle.ISLAND).show();
            ViewGroup root = (ViewGroup) dialog.getWindow().getDecorView();
            UnlockFaceAnimationView surface = findSurface(root);
            assertNotNull(surface);
            ViewGroup stage = (ViewGroup) surface.getParent();
            for (String caption : new String[]{"失败", "成功", "识别中", "失败", "识别中"}) {
                java.util.ArrayList<View> buttons = new java.util.ArrayList<>();
                root.findViewsWithText(buttons, caption, View.FIND_VIEWS_WITH_TEXT
                        | View.FIND_VIEWS_WITH_CONTENT_DESCRIPTION);
                View button = buttons.stream().filter(v -> v instanceof MaterialButton).findFirst().get();
                assertTrue(button.performClick());
                assertSame(surface, findSurface(root));
                assertEquals(1, stage.getChildCount());
            }
            shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS);
            assertTrue(surface.isSearching());
            assertEquals(1, stage.getChildCount());
            dialog.dismiss();
        }
    }

    private static UnlockFaceAnimationView findSurface(View view) {
        if (view instanceof UnlockFaceAnimationView surface) return surface;
        if (view instanceof ViewGroup group) for (int i = 0; i < group.getChildCount(); i++) {
            UnlockFaceAnimationView child = findSurface(group.getChildAt(i));
            if (child != null) return child;
        }
        return null;
    }

    @Test public void chooserKeepsReadableLabelsAndAccessibleActionsAtBothSizes() {
        for (float scale : new float[]{1f, 2f}) {
            RuntimeEnvironment.setFontScale(scale);
            try (ActivityController<MainActivity> task = Robolectric.buildActivity(MainActivity.class).setup()) {
                Dialog dialog = AnimationGallery.chooser(task.get(), AnimationStyle.FACE, style -> {}).show();
                int[] counts = new int[2];
                inspect(dialog.getWindow().getDecorView(), counts);
                assertArrayEquals(new int[]{AnimationStyle.COUNT, 3}, counts);
                dialog.dismiss();
            } finally {
                RuntimeEnvironment.setFontScale(1f);
            }
        }
    }

    private static void inspect(View view, int[] counts) {
        if (view instanceof MaterialCardView) {
            counts[0]++;
            assertNotNull(view.getContentDescription());
        }
        if (view instanceof TextView text && text.getText().length() > 0) {
            assertTrue(text.getText().toString(), text.getTextSize() >= Ui.dp(view.getContext(), 16) - .5f);
        }
        if (view instanceof MaterialButton button) {
            CharSequence label = button.getText().length() == 0
                    ? button.getContentDescription() : button.getText();
            if ("识别中".equals(label) || "成功".equals(label) || "失败".equals(label)) {
                counts[1]++;
                assertTrue(button.isClickable());
                assertTrue(button.getMinHeight() >= Ui.dp(view.getContext(), 48));
            }
        }
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) inspect(group.getChildAt(i), counts);
        }
    }

    private static void check(String buttonName) throws Exception {
        try (ActivityController<MainActivity> controller = Robolectric.buildActivity(MainActivity.class).setup()) {
            CountDownLatch drained = new CountDownLatch(1);
            StoreTasks.execute(drained::countDown);
            assertTrue(drained.await(5, TimeUnit.SECONDS));
            shadowOf(Looper.getMainLooper()).idle();
            View open = ReflectionHelpers.getField(controller.get(), buttonName);
            assertTrue(open.isEnabled());
            assertTrue(open.performClick());
            Dialog shown = ShadowDialog.getLatestDialog();
            assertTrue(shown.isShowing());
            controller.pause().stop().destroy();
            shadowOf(Looper.getMainLooper()).idle();
            assertFalse("dialog still showing after owner destroyed", shown.isShowing());
        }
    }
}
