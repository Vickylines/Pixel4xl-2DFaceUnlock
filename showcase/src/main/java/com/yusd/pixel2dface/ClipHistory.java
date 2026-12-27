package com.yusd.pixel2dface;

import java.util.ArrayList;

/** Keep the two presets and the four most recently selected custom timings. */
final class ClipHistory {
    static final int CUSTOM_LIMIT = 4;
    private static final int BUILT_IN = 2;
    private final ArrayList<Run> runs = new ArrayList<>();
    private Run current;

    private static final class Run {
        final MotionClip clip;
        final FrameTrace[] latest = new FrameTrace[AnimationStyle.COUNT];
        Run(MotionClip clip) { this.clip = clip; }
    }

    ClipHistory() {
        runs.add(new Run(MotionClip.RETRY));
        runs.add(new Run(MotionClip.DIRECT));
        current = runs.get(0);
    }

    int count() { return runs.size(); }
    MotionClip clip(int i) { return runs.get(i).clip; }
    MotionClip active() { return current.clip; }
    FrameTrace[] latest() { return current.latest; }
    FrameTrace current(int style) { return current.latest[AnimationStyle.positionOf(style)]; }

    void select(MotionClip clip) {
        for (int i = 0; i < runs.size(); i++) {
            if (!clip.equals(runs.get(i).clip)) continue;
            current = runs.get(i);
            if (i > BUILT_IN) runs.add(BUILT_IN, runs.remove(i));
            return;
        }
        current = new Run(clip);
        runs.add(BUILT_IN, current);
        if (runs.size() > BUILT_IN + CUSTOM_LIMIT) runs.remove(runs.size() - 1);
    }

    void remember(FrameTrace trace) {
        if (!current.clip.equals(trace.clip)) throw new IllegalArgumentException("时序与当前测量不符");
        current.latest[AnimationStyle.positionOf(trace.style)] = trace;
    }

    // On process recreation only the small edit parameters belong in the Bundle.
    int[] save() {
        int[] packed = new int[1 + (runs.size() - BUILT_IN) * 4];
        packed[0] = runs.indexOf(current);
        for (int i = BUILT_IN; i < runs.size(); i++)
            System.arraycopy(clip(i).times(), 0, packed, 1 + (i - BUILT_IN) * 4, 4);
        return packed;
    }

    static ClipHistory restore(int[] saved) {
        ClipHistory history = new ClipHistory();
        if (saved != null) {
            for (int i = 1; i < saved.length; i += 4)
                history.runs.add(new Run(new MotionClip(saved[i], saved[i+1], saved[i+2], saved[i+3])));
            history.current = history.runs.get(saved[0]);
        }
        return history;
    }
}
