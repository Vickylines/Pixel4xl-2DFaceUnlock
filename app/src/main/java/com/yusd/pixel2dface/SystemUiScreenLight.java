package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.os.Handler;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.animation.PathInterpolator;

/** Temporary, untouchable light on the real keyguard; it owns no authentication state. */
final class SystemUiScreenLight {
    private final Handler main;
    private ViewGroup container;
    private View windowRoot;
    private EdgeLight light;
    private float previousBrightness, appliedBrightness;
    private boolean brightnessChanged;
    private long expiresAt;
    private final Runnable expiry = this::remove;

    SystemUiScreenLight(Handler main) { this.main = main; }

    void show(ViewGroup target, long deadline) {
        long now = SystemClock.elapsedRealtime();
        if (deadline <= now) {
            remove();
            return;
        }
        if (container == target) {
            if (now >= expiresAt) {
                remove();
                return;
            }
            if (deadline < expiresAt) scheduleExpiry(deadline);
            light.layout(0, 0, target.getWidth(), target.getHeight());
            return;
        }
        remove();
        light = new EdgeLight(target.getContext());
        light.setClickable(false);
        light.setFocusable(false);
        light.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        light.setAlpha(ValueAnimator.areAnimatorsEnabled() ? 0f : 1f);
        try {
            target.getOverlay().add(light);
        } catch (RuntimeException unavailable) {
            light = null;
            android.util.Log.w("Pixel2DFace", "Window does not accept screen fill");
            return;
        }
        container = target;
        scheduleExpiry(deadline);
        light.layout(0, 0, target.getWidth(), target.getHeight());
        windowRoot = target.getRootView();
        if (windowRoot.getLayoutParams() instanceof WindowManager.LayoutParams attributes) {
            try {
                previousBrightness = attributes.screenBrightness;
                float userBrightness = Settings.System.getInt(target.getContext().getContentResolver(),
                        Settings.System.SCREEN_BRIGHTNESS, 64) / 255f;
                appliedBrightness = Math.max(previousBrightness, Math.max(.24f, Math.min(1f, userBrightness)));
                if (Float.compare(previousBrightness, appliedBrightness) != 0) {
                    attributes.screenBrightness = appliedBrightness;
                    brightnessChanged = true;
                    target.getContext().getSystemService(WindowManager.class).updateViewLayout(windowRoot, attributes);
                }
            } catch (RuntimeException unavailable) {
                // Some ROMs only allow the overlay. Do not leave a rejected brightness
                // override in the LayoutParams used by the next normal window update.
                if (brightnessChanged && Float.compare(attributes.screenBrightness, appliedBrightness) == 0)
                    attributes.screenBrightness = previousBrightness;
                brightnessChanged = false;
                android.util.Log.w("Pixel2DFace", "Window brightness override unavailable");
            }
        }
        if (ValueAnimator.areAnimatorsEnabled()) {
            light.animate().alpha(1f).setDuration(180L)
                    .setInterpolator(new PathInterpolator(.23f, 1f, .32f, 1f)).start();
        }
        android.util.Log.i("Pixel2DFace", "Low-light screen fill started");
    }

    private void scheduleExpiry(long deadline) {
        expiresAt = deadline;
        main.removeCallbacks(expiry);
        main.postDelayed(expiry, Math.max(0, deadline - SystemClock.elapsedRealtime()));
    }

    void remove() {
        main.removeCallbacks(expiry);
        if (container == null) return;
        try {
            light.animate().cancel();
            container.getOverlay().remove(light);
        } catch (RuntimeException unavailable) {
            light.setVisibility(View.GONE);
            android.util.Log.w("Pixel2DFace", "Window does not accept screen fill removal");
        }
        try {
            if (brightnessChanged && windowRoot.getLayoutParams() instanceof WindowManager.LayoutParams attributes
                    && Float.compare(attributes.screenBrightness, appliedBrightness) == 0) {
                // Do not overwrite a newer brightness decision made by SystemUI itself.
                attributes.screenBrightness = previousBrightness;
                if (windowRoot.isAttachedToWindow()) container.getContext()
                        .getSystemService(WindowManager.class).updateViewLayout(windowRoot, attributes);
            }
        } catch (RuntimeException failure) {
            android.util.Log.w("Pixel2DFace", "Unable to restore screen light window");
        } finally {
            container = null;
            windowRoot = null;
            light = null;
            brightnessChanged = false;
            expiresAt = 0;
            android.util.Log.i("Pixel2DFace", "Low-light screen fill removed");
        }
    }

    /** Four soft edges keep the clock, face animation and credential controls readable. */
    private static final class EdgeLight extends View {
        private static final int WARM = 0xfffff0dd;
        private final Paint paint = new Paint();
        private final Shader[] gradients = new Shader[4];
        private float edge;

        EdgeLight(Context context) { super(context); }

        @Override protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
            edge = Math.min(width * .15f, 72f * getResources().getDisplayMetrics().density);
            gradients[0] = new LinearGradient(0, 0, edge, 0, WARM, Color.TRANSPARENT, Shader.TileMode.CLAMP);
            gradients[1] = new LinearGradient(width, 0, width - edge, 0, WARM, Color.TRANSPARENT, Shader.TileMode.CLAMP);
            gradients[2] = new LinearGradient(0, 0, 0, edge, WARM, Color.TRANSPARENT, Shader.TileMode.CLAMP);
            gradients[3] = new LinearGradient(0, height, 0, height - edge, WARM, Color.TRANSPARENT, Shader.TileMode.CLAMP);
        }

        @Override protected void onDraw(Canvas canvas) {
            paint.setShader(gradients[0]); canvas.drawRect(0, 0, edge, getHeight(), paint);
            paint.setShader(gradients[1]); canvas.drawRect(getWidth() - edge, 0, getWidth(), getHeight(), paint);
            paint.setShader(gradients[2]); canvas.drawRect(0, 0, getWidth(), edge, paint);
            paint.setShader(gradients[3]); canvas.drawRect(0, getHeight() - edge, getWidth(), getHeight(), paint);
        }
    }
}
