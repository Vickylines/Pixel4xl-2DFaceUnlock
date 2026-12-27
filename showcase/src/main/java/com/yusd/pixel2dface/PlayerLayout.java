package com.yusd.pixel2dface;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.view.Gravity;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;

/** Keep the stage and timeline together while the list of styles scrolls. */
@SuppressLint("ViewConstructor")
final class PlayerLayout extends FrameLayout {
    final boolean split;
    final ScrollView viewport;
    final LinearLayout player, controls;
    private final int maxWidth, maxHeight;
    private final LayoutParams bounds = new LayoutParams(-1, -1, Gravity.CENTER);

    PlayerLayout(Context context, DemoUi ui) {
        super(context);
        Configuration config = getResources().getConfiguration();
        split = config.screenWidthDp >= 720 && config.orientation == Configuration.ORIENTATION_LANDSCAPE
                && config.fontScale <= 1.3f;
        maxWidth = ui.dp(split ? 1200 : 640);
        maxHeight = ui.dp(split ? 596 : 960);
        setBackgroundColor(DemoUi.INK);
        if (Build.VERSION.SDK_INT >= 30) {
            setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets padding = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(padding.left, padding.top, padding.right, padding.bottom);
                return insets;
            });
        }
        LinearLayout columns = ui.row(false);
        addView(columns, bounds);
        int edge = ui.dp(split ? 12 : 18);
        player = ui.row(true);
        player.setPadding(ui.dp(20), edge, ui.dp(split ? 10 : 20), edge);
        viewport = column(columns, player);
        if (split) {
            controls = ui.row(true);
            controls.setPadding(ui.dp(10), edge, ui.dp(20), edge);
            controls.setGravity(Gravity.CENTER_VERTICAL);
            column(columns, controls);
        } else {
            controls = player;
        }
    }

    private ScrollView column(LinearLayout columns, LinearLayout body) {
        ScrollView page = new ScrollView(getContext());
        page.setFillViewport(true);
        page.addView(body);
        columns.addView(page, new LinearLayout.LayoutParams(0, -1, 1));
        return page;
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int width = MeasureSpec.getSize(widthSpec) - getPaddingLeft() - getPaddingRight();
        int height = MeasureSpec.getSize(heightSpec) - getPaddingTop() - getPaddingBottom();
        bounds.width = Math.min(maxWidth, width);
        bounds.height = Math.min(maxHeight, height);
        super.onMeasure(widthSpec, heightSpec);
    }
}
