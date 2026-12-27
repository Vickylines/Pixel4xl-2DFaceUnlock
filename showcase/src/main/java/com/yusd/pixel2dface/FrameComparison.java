package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;
import static com.yusd.pixel2dface.FrameReport.milliseconds;

import android.graphics.drawable.ClipDrawable;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.view.View;
import java.util.Locale;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/** A summary for the current timing. Each bar uses the same P95 scale. */
final class FrameComparison {
    private final DemoUi ui;
    private final FrameTrace current;
    private final FrameTrace[] records;
    private final BiConsumer<FrameTrace,FramePoint> open;
    private final Consumer<FrameExport> save;
    private final long maximum;
    final LinearLayout body;
    final int count;

    FrameComparison(DemoUi ui, FrameTrace current, FrameTrace[] records,
                    BiConsumer<FrameTrace,FramePoint> open, Consumer<FrameExport> save) {
        this.ui = ui;
        this.current = current;
        this.records = records;
        this.open = open;
        this.save = save;
        int size = 0;
        long longest = 0;
        for (FrameTrace trace : records) {
            if (trace == null) continue;
            size++;
            longest = Math.max(longest, trace.p95);
        }
        count = size;
        maximum = longest;
        body = ui.row(true);
        body.setTag("style-comparison");
    }

    void show(FramePoint source) {
        body.removeAllViews();
        String anchor = String.format(Locale.ROOT, "基准　%s第 %d 帧　%.3f s",
                AnimationStyle.name(source.source.style), source.index + 1, source.time / 1000.0);
        TextView title = ui.text("相同时序的 P95", 15, PAPER, true);
        title.setAccessibilityHeading(true);
        body.addView(title, ui.full(15));
        body.addView(ui.text(anchor, 13, MUTED, false), ui.full(4));
        for (FrameTrace trace : records) {
            if (trace != null) body.addView(card(trace, source), ui.full(8));
        }
        FramePoint.Gap gap = FramePoint.widest(source.source, records);
        if (gap != null) {
            Button jump = ui.action("最大偏差　" + gap.distance + " ms", false);
            jump.setTag("max-gap");
            jump.setTextColor(BLUE);
            jump.setOnClickListener(v -> open.accept(gap.other, gap.point));
            body.addView(jump, ui.full(12));
        }
        Button export = ui.action("导出整组（" + count + " 份）", true);
        export.setTag("save-comparison");
        export.setOnClickListener(v -> save.accept(new FrameExport(current, source, records)));
        body.addView(export, ui.full(9));
        String note = "点选样式查看最接近基准时间的一帧。条长表示整段播放的 P95 窗口耗时。";
        if (gap != null) note += "最大偏差比较基准记录的每一帧与其他记录的最近采样。";
        body.addView(ui.text(note, 13, MUTED, false), ui.full(12));
    }

    private View card(FrameTrace trace, FramePoint source) {
        boolean selected = trace == current;
        int ink = selected ? ACCENT : PAPER;
        LinearLayout card = ui.row(true);
        card.setPadding(ui.dp(12), ui.dp(9), ui.dp(12), ui.dp(10));
        card.setBackground(ui.ripple(ui.shape(selected ? 0xff332d26 : PANEL, 12, selected ? ACCENT : 0)));
        card.setSelected(selected);
        card.setTag("result-" + trace.style);
        card.setOnClickListener(v -> open.accept(trace,source));

        String name = AnimationStyle.name(trace.style), value = milliseconds(trace.p95);
        LinearLayout line = ui.row(ui.compact());
        line.addView(ui.text(name, 15, ink, true), ui.compact() ? ui.full(0) : ui.cell(0));
        TextView time = ui.text(value, 15, ink, true);
        time.setFontFeatureSettings("tnum");
        line.addView(time);
        card.addView(line, ui.full(0));

        int offset = trace.frames[source.match(trace)].position - source.time;
        String distance = trace == source.source ? "基准" : offset == 0 ? "时间一致"
                : (offset > 0 ? "晚 " : "早 ") + Math.abs(offset) + " ms";
        String info = trace.frames.length + " 帧"
                + (trace.compared > 0 ? "　超时 " + trace.overBudget + " / " + trace.compared : "") + "　" + distance;
        card.addView(ui.text(info, 13, MUTED, false), ui.full(3));
        ClipDrawable fill = new ClipDrawable(ui.shape(selected ? ACCENT : BLUE, 3, 0), Gravity.START, ClipDrawable.HORIZONTAL);
        View bar = new View(body.getContext());
        bar.setBackground(ui.shape(0x24ffffff, 3, 0));
        bar.setForeground(fill);
        fill.setLevel(maximum == 0 ? 0 : (int)Math.round(10000.0 * trace.p95 / maximum));
        LinearLayout.LayoutParams size = ui.full(7);
        size.height = ui.dp(4);
        card.addView(bar, size);
        card.setContentDescription(name + "，P95 " + value + "，" + info + "，打开帧报告");
        ui.actionRow(card);
        return card;
    }
}
