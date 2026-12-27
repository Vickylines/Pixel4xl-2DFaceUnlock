package com.yusd.pixel2dface;

import java.util.Locale;
import java.util.Objects;

/** A completed recording. The editing horizon stays put when the final hold extends the clip. */
final class MotionClip {
    static final int HOLD = 1780;
    static final int MAX_HORIZON = 3 * 12000 + HOLD;
    static final MotionClip RETRY = new MotionClip(
            DemoTimeline.FAILURE, DemoTimeline.RETRY, DemoTimeline.SUCCESS, DemoTimeline.END);
    static final MotionClip DIRECT = new MotionClip(-1, -1, 320, 4000);

    final int failure, retry, success, horizon, end;

    MotionClip(int failure, int retry, int success, int horizon) {
        if (horizon < 3000 || horizon > MAX_HORIZON || success < 0 || success > horizon) {
            throw new IllegalArgumentException("请检查成功时刻和播放长度");
        }
        boolean direct = failure == -1 && retry == -1;
        if (!direct && (failure < 0 || retry < 0 || retry > success || retry - failure < FocusFailure.RETRY_READY_MS)) {
            throw new IllegalArgumentException("请检查失败、重试和成功的时间顺序");
        }
        this.failure = failure;
        this.retry = retry;
        this.success = success;
        this.horizon = horizon;
        this.end = Math.max(horizon, success + HOLD);
    }

    void sample(DemoTimeline frame, int style, int ms, boolean motion) {
        frame.sample(style, Math.max(0, Math.min(end, ms)), motion, failure, retry, success);
    }

    int phase(int ms) {
        if (ms >= success) return 3;
        if (failure < 0 || ms < failure) return 0;
        return ms < retry ? 1 : 2;
    }

    boolean canRetry(int ms) {
        return failure >= 0 && ms >= failure + FocusFailure.RETRY_READY_MS && ms < retry;
    }

    String caption(int ms) {
        return switch (phase(ms)) {
            case 0 -> "识别中";
            case 1 -> canRetry(ms) ? "上滑重试" : "识别失败";
            case 2 -> "重新识别";
            default -> "识别成功";
        };
    }

    // Negative means this phase contains no time. Coincident events jump
    // directly to the last one, just like the renderer's random-access seek.
    int preview(int phase) {
        return switch (phase) {
            case 0 -> Math.min(DemoTimeline.SCAN_SAMPLE, (failure < 0 ? success : failure) - 1);
            case 1 -> failure < 0 ? -1 : Math.min(retry - 1, Math.max(failure + FocusFailure.RETRY_READY_MS, retry - 250));
            case 2 -> retry < 0 || retry == success ? -1 : Math.min(success - 1, retry + 270);
            case 3 -> success + 605;
            default -> throw new IllegalArgumentException("请选择扫描、失败、重试或成功");
        };
    }

    int next(int ms) {
        int start = phase(ms);
        for (int step = 1; step < 4; step++) {
            int target = preview((start + step) % 4);
            if (target >= 0) return target;
        }
        return preview(start);
    }

    String duration() {
        return String.format(Locale.ROOT, "%d.%03d", end / 1000, end % 1000);
    }

    String title() {
        if (equals(RETRY)) return "失败后重试";
        if (equals(DIRECT)) return "首次成功";
        return "自定义时序";
    }

    String summary() { return title() + "　" + duration() + " 秒"; }

    String cues() {
        return "\"failureMs\":" + failure + ",\"retryMs\":" + retry
                + ",\"successMs\":" + success + ",\"horizonMs\":" + horizon;
    }

    int[] times() { return new int[]{failure, retry, success, horizon}; }

    @Override public boolean equals(Object other) {
        return other instanceof MotionClip clip && clip.failure == failure && clip.retry == retry
                && clip.success == success && clip.horizon == horizon;
    }

    @Override public int hashCode() { return Objects.hash(failure, retry, success, horizon); }
}
