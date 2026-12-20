package com.yusd.pixel2dface;

/** Ends a passive scan only after a sustained, unambiguous rejection. */
final class PassiveUnlockFailurePolicy {
    static final long CLOSED_EYES_LIMIT_MS = 1_500L;
    static final long MISMATCH_LIMIT_MS = 2_400L;
    private static final int MIN_MISMATCHES = 2 * RecognitionStabilizer.WINDOW_SIZE;
    private FrameQualityPolicy.Reason streak = FrameQualityPolicy.Reason.NONE;
    private long since;
    private int count;
    private long lastFrame = -1L;

    boolean shouldStop(FrameQualityPolicy.Reason reason, long capturedAt) {
        return observe(reason == FrameQualityPolicy.Reason.EYES_CLOSED
                ? reason : FrameQualityPolicy.Reason.NONE, capturedAt);
    }

    boolean shouldStopAfterComparison(RecognitionEngine.Decision decision,
            FrameQualityPolicy.Sample sample, float modelLimit, long capturedAt) {
        // A stricter profile or transient pose can reject a near match. Give those
        // frames the full session. Only a clear miss beyond the model limit counts.
        boolean mismatch = decision.reason == FrameQualityPolicy.Reason.IDENTITY_MISMATCH
                && decision.match.score > modelLimit && FrameQualityPolicy.highQuality(sample);
        return observe(mismatch ? FrameQualityPolicy.Reason.IDENTITY_MISMATCH
                : FrameQualityPolicy.Reason.NONE, capturedAt);
    }

    private boolean observe(FrameQualityPolicy.Reason reason, long capturedAt) {
        if (capturedAt < 0L || capturedAt <= lastFrame) {
            breakContinuity();
            return false;
        }
        if (reason != streak || capturedAt - lastFrame > RecognitionStabilizer.MAX_FRAME_GAP_MS) {
            streak = reason;
            since = capturedAt;
            count = 0;
        }
        lastFrame = capturedAt;
        count++;
        if (reason == FrameQualityPolicy.Reason.EYES_CLOSED)
            return capturedAt - since >= CLOSED_EYES_LIMIT_MS;
        return reason == FrameQualityPolicy.Reason.IDENTITY_MISMATCH
                && count >= MIN_MISMATCHES && capturedAt - since >= MISMATCH_LIMIT_MS;
    }

    void breakContinuity() { streak = FrameQualityPolicy.Reason.NONE; }
}
