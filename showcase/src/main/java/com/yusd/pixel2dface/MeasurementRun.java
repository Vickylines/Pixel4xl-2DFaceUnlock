package com.yusd.pixel2dface;

/** A single measurement or a full rotation starting with the chosen style. */
final class MeasurementRun {
    final int initialStyle, initialTime;
    final MotionClip clip;
    private final FrameTrace[] captures;
    private int recorded;

    MeasurementRun(MotionClip clip, int style, int time, boolean all) {
        this.clip = clip;
        initialStyle = style;
        initialTime = time;
        captures = new FrameTrace[all ? AnimationStyle.COUNT : 1];
    }

    boolean allStyles() { return captures.length > 1; }
    int count() { return captures.length; }
    int ordinal() { return recorded + 1; }

    int style() {
        int start = AnimationStyle.positionOf(initialStyle);
        return AnimationStyle.at((start + recorded) % AnimationStyle.COUNT);
    }

    // A partial group stays private. Cancellation leaves the previous reports
    // intact, even when earlier styles have already finished playing.
    boolean accept(FrameTrace trace, ClipHistory history) {
        captures[recorded++] = trace;
        if (recorded < count()) return false;
        for (FrameTrace capture : captures) history.remember(capture);
        return true;
    }
}
