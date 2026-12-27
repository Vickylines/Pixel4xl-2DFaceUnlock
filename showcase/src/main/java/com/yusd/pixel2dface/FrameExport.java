package com.yusd.pixel2dface;

import java.util.ArrayList;
import java.util.List;

/** Snapshot at picker launch. The file writer serializes it off the UI thread. */
final class FrameExport {
    private final FrameTrace selected;
    private final FramePoint reference;
    private final List<FrameTrace> records = new ArrayList<>();

    FrameExport(FrameTrace trace) {
        selected = trace;
        reference = null;
    }

    FrameExport(FrameTrace selected, FramePoint reference, FrameTrace[] results) {
        this.selected = selected;
        this.reference = reference;
        for (FrameTrace trace : results) if (trace != null) records.add(trace);
    }

    String name() {
        String prefix = reference == null ? "帧耗时-" + AnimationStyle.name(selected.style)
                : "帧对照-" + records.size() + "份";
        return prefix + "-" + selected.clip.end + "ms.json";
    }

    String json() {
        if (reference == null) return selected.json();
        // File ordinals start at 1, matching the frame numbers on screen.
        StringBuilder out = new StringBuilder("{\"format\":\"motion-comparison\",\"version\":1");
        out.append(",\"selectedRecord\":").append(records.indexOf(selected) + 1)
                .append(",\"referenceRecord\":").append(records.indexOf(reference.source) + 1)
                .append(",\"referenceFrame\":").append(reference.index + 1)
                .append(",\"records\":[");
        for (int i = 0; i < records.size(); i++) {
            if (i > 0) out.append(',');
            out.append(records.get(i).json());
        }
        return out.append("]}").toString();
    }
}
