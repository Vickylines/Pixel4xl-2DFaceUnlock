package com.yusd.pixel2dface;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import com.google.android.material.button.MaterialButton;

/** Native controls and spacing for app screens; never loaded into SystemUI. */
final class Ui {
    private Ui() { }

    static boolean openSettings(Activity owner, Intent intent, int request) {
        if (owner.isFinishing() || owner.isDestroyed()) return false;
        try {
            if (request < 0) owner.startActivity(intent);
            else owner.startActivityForResult(intent, request);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            Toast.makeText(owner, "请从系统设置打开", Toast.LENGTH_SHORT).show();
            return false;
        }
    }

    static int dp(Context context, float value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }
    static TextView text(Context context, String value, int size, int color) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(context.getColor(color));
        view.setLineSpacing(0, 1.12f);
        return view;
    }
    static TextView heading(Context context, String value, int size) {
        TextView view = text(context, value, size, R.color.ink);
        view.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        view.setAccessibilityHeading(true);
        return view;
    }
    static LinearLayout column(Context context) {
        LinearLayout view = new LinearLayout(context);
        view.setOrientation(LinearLayout.VERTICAL);
        return view;
    }
    static MaterialButton iconButton(Context context, String label, int icon) {
        MaterialButton button = button(context, "", false);
        button.setContentDescription(label);
        button.setTooltipText(label);
        button.setIconResource(icon);
        button.setIconSize(dp(context, 24));
        button.setIconPadding(0);
        button.setIconGravity(MaterialButton.ICON_GRAVITY_TEXT_START);
        button.setStrokeWidth(0);
        button.setPadding(0, 0, 0, 0);
        return button;
    }
    static LinearLayout dialogTitle(Context context, String title, View action) {
        LinearLayout header = new LinearLayout(context);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPaddingRelative(dp(context, 24), dp(context, 16), dp(context, 16), 0);
        TextView heading = heading(context, title, 22);
        heading.setId(R.id.dialog_heading);
        header.addView(heading, new LinearLayout.LayoutParams(0, -2, 1));
        header.addView(action, new LinearLayout.LayoutParams(dp(context, 48), dp(context, 48)));
        return header;
    }
    static LinearLayout.LayoutParams space(Context context, int top, int bottom) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.setMargins(0, dp(context, top), 0, dp(context, bottom));
        return params;
    }
    static GradientDrawable rounded(Context context, int color, int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(context.getColor(color));
        shape.setCornerRadius(dp(context, radius));
        return shape;
    }
    static MaterialButton button(Context context, String label, boolean filled) {
        MaterialButton button = new MaterialButton(context, null, filled
                ? com.google.android.material.R.attr.materialButtonStyle
                : com.google.android.material.R.attr.materialButtonOutlinedStyle);
        button.setId(View.generateViewId());
        button.setText(label);
        button.setTextSize(16);
        button.setAllCaps(false);
        button.setMinHeight(dp(context, 56));
        button.setMinimumWidth(0);
        button.setInsetTop(0);
        button.setInsetBottom(0);
        button.setCornerRadius(dp(context, 18));
        button.setPaddingRelative(dp(context, 16), dp(context, 10), dp(context, 16), dp(context, 10));
        return button;
    }
}
