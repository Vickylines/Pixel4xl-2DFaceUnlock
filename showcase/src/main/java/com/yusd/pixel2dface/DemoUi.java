package com.yusd.pixel2dface;

import android.app.Dialog;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

final class DemoUi {
    static final int PAPER = 0xffeff3ff, MUTED = 0xffb1bcd3, ACCENT = 0xffffce7a;
    static final int PANEL = 0xff1d2535, INK = 0xff10141f;
    static final int BLUE = 0xff96c4ff, GOLD = 0xffffbe75;
    static final int[] PHASE_COLORS = {BLUE, 0xffffa8a1, 0xffccb3ff, 0xff8adfca};
    static final String[] PHASE_NAMES = {"扫描", "失败", "重试", "成功"};
    private final Context context;

    DemoUi(Context context) { this.context = context; }

    boolean compact() {
        return context.getResources().getConfiguration().screenWidthDp < 360
                || context.getResources().getConfiguration().fontScale > 1.3f;
    }

    ScrollView sheet(Dialog dialog, LinearLayout body) {
        Window window = dialog.getWindow();
        window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        window.setDimAmount(.66f);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        ScrollView scroll = new ScrollView(context);
        scroll.setBackground(shape(INK, 24, 0));
        scroll.setClipToOutline(true);
        int inset = dp(compact() ? 14 : 19);
        body.setPadding(inset, inset, inset, inset);
        scroll.addView(body);
        dialog.setContentView(scroll);
        int screen = context.getResources().getDisplayMetrics().widthPixels;
        window.setLayout(Math.min(dp(535), screen - dp(20)), WindowManager.LayoutParams.WRAP_CONTENT);
        return scroll;
    }

    Button action(String label, boolean primary) {
        Button b = button(label);
        b.setTextColor(primary ? INK : PAPER);
        b.setBackground(ripple(shape(primary ? ACCENT : PANEL, 14, 0)));
        return b;
    }

    void actionRow(LinearLayout tile) {
        tile.setFocusable(true);
        tile.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View view, android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(view, info);
                info.setClassName(Button.class.getName());
            }
        });
        for (int i = 0; i < tile.getChildCount(); i++)
            tile.getChildAt(i).setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    LinearLayout row(boolean vertical) {
        LinearLayout view = new LinearLayout(context);
        view.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        view.setGravity(Gravity.CENTER_VERTICAL);
        return view;
    }

    TextView text(String value, int size, int color, boolean bold) {
        TextView label = new TextView(context);
        label.setText(value);
        label.setTextColor(color);
        label.setTextSize(size);
        label.setLineSpacing(0,1.08f);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return label;
    }

    Button button(String label) {
        Button button = new Button(context);
        button.setText(label);
        button.setTextSize(15);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setMinWidth(dp(64));
        button.setMinimumWidth(0);
        button.setPaddingRelative(dp(9), dp(6), dp(9), dp(6));
        button.setStateListAnimator(null);
        return button;
    }
    RippleDrawable ripple(GradientDrawable background) {
        return new RippleDrawable(ColorStateList.valueOf(0x38ffffff), background, null);
    }
    GradientDrawable shape(int color, int radius, int border) {
        GradientDrawable background = new GradientDrawable();
        background.setCornerRadius(dp(radius));
        background.setColor(color);
        if (border != 0) background.setStroke(dp(1.5f),border);
        return background;
    }
    LinearLayout.LayoutParams full(int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1,-2);
        params.topMargin = dp(top);
        return params;
    }
    LinearLayout.LayoutParams cell(int col) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0,-2,1);
        if (col != 0) params.setMarginStart(dp(8));
        return params;
    }
    int dp(float dp) { return Math.round(dp * context.getResources().getDisplayMetrics().density); }
}
