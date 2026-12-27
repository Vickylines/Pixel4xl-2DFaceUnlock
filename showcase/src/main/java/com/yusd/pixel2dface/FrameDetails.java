package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Keep units beside their values while letting the rows adapt to system font size. */
final class FrameDetails {
    private final Field drawing, gpu, budget;

    FrameDetails(DemoUi ui, LinearLayout body, boolean compact) {
        LinearLayout row = ui.row(compact);
        drawing = new Field(ui,row,"绘制","draw",0);
        gpu = new Field(ui,row,"GPU","gpu",1);
        budget = new Field(ui,row,"预算","deadline",2);
        body.addView(row, ui.full(7));
    }

    void show(FrameTrace.Frame frame) {
        drawing.show(frame.draw);
        gpu.show(frame.gpu);
        budget.show(frame.deadline);
    }

    private static final class Field {
        private final LinearLayout cell;
        private final TextView value;

        Field(DemoUi ui, LinearLayout row, String caption, String tag, int column) {
            boolean compact = row.getOrientation() == LinearLayout.VERTICAL;
            cell = ui.row(!compact);
            TextView label = ui.text(caption,13,MUTED,false);
            value = ui.text("",14,PAPER,false);
            value.setTag("frame-" + tag);
            value.setFontFeatureSettings("tnum");
            cell.addView(label,compact ? ui.cell(0) : ui.full(0));
            cell.addView(value);
            row.addView(cell,compact ? ui.full(3) : ui.cell(column));
        }

        void show(long nanos) {
            cell.setVisibility(nanos < 0 ? View.GONE : View.VISIBLE);
            if (nanos >= 0) value.setText(FrameReport.milliseconds(nanos));
        }
    }
}
