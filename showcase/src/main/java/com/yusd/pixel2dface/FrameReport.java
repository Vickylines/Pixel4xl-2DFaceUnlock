package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;

import android.app.Dialog;
import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.KeyEvent;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Locale;

final class FrameReport extends Dialog {
    interface Actions {
        void inspect(int position);
        void repeat();
        void save(FrameTrace trace);
    }

    private final DemoUi ui;
    private final FrameTrace trace;
    private final TextView stamp, breakdown;
    private final FramePlot chart;
    private final Button before, after, slowest;
    private final boolean compact;
    private int index;

    FrameReport(Context owner, FrameTrace trace, FrameTrace[] results, int selected, Actions actions) {
        super(owner, android.R.style.Theme_Material_Dialog_NoActionBar);
        this.trace = trace;
        ui = new DemoUi(getContext());
        compact = getContext().getResources().getConfiguration().screenWidthDp < 360
                || getContext().getResources().getConfiguration().fontScale > 1.3f;
        Window window = getWindow();
        window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        window.setDimAmount(.66f);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        setTitle("窗口帧耗时");
        ScrollView scroll = new ScrollView(getContext());
        scroll.setBackground(ui.shape(INK, 24, 0));
        scroll.setClipToOutline(true);
        LinearLayout body = ui.row(true);
        int inset = ui.dp(compact ? 14 : 19);
        body.setPadding(inset, inset, inset, inset);
        scroll.addView(body);

        LinearLayout heading = ui.row(false);
        LinearLayout name = ui.row(true);
        TextView title = ui.text(AnimationStyle.name(trace.style) + (compact ? "" : "的帧耗时"), 20, PAPER, true);
        title.setAccessibilityHeading(true);
        name.addView(title);
        name.addView(ui.text((compact ? "耗时样本 " : "本轮匹配 ") + trace.frames.length + " 帧", 13, MUTED, false), ui.full(2));
        heading.addView(name, ui.cell(0));
        heading.addView(action("关闭", "close-report", false, this::dismiss));
        body.addView(heading, ui.full(0));

        LinearLayout overview = ui.row(compact);
        overview.setBackground(ui.shape(PANEL, 16, 0));
        overview.setPadding(ui.dp(12), ui.dp(10), ui.dp(12), ui.dp(10));
        metric(overview, 0, "中位数", trace.median);
        metric(overview, 1, "P95", trace.p95);
        metric(overview, 2, "最慢一帧", trace.frames[trace.slowest].total);
        body.addView(overview, ui.full(14));

        chart = new FramePlot(getContext(), trace, this::select);
        chart.setOnKeyListener((view, key, event) -> {
            if (event.getAction() != KeyEvent.ACTION_DOWN) return false;
            switch (key) {
                case KeyEvent.KEYCODE_DPAD_LEFT -> select(index - 1);
                case KeyEvent.KEYCODE_DPAD_RIGHT -> select(index + 1);
                case KeyEvent.KEYCODE_MOVE_HOME -> select(0);
                case KeyEvent.KEYCODE_MOVE_END -> select(trace.frames.length - 1);
                default -> { return false; }
            }
            return true;
        });
        LinearLayout.LayoutParams graph = ui.full(15);
        graph.height = ui.dp(112);
        body.addView(chart, graph);
        LinearLayout limits = ui.row(false);
        limits.addView(ui.text("0.0 s",12,MUTED,false),ui.cell(0));
        limits.addView(ui.text("7.1 s",12,MUTED,false));
        body.addView(limits, ui.full(0));
        String summary = trace.compared == 0 ? "蓝色柱表示每一帧的窗口耗时。"
                : "白线为时间预算。" + (trace.overBudget == 0 ? trace.compared + " 帧均在预算内。"
                : trace.compared + " 帧中有 " + trace.overBudget + " 帧达到或超过预算，图中用橙色标出。");
        body.addView(ui.text(summary, 13, MUTED, false), ui.full(6));

        stamp = ui.text("", 16, PAPER, true);
        stamp.setTag("current-frame");
        stamp.setFontFeatureSettings("tnum");
        breakdown = ui.text("", 13, MUTED, false);
        breakdown.setFontFeatureSettings("tnum");
        body.addView(stamp, ui.full(15));
        body.addView(breakdown, ui.full(4));
        boolean stacked = getContext().getResources().getConfiguration().fontScale > 1.4f;
        LinearLayout picks = ui.row(stacked);
        before = action("上一帧", "prev-frame", false, () -> select(index-1));
        after = action("下一帧", "next-frame", false, () -> select(index+1));
        slowest = action("最慢帧", "slowest-frame", false, () -> select(trace.slowest));
        picks.addView(before, stacked ? ui.full(0) : ui.cell(0));
        picks.addView(after, stacked ? ui.full(8) : ui.cell(1));
        picks.addView(slowest, stacked ? ui.full(8) : ui.cell(2));
        body.addView(picks, ui.full(12));
        body.addView(action("回看这一帧", "inspect-frame", true, () -> {
            dismiss();
            actions.inspect(trace.frames[index].position);
        }), ui.full(9));

        LinearLayout exports = ui.row(compact);
        exports.addView(action("重新测量", "measure-again", false, () -> {
            dismiss();
            actions.repeat();
        }), compact ? ui.full(0) : ui.cell(0));
        exports.addView(action("导出记录", "save-recording", false, () -> actions.save(trace)),
                compact ? ui.full(8) : ui.cell(1));
        body.addView(exports, ui.full(9));
        comparison(body, results);
        StringBuilder notes = new StringBuilder("统计覆盖整个演示窗口。P95 是按耗时排序后的第 95 百分位。");
        if (trace.drawings != trace.frames.length) {
            notes.append("另有 ").append(trace.drawings-trace.frames.length).append(" 次绘制缺少匹配报告。");
        }
        if (trace.droppedReports > 0) notes.append("系统报告传递时丢弃了 ").append(trace.droppedReports).append(" 份。");
        notes.append("导出 JSON 后，拖入电脑上的动画对比页即可逐帧查看。");
        body.addView(ui.text(notes.toString(), 13, MUTED, false),ui.full(15));
        select(selected < 0 ? trace.slowest : selected);
        setContentView(scroll);
        int screen = getContext().getResources().getDisplayMetrics().widthPixels;
        window.setLayout(Math.min(ui.dp(535), screen - ui.dp(20)), WindowManager.LayoutParams.WRAP_CONTENT);
    }

    private void metric(LinearLayout parent, int col, String caption, long nanos) {
        LinearLayout cell = ui.row(!compact);
        TextView label = ui.text(caption, 13, MUTED, false);
        TextView value = ui.text(milliseconds(nanos), compact ? 15 : 16, PAPER, true);
        value.setFontFeatureSettings("tnum");
        if (compact) {
            cell.addView(label, ui.cell(0));
            cell.addView(value);
            parent.addView(cell, ui.full(col == 0 ? 0 : 5));
        } else {
            cell.addView(label);
            cell.addView(value,ui.full(3));
            parent.addView(cell,ui.cell(col));
        }
    }

    private void comparison(LinearLayout body, FrameTrace[] results) {
        int count = 0;
        for (FrameTrace entry : results) if (entry != null) count++;
        if (count < 2) return;
        TextView label = ui.text("本次打开期间的 P95", 15, PAPER, true);
        label.setTag("style-comparison");
        label.setAccessibilityHeading(true);
        body.addView(label,ui.full(19));
        for (FrameTrace entry : results) {
            if (entry == null) continue;
            LinearLayout row = ui.row(false);
            int color = entry == trace ? ACCENT : MUTED;
            row.addView(ui.text(AnimationStyle.name(entry.style),14,color,false),ui.cell(0));
            TextView time = ui.text(milliseconds(entry.p95),14,color,true);
            time.setGravity(Gravity.END);
            row.addView(time);
            body.addView(row,ui.full(7));
        }
    }

    private Button action(String name, String tag, boolean primary, Runnable operation) {
        Button button = ui.action(name,primary);
        button.setTag(tag);
        button.setOnClickListener(v -> operation.run());
        return button;
    }

    private static String milliseconds(long nanos) {
        return String.format(Locale.ROOT, "%.2f ms", nanos / 1_000_000.0);
    }

    int index() { return index; }

    private void select(int next) {
        index = Math.max(0, Math.min(next, trace.frames.length-1));
        FrameTrace.Frame frame = trace.frames[index];
        String pattern = compact ? "%.3f s　%s\n%s" : "%.3f s　%s　%s";
        String label = String.format(Locale.ROOT, pattern, frame.position/1000.0,
                DemoTimeline.caption(frame.position), milliseconds(frame.total));
        stamp.setTextColor(frame.late() ? GOLD : PAPER);
        stamp.setText(label);
        chart.select(index, "第 " + (index+1) + " 帧，" + label + (frame.late() ? "，达到或超过预算" : ""));
        StringBuilder details = new StringBuilder("第 ").append(index + 1).append(" 帧");
        if (frame.draw >= 0) details.append("　绘制 ").append(milliseconds(frame.draw));
        if (frame.gpu >= 0) details.append("　GPU ").append(milliseconds(frame.gpu));
        if (frame.deadline > 0) details.append("　预算 ").append(milliseconds(frame.deadline));
        breakdown.setText(details);
        enable(before,index>0);
        enable(after,index+1<trace.frames.length);
        enable(slowest,index!=trace.slowest);
    }

    private static void enable(View view, boolean enabled) {
        view.setEnabled(enabled);
        view.setAlpha(enabled ? 1f : .46f);
    }
}
