package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.animation.PathInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.core.view.ViewCompat;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.button.MaterialButtonToggleGroup;
import com.google.android.material.card.MaterialCardView;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import java.util.function.IntConsumer;

/** App-only chooser; the live surface uses the renderer injected into the native keyguard. */
final class AnimationGallery {
    private AnimationGallery() { }

    static MaterialAlertDialogBuilder chooser(Context context, int selected, IntConsumer onSelect) {
        ScrollView scroll = new ScrollView(context);
        LinearLayout content = Ui.column(context);
        Configuration config = context.getResources().getConfiguration();
        boolean split = shortLandscape(config);
        boolean shortWindow = config.screenHeightDp < 760;
        boolean compact = shortWindow && config.fontScale <= 1.1f;
        // A short landscape window has space for two columns of names beside
        // the live preview. A single column would hide the selected fourth style.
        boolean textGrid = split && config.screenWidthDp >= 620 && config.fontScale <= 1.1f;
        boolean list = useCompactControls(config) && !textGrid;
        int inset = split ? 0 : Ui.dp(context, shortWindow ? 16 : 20);
        content.setPadding(inset, 0, inset, Ui.dp(context, compact ? 3 : 8));
        scroll.addView(content);
        Preview preview = new Preview(context, selected);
        MaterialButtonToggleGroup states = stateControls(context, preview, compact || split);
        MaterialAlertDialogBuilder dialog = galleryDialog(context, config);
        if (split) {
            LinearLayout stage = Ui.column(context);
            stage.addView(preview, new LinearLayout.LayoutParams(-1, Ui.dp(context, 88)));
            stage.addView(states, Ui.space(context, 4, 0));
            LinearLayout panels = sideBySide(context, stage, scroll);
            ViewCompat.setAccessibilityPaneTitle(panels, "锁屏动画");
            dialog.setView(panels);
        } else {
            content.addView(preview, new LinearLayout.LayoutParams(-1, Ui.dp(context, shortWindow ? 92 : 120)));
            content.addView(states, Ui.space(context, shortWindow ? 6 : 12, shortWindow ? 7 : 18));
            dialog.setTitle("锁屏动画").setView(scroll);
        }
        MaterialCardView[] cards = new MaterialCardView[AnimationStyle.COUNT];
        TextView[] labels = new TextView[AnimationStyle.COUNT];
        int[] pending = {AnimationStyle.positionOf(selected)};
        int columns = list ? 1 : 2;
        for (int rowStart = 0; rowStart < AnimationStyle.COUNT; rowStart += columns) {
            LinearLayout line = new LinearLayout(context);
            int cells = Math.min(columns, AnimationStyle.COUNT - rowStart);
            for (int column = 0; column < cells; column++) {
                int position = rowStart + column;
                int style = AnimationStyle.at(position);
                MaterialCardView card = new MaterialCardView(context);
                cards[position] = card;
                card.setCheckable(true);
                card.setClickable(true);
                card.setFocusable(true);
                card.setContentDescription(AnimationStyle.name(style));
                card.setRadius(Ui.dp(context, 16));
                card.setCardElevation(0);
                card.setCheckedIconSize(Ui.dp(context, textGrid ? 13 : 16));
                card.setCheckedIconMargin(Ui.dp(context, textGrid ? 3 : 5));
                LinearLayout tile = Ui.column(context);
                int vertical = Ui.dp(context, list ? 8 : compact ? 4 : 10);
                int edge = Ui.dp(context, textGrid ? 3 : 8);
                tile.setPaddingRelative(edge, vertical, list ? Ui.dp(context, 24) : edge, vertical);
                if (list) tile.setOrientation(LinearLayout.HORIZONTAL);
                tile.setGravity(textGrid ? Gravity.CENTER
                        : list ? Gravity.CENTER_VERTICAL : Gravity.CENTER_HORIZONTAL);
                tile.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                if (split) {
                    tile.setMinimumHeight(Ui.dp(context, textGrid ? 60 : 48));
                } else {
                    ImageView picture = new ImageView(context);
                    picture.setBackground(Ui.rounded(context, R.color.capture_background, 12));
                    picture.setImageDrawable(thumbnail(context, style));
                    picture.setScaleType(ImageView.ScaleType.FIT_CENTER);
                    tile.addView(picture, new LinearLayout.LayoutParams(list ? Ui.dp(context, 64) : -1,
                            Ui.dp(context, compact ? 32 : 44)));
                }
                TextView label = Ui.text(context, AnimationStyle.name(style), 16, R.color.ink);
                labels[position] = label;
                if (list) {
                    LinearLayout.LayoutParams name = new LinearLayout.LayoutParams(0, -2, 1);
                    name.setMarginStart(Ui.dp(context, split ? 4 : 12));
                    tile.addView(label, name);
                } else {
                    label.setGravity(Gravity.CENTER);
                    tile.addView(label, Ui.space(context, textGrid ? 2 : compact ? 1 : 6, 0));
                }
                card.addView(tile, new FrameLayout.LayoutParams(-1, -2));
                updateSelection(context, card, label, position == pending[0]);
                card.setOnClickListener(view -> {
                    if (pending[0] == position) {
                        preview.state(UnlockFaceAnimationView.SEARCHING);
                    } else {
                        updateSelection(context, cards[pending[0]], labels[pending[0]], false);
                        pending[0] = position;
                        updateSelection(context, card, label, true);
                        preview.choose(style);
                    }
                    states.check(states.getChildAt(0).getId());
                    if (!split) scroll.smoothScrollTo(0, 0);
                });
                LinearLayout.LayoutParams cell = new LinearLayout.LayoutParams(0, -1, 1);
                if (column < cells - 1) cell.setMarginEnd(Ui.dp(context, 8));
                line.addView(card, cell);
            }
            content.addView(line, Ui.space(context, 0, compact ? 5 : 10));
        }
        if (split && list) {
            MaterialCardView current = cards[pending[0]];
            scroll.post(() -> current.requestRectangleOnScreen(
                    new android.graphics.Rect(0, 0, current.getWidth(), current.getHeight()), true));
        }
        return dialog.setNegativeButton("取消", null)
                .setPositiveButton("使用", (ignored, which) -> onSelect.accept(AnimationStyle.at(pending[0])));
    }

    private static void updateSelection(Context context, MaterialCardView card, TextView label, boolean selected) {
        card.setChecked(selected);
        card.setStrokeWidth(Ui.dp(context, selected ? 2 : 1));
        card.setStrokeColor(context.getColor(selected ? R.color.accent : R.color.outline));
        card.setCardBackgroundColor(context.getColor(selected ? R.color.accent_surface : R.color.surface));
        label.setTextColor(context.getColor(selected ? R.color.on_accent_surface : R.color.ink));
    }

    static MaterialAlertDialogBuilder preview(Context context, int style) {
        LinearLayout content = Ui.column(context);
        Configuration config = context.getResources().getConfiguration();
        Preview stage = new Preview(context, style);
        if (shortLandscape(config)) {
            TextView name = Ui.heading(context, AnimationStyle.name(style), 20);
            name.setGravity(Gravity.CENTER);
            content.addView(name, Ui.space(context, 0, 8));
            content.addView(stateControls(context, stage, true), Ui.space(context, 0, 0));
            stage.setMinimumHeight(Ui.dp(context, 104));
            return galleryDialog(context, config).setView(sideBySide(context, stage, content))
                    .setPositiveButton("完成", null);
        }
        boolean compact = config.screenHeightDp < 680;
        int inset = Ui.dp(context, config.screenWidthDp < 360 ? 16 : 24);
        content.setPadding(inset, 0, inset, Ui.dp(context, 12));
        content.addView(stage, new LinearLayout.LayoutParams(-1, Ui.dp(context, compact ? 116 : 152)));
        content.addView(stateControls(context, stage, compact), Ui.space(context, 16, 0));
        ScrollView scroll = new ScrollView(context);
        scroll.addView(content);
        return galleryDialog(context, config).setTitle(AnimationStyle.name(style))
                .setView(scroll).setPositiveButton("完成", null);
    }

    private static boolean shortLandscape(Configuration config) {
        return config.screenHeightDp < 420 && config.screenWidthDp > config.screenHeightDp;
    }

    private static LinearLayout sideBySide(Context context, View start, View end) {
        LinearLayout panels = new LinearLayout(context);
        panels.setGravity(Gravity.CENTER_VERTICAL);
        int inset = Ui.dp(context, 12);
        panels.setPadding(inset, Ui.dp(context, 8), inset, 0);
        LinearLayout.LayoutParams left = new LinearLayout.LayoutParams(0, -2, 1);
        left.setMarginEnd(inset);
        panels.addView(start, left);
        panels.addView(end, new LinearLayout.LayoutParams(0, -2, 1));
        return panels;
    }

    private static MaterialAlertDialogBuilder galleryDialog(Context context, Configuration config) {
        MaterialAlertDialogBuilder builder = new MaterialAlertDialogBuilder(context);
        // Material's tall portrait margins otherwise hide the second row on short screens.
        if (config.screenHeightDp < 760) {
            int inset = Ui.dp(context, shortLandscape(config) ? 4 : 20);
            builder.setBackgroundInsetTop(inset).setBackgroundInsetBottom(inset);
        }
        return builder;
    }

    private static boolean useCompactControls(Configuration config) {
        return shortLandscape(config) || config.fontScale > 1.3f
                || (config.screenWidthDp < 360 && config.fontScale > 1.1f);
    }

    private static MaterialButtonToggleGroup stateControls(Context context, Preview preview, boolean compact) {
        MaterialButtonToggleGroup states = new MaterialButtonToggleGroup(context);
        states.setSingleSelection(true);
        states.setSelectionRequired(true);
        // Keep the whole preview visible when large labels would force three rows.
        boolean icons = useCompactControls(context.getResources().getConfiguration());
        String[] labels = {"识别中", "成功", "失败"};
        int[] symbols = {R.drawable.ic_scan, R.drawable.ic_confirm, R.drawable.ic_reject};
        for (int state = 0; state < labels.length; state++) {
            int target = state;
            MaterialButton button = Ui.button(context, icons ? "" : labels[state], false);
            if (icons) {
                button.setIconResource(symbols[state]);
                button.setIconGravity(MaterialButton.ICON_GRAVITY_TEXT_START);
                button.setIconSize(Ui.dp(context, 24));
                button.setIconPadding(0);
                button.setContentDescription(labels[state]);
                button.setTooltipText(labels[state]);
            }
            if (compact) button.setMinHeight(Ui.dp(context, 48));
            int vertical = Ui.dp(context, compact ? 6 : 10);
            button.setPaddingRelative(Ui.dp(context, 8), vertical, Ui.dp(context, 8), vertical);
            states.addView(button, new LinearLayout.LayoutParams(0, -2, 1));
            button.setOnClickListener(view -> {
                preview.state(target);
                preview.requestRectangleOnScreen(
                        new android.graphics.Rect(0, 0, preview.getWidth(), preview.getHeight()));
            });
            if (state == 0) states.check(button.getId());
        }
        preview.onRetry = () -> states.check(states.getChildAt(0).getId());
        return states;
    }

    private static BitmapDrawable thumbnail(Context context, int style) {
        UnlockFaceAnimationView view = new UnlockFaceAnimationView(context, style);
        int width = Ui.dp(context, 176), height = Ui.dp(context, 88);
        view.layout(0, 0, width, height);
        Bitmap bitmap = Bitmap.createBitmap(Ui.dp(context, 104), Ui.dp(context, 52), Bitmap.Config.ARGB_8888);
        bitmap.setDensity(context.getResources().getDisplayMetrics().densityDpi);
        Canvas canvas = new Canvas(bitmap);
        canvas.scale(bitmap.getWidth() / (float) width, bitmap.getHeight() / (float) height);
        view.drawThumbnail(canvas);
        return new BitmapDrawable(context.getResources(), bitmap);
    }

    private static final class Preview extends FrameLayout {
        private UnlockFaceAnimationView active, outgoing;
        private RetrySwipeTarget retryTarget;
        private final Runnable showRetry = this::showRetryTarget;
        private Runnable onRetry;
        private int style, state;
        Preview(Context context, int style) {
            super(context);
            setBackground(Ui.rounded(context, R.color.capture_background, 22));
            this.style = style;
            replace();
        }
        void choose(int chosen) {
            style = chosen;
            state = 0;
            replace();
        }
        void state(int target) {
            if (retryTarget != null && target != UnlockFaceAnimationView.FAILURE) {
                // Picking a new result while the hint is visible is also a retry.
                // Keep its current surface, exactly as for a swipe.
                resumeSearch();
            } else if (state != 0 || target == 0) {
                // Replay on the current surface. Crossfading a second copy of
                // the same glyph leaves a stationary ghost behind the new scan.
                clearRetryTarget();
                active.restartSearching();
            }
            state = target;
            // Only deliberate result previews play a haptic. The live overlay
            // gets its single result signal from the session coordinator.
            if (target != 0) ResultHaptics.play(this, target == 1);
            if (target == 1) active.showSuccess();
            else if (target == 2) {
                active.showFailure(true);
                postDelayed(showRetry, active.motionDelay(FocusFailure.RETRY_READY_MS));
            }
            active.setContentDescription(target == 0 ? "识别中" : target == 1 ? "识别成功" : "识别失败");
        }
        private void showRetryTarget() {
            if (state != UnlockFaceAnimationView.FAILURE || !isAttachedToWindow() || retryTarget != null) return;
            retryTarget = new RetrySwipeTarget(active, () -> {
                resumeSearch();
                if (onRetry != null) onRetry.run();
            });
            retryTarget.place(this);
        }

        @Override protected void onDetachedFromWindow() {
            removeCallbacks(showRetry);
            super.onDetachedFromWindow();
        }

        private void resumeSearch() {
            state = UnlockFaceAnimationView.SEARCHING;
            active.retrySearching(false);
            clearRetryTarget();
        }

        private void clearRetryTarget() {
            removeCallbacks(showRetry);
            RetrySwipeTarget old = retryTarget;
            retryTarget = null;
            if (old != null) removeView(old);
        }
        @Override protected void onLayout(boolean changed,int l,int t,int r,int b) {
            super.onLayout(changed,l,t,r,b);
            if (retryTarget != null) retryTarget.place(this);
        }
        private void replace() {
            clearRetryTarget();
            if (outgoing != null) {
                outgoing.animate().cancel();
                removeView(outgoing);
            }
            outgoing = active;
            active = new UnlockFaceAnimationView(getContext(), style);
            active.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            addView(active, new FrameLayout.LayoutParams(Ui.dp(getContext(), 176), Ui.dp(getContext(), 88), Gravity.CENTER));
            if (outgoing != null) {
                UnlockFaceAnimationView old = outgoing;
                old.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                old.animate().cancel();
                old.animate().alpha(0).setDuration(ValueAnimator.areAnimatorsEnabled() ? 160 : 0)
                        .setInterpolator(new PathInterpolator(.23f, 1f, .32f, 1f))
                        .withEndAction(() -> { removeView(old); if (outgoing == old) outgoing = null; }).start();
            }
        }
    }
}
