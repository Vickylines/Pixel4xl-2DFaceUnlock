package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.function.Consumer;

/** Switch between complete clips. A selection keeps the current animation style. */
final class ClipPicker extends Dialog {
    private final DemoUi ui;

    ClipPicker(Activity owner, ClipHistory history, Consumer<MotionClip> choose) {
        super(owner, android.R.style.Theme_Material_Dialog_NoActionBar);
        ui = new DemoUi(getContext());
        setTitle("切换时序");
        LinearLayout body = ui.row(true);
        LinearLayout heading = ui.row(false);
        TextView title = ui.text("切换时序", 20, PAPER, true);
        title.setAccessibilityHeading(true);
        heading.addView(title, ui.cell(0));
        Button close = ui.action("关闭", false);
        close.setTag("close-picker");
        close.setOnClickListener(v -> dismiss());
        heading.addView(close);
        body.addView(heading, ui.full(0));
        body.addView(ui.text("色条表示各阶段的时长，数字是开始的毫秒数。", 13, MUTED, false), ui.full(9));
        for (int i = 0; i < history.count(); i++) {
            MotionClip clip = history.clip(i);
            View option = option(clip, history.active().equals(clip));
            option.setTag("clip-option-" + i);
            option.setOnClickListener(v -> {
                dismiss();
                choose.accept(clip);
            });
            body.addView(option, ui.full(10));
        }
        Button open = ui.action("导入时序文件", true);
        open.setTag("import-clip");
        open.setOnClickListener(v -> {
            dismiss();
            ClipFile.choose(owner);
        });
        body.addView(open, ui.full(14));
        body.addView(ui.text("从电脑上的动画实验室导出时序 JSON。本次使用期间保留最近四份自定义时序及对应的测量报告。",
                13, MUTED, false), ui.full(10));
        ui.sheet(this, body);
    }

    private View option(MotionClip clip, boolean active) {
        LinearLayout tile = ui.row(true);
        int inset = ui.dp(14);
        tile.setPadding(inset, ui.dp(12), inset, ui.dp(12));
        tile.setBackground(ui.ripple(ui.shape(active ? 0xff352e26 : PANEL, 16, active ? ACCENT : 0)));
        tile.setSelected(active);
        String name = clip.summary();
        if (active) name += "　当前";
        tile.addView(ui.text(name, 15, active ? ACCENT : PAPER, true), ui.full(0));
        LinearLayout.LayoutParams strip = ui.full(10);
        strip.height = ui.dp(6);
        tile.addView(new PhaseBand(getContext(), clip, ui), strip);
        int[] start = {0, clip.failure, clip.retry, clip.success};
        SpannableStringBuilder labels = new SpannableStringBuilder();
        StringBuilder description = new StringBuilder(name);
        for (int i = 0; i < start.length; i++) {
            if (clip.preview(i) < 0) continue;
            if (labels.length() > 0) labels.append("　");
            int from = labels.length();
            labels.append(PHASE_NAMES[i]).append(" ").append(String.valueOf(start[i]));
            labels.setSpan(new ForegroundColorSpan(PHASE_COLORS[i]), from, labels.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            description.append("，").append(PHASE_NAMES[i]).append("从 ").append(start[i]).append(" 毫秒开始");
        }
        TextView events = ui.text("", 13, MUTED, false);
        events.setText(labels);
        tile.addView(events, ui.full(7));
        tile.setContentDescription(description);
        ui.actionRow(tile);
        return tile;
    }
}
