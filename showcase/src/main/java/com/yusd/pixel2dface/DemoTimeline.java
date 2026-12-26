package com.yusd.pixel2dface;

/** A seekable example of one failed scan, a swipe and a successful retry.
 * The same instant always maps to the same drawing, even after a backwards seek. */
final class DemoTimeline {
    static final int FAILURE = 1800, RETRY = 3520, SUCCESS = 5320, END = 7100;
    static final int SCAN_SAMPLE = 1100, HINT_SAMPLE = RETRY - 250;
    static final int SEARCH = UnlockFaceAnimationView.SEARCHING;
    static final int REJECT = UnlockFaceAnimationView.FAILURE;
    static final int ACCEPT = UnlockFaceAnimationView.SUCCESS;
    int state;
    float phase, progress, age, duration, retryFrom;

    void sample(int style, int position, boolean motion) {
        sample(style, Math.max(0, Math.min(END, position)), motion, FAILURE, RETRY, SUCCESS);
    }

    // Negative times leave an event out of the scenario. Each seek derives
    // the interrupted scan age from its own event, independent of play order.
    void sample(int style, int t, boolean motion, int failedAt, int retryAt, int acceptedAt) {
        boolean retry = retryAt >= 0 && t >= retryAt;
        boolean success = acceptedAt >= 0 && t >= acceptedAt;
        boolean failure = failedAt >= 0 && t >= failedAt && !retry && !success;
        state = success ? ACCEPT : failure ? REJECT : SEARCH;
        retryFrom = retry && !success && motion ? Math.min(FocusMotion.FAILURE_DURATION_MS, retryAt - failedAt) : -1;
        long cycle = AnimationStyle.cycle(style);
        int startTime = retry ? retryAt : 0;
        int scanAge = (success ? acceptedAt : failure ? failedAt : t) - startTime;
        float start = (scanAge % cycle) / (float) cycle;
        duration = failure ? FocusMotion.FAILURE_DURATION_MS : AnimationStyle.successDuration(style, scanAge, start);
        float elapsed = failure ? t - failedAt : success ? t - acceptedAt : 0;
        progress = state == SEARCH ? 0 : motion ? Math.min(elapsed / duration, 1) : 1;
        age = motion ? scanAge + progress * duration : 1000;
        phase = motion ? start : 0;
        if (motion && failure) phase = (phase + progress * duration / cycle) % 1;
        if (motion && success && style == AnimationStyle.FACE)
            phase = (phase + progress * (1 - .5f * progress) * duration / cycle) % 1;
    }

    static String caption(int position) {
        if (position < FAILURE) return "识别中";
        if (position < FAILURE + FocusFailure.RETRY_READY_MS) return "识别失败";
        if (position < RETRY) return "上滑重试";
        if (position < SUCCESS) return "重新识别";
        return "识别成功";
    }
}
