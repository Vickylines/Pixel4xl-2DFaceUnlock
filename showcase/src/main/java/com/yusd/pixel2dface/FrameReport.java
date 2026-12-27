package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;

import android.app.Dialog;
import android.content.Context;
import android.view.View;
import android.view.KeyEvent;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.ScrollView;
import com.yusd.pixel2dface.showcase.R;
import java.util.Locale;

final class FrameReport extends Dialog {
    interface Actions {
        void inspect(int position);
        void compare(int style, FramePoint reference);
        void repeat();
        void save(FrameExport document);
    }

    private final DemoUi ui;
    private final FrameTrace trace;
    private final TextView stamp, number;
    private final FrameBreakdown statistics;
    private final FrameDetails details;
    private final LinearLayout frames;
    private final FrameComparison comparison;
    private final Button framesTab, compareTab;
    private final ScrollView scroll;
    private final FramePlot chart;
    private final Button before, after, slowest, overdue;
    private final boolean compact;
    private int index;
    private FramePoint point;
    private LinearLayout origin;
    private TextView alignment, back;

    FrameReport(Context owner, FrameTrace trace, FrameTrace[] results, FramePoint selected, Actions actions, boolean showGroup) {
        super(owner, android.R.style.Theme_Material_Dialog_NoActionBar);
        this.trace = trace;
        ui = new DemoUi(getContext());
        statistics = new FrameBreakdown(trace);
        compact = ui.compact();
        setTitle("窗口帧耗时");
        LinearLayout root = ui.row(true);

        LinearLayout heading = ui.row(false);
        LinearLayout name = ui.row(true);
        TextView title = ui.text(AnimationStyle.name(trace.style) + (compact ? "" : "的帧耗时"), 20, PAPER, true);
        title.setAccessibilityHeading(true);
        name.addView(title);
        number = ui.text("", 13, MUTED, false);
        number.setTag("selected-sample");
        number.setFontFeatureSettings("tnum");
        if (!compact) name.addView(number,ui.full(2));
        heading.addView(name, ui.cell(0));
        heading.addView(action("关闭", "close-report", false, this::dismiss));
        root.addView(heading, ui.full(0));
        if (compact) root.addView(number, ui.full(5));
        root.addView(ui.text(trace.clip.summary(), 13, BLUE, false), ui.full(6));

        comparison = new FrameComparison(ui, trace, results, (target,reference) -> {
            if (target == trace) {
                display(reference);
                page(false);
            } else {
                dismiss();
                actions.compare(target.style, reference);
            }
        }, actions::save);
        framesTab = action("逐帧查看", "frames-tab", false, () -> page(false));
        compareTab = action("样式对照", "compare-tab", false, () -> page(true));
        if (comparison.count > 1) {
            LinearLayout tabs = ui.row(getContext().getResources().getConfiguration().fontScale > 1.6f);
            boolean tall = tabs.getOrientation() == LinearLayout.VERTICAL;
            tabs.addView(framesTab, tall ? ui.full(0) : ui.cell(0));
            tabs.addView(compareTab, tall ? ui.full(6) : ui.cell(1));
            root.addView(tabs, ui.full(13));
            root.addView(comparison.body, ui.full(0));
        }
        LinearLayout body = ui.row(true);
        frames = body;
        root.addView(body, ui.full(0));

        boolean rows = compact || narrowMetrics(trace.frames[trace.slowest].total);
        LinearLayout overview = ui.row(rows);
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
        limits.addView(ui.text("0 s",12,MUTED,false),ui.cell(0));
        limits.addView(ui.text(trace.clip.duration() + " s",12,MUTED,false));
        body.addView(limits, ui.full(0));
        String summary = trace.compared == 0 ? "蓝色柱表示每一帧的窗口耗时。"
                : "白线为时间预算。" + (trace.overBudget == 0 ? trace.compared + " 帧均在预算内。"
                : trace.compared + " 帧中有 " + trace.overBudget + " 帧达到或超过预算，图中用橙色标出。");
        body.addView(ui.text(summary, 13, MUTED, false), ui.full(6));

        stamp = ui.text("", 16, PAPER, true);
        stamp.setTag("current-frame");
        stamp.setFontFeatureSettings("tnum");
        body.addView(stamp, ui.full(14));
        details = new FrameDetails(ui, body, rows);
        if (comparison.count > 1) addOrigin(body, actions);
        boolean stacked = getContext().getResources().getConfiguration().fontScale > 1.4f;
        LinearLayout picks = ui.row(stacked);
        before = action("上一帧", "prev-frame", false, () -> select(index-1));
        after = action("下一帧", "next-frame", false, () -> select(index+1));
        slowest = action("最慢帧", "slowest-frame", false, () -> select(trace.slowest));
        picks.addView(before, stacked ? ui.full(0) : ui.cell(0));
        picks.addView(after, stacked ? ui.full(8) : ui.cell(1));
        body.addView(picks, ui.full(12));
        if (trace.overBudget > 0) {
            LinearLayout jumps = ui.row(stacked);
            overdue = action("下一处超时", "next-late", false, () -> select(statistics.nextLate(index)));
            jumps.addView(slowest, stacked ? ui.full(0) : ui.cell(0));
            jumps.addView(overdue, stacked ? ui.full(8) : ui.cell(1));
            body.addView(jumps, ui.full(8));
        } else {
            overdue = null;
            picks.addView(slowest, stacked ? ui.full(8) : ui.cell(2));
        }
        body.addView(action("回看这一帧", "inspect-frame", true, () -> {
            dismiss();
            actions.inspect(trace.frames[index].position);
        }), ui.full(9));

        LinearLayout exports = ui.row(compact);
        exports.addView(action("重新测量", "measure-again", false, () -> {
            dismiss();
            actions.repeat();
        }), compact ? ui.full(0) : ui.cell(0));
        exports.addView(action("导出记录", "save-recording", false, () -> actions.save(new FrameExport(trace))),
                compact ? ui.full(8) : ui.cell(1));
        body.addView(exports, ui.full(9));
        phases(body);
        StringBuilder notes = new StringBuilder("统计覆盖整个演示窗口。P95 是按耗时排序后的第 95 百分位。");
        if (trace.drawings != trace.frames.length) {
            notes.append("另有 ").append(trace.drawings-trace.frames.length).append(" 次绘制缺少匹配报告。");
        }
        if (trace.droppedReports > 0) notes.append("系统报告传递时丢弃了 ").append(trace.droppedReports).append(" 份。");
        notes.append("将导出的 JSON 拖入动画实验室，可以逐帧回看本轮时序。");
        body.addView(ui.text(notes.toString(), 13, MUTED, false),ui.full(15));
        display(selected);
        scroll = ui.sheet(this, root);
        page(showGroup);
    }

    private boolean narrowMetrics(long peak) {
        int width = Math.min(ui.dp(535), getContext().getResources().getDisplayMetrics().widthPixels - ui.dp(20));
        float available = (width - ui.dp(38 + 24 + 16)) / 3f;
        TextView probe = ui.text("",16,PAPER,true);
        probe.setFontFeatureSettings("tnum");
        return probe.getPaint().measureText(milliseconds(peak)) > available;
    }

    private void metric(LinearLayout parent, int col, String caption, long nanos) {
        boolean rows = parent.getOrientation() == LinearLayout.VERTICAL;
        LinearLayout cell = ui.row(!rows);
        TextView label = ui.text(caption, 13, MUTED, false);
        TextView value = ui.text(milliseconds(nanos), rows ? 15 : 16, PAPER, true);
        value.setFontFeatureSettings("tnum");
        value.setTag("stat-" + col);
        if (rows) {
            cell.addView(label, ui.cell(0));
            cell.addView(value);
            parent.addView(cell, ui.full(col == 0 ? 0 : 5));
        } else {
            cell.addView(label);
            cell.addView(value,ui.full(3));
            parent.addView(cell,ui.cell(col));
        }
    }

    private void phases(LinearLayout body) {
        TextView title = ui.text("分段耗时",15,PAPER,true);
        title.setAccessibilityHeading(true);
        body.addView(title,ui.full(19));
        body.addView(ui.text("按阶段查看 P95，点选一行定位该段的最慢帧。",13,MUTED,false),ui.full(4));
        for (int i=0; i<statistics.phases.length; i++) {
            FrameBreakdown.Phase phase = statistics.phases[i];
            if (phase == null) continue;
            String text = PHASE_NAMES[i] + "　" + phase.count + " 帧";
            View jump = rowButton(text, phase.p95, PHASE_COLORS[i], "phase-" + i, () -> {
                select(phase.peak);
                scroll.smoothScrollTo(0, Math.max(0,frames.getTop() + chart.getTop() - ui.dp(12)));
            });
            jump.setContentDescription(text + "，P95 " + milliseconds(phase.p95) + "，定位最慢帧");
            body.addView(jump,ui.full(6));
        }
    }

    private void addOrigin(LinearLayout body, Actions actions) {
        origin = ui.row(compact);
        origin.setTag("reference");
        origin.setMinimumHeight(ui.dp(48));
        origin.setBackground(ui.ripple(ui.shape(PANEL, 12, 0)));
        origin.setPadding(ui.dp(10), ui.dp(6), ui.dp(10), ui.dp(6));
        alignment = ui.text("", 13, MUTED, false);
        alignment.setFontFeatureSettings("tnum");
        back = ui.text("回到基准", 14, BLUE, true);
        origin.addView(alignment, compact ? ui.full(0) : ui.cell(0));
        origin.addView(back);
        origin.setOnClickListener(v -> {
            dismiss();
            actions.compare(point.source.style, point);
        });
        ui.actionRow(origin);
        body.addView(origin, ui.full(12));
    }

    boolean comparing() { return compareTab.isSelected(); }

    private void page(boolean group) {
        if (group) comparison.show(point);
        comparison.body.setVisibility(group ? View.VISIBLE : View.GONE);
        frames.setVisibility(group ? View.GONE : View.VISIBLE);
        mark(framesTab, !group);
        mark(compareTab, group);
        scroll.scrollTo(0, 0);
    }

    private void mark(Button button, boolean active) {
        button.setSelected(active);
        button.setTextColor(active ? PAPER : MUTED);
        button.setBackground(ui.ripple(ui.shape(active ? 0xff2b3b51 : PANEL, 12, active ? BLUE : 0)));
    }

    private View rowButton(String left, long p95, int color, String tag, Runnable operation) {
        LinearLayout row = ui.row(compact);
        row.setBackground(ui.ripple(ui.shape(PANEL,12,0)));
        row.setPadding(ui.dp(12),ui.dp(8),ui.dp(12),ui.dp(8));
        row.setMinimumHeight(ui.dp(48));
        row.setTag(tag);
        row.setOnClickListener(v -> operation.run());
        TextView title = ui.text(left,14,color,false);
        TextView time = ui.text(milliseconds(p95),14,PAPER,true);
        time.setFontFeatureSettings("tnum");
        row.addView(title,compact ? ui.full(0) : ui.cell(0));
        row.addView(time);
        ui.actionRow(row);
        return row;
    }

    private Button action(String name, String tag, boolean primary, Runnable operation) {
        Button button = ui.action(name,primary);
        button.setTag(tag);
        button.setOnClickListener(v -> operation.run());
        return button;
    }

    static String milliseconds(long nanos) {
        return String.format(Locale.ROOT, "%.2f\u00a0ms", nanos / 1_000_000.0);
    }

    int index() { return index; }

    FramePoint reference() { return point; }

    private void select(int next) {
        display(new FramePoint(trace, Math.max(0, Math.min(next, trace.frames.length-1))));
    }

    private void display(FramePoint reference) {
        point = reference;
        index = point.match(trace);
        FrameTrace.Frame frame = trace.frames[index];
        if (origin != null) showOrigin(frame.position - point.time);
        number.setText(getContext().getString(R.string.frame_count, index+1, trace.frames.length));
        String pattern = compact ? "%.3f s　%s\n%s" : "%.3f s　%s　%s";
        String label = String.format(Locale.ROOT, pattern, frame.position/1000.0,
                trace.clip.caption(frame.position), milliseconds(frame.total));
        stamp.setTextColor(frame.late() ? GOLD : PAPER);
        stamp.setText(label);
        chart.select(index, "第 " + (index+1) + " 帧，" + label + (frame.late() ? "，达到或超过预算" : ""));
        details.show(frame);
        enable(before,index>0);
        enable(after,index+1<trace.frames.length);
        enable(slowest,index!=trace.slowest);
        if (overdue != null) enable(overdue,trace.overBudget > 1 || !frame.late());
    }

    private void showOrigin(int delta) {
        boolean here = point.source == trace;
        String caption = String.format(Locale.ROOT, "基准　%s第 %d 帧　%.3f s",
                AnimationStyle.name(point.source.style), point.index + 1, point.time / 1000.0);
        if (!here) caption += delta == 0 ? "\n时间一致" : "\n当前" + (delta > 0 ? "晚 " : "早 ") + Math.abs(delta) + " ms";
        alignment.setText(caption);
        back.setVisibility(here ? View.GONE : View.VISIBLE);
        origin.setEnabled(!here);
        origin.setContentDescription(here ? caption : caption + "，回到基准");
    }

    private static void enable(View view, boolean enabled) {
        view.setEnabled(enabled);
        view.setAlpha(enabled ? 1f : .46f);
    }
}
