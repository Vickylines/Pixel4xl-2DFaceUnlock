package com.yusd.pixel2dface;

/** Timing in the 30 Hz design reference. Positions remain continuous at any refresh rate. */
final class IslandMotion {
    static final long CYCLE_MS = 1500;
    static final float FIRST = 39, WAIT = 62, CONFIRMED = 92, LAST = 118;
    static final float FRAMES_PER_MS = .030f;
    // Motion phases are independent of the 30 Hz artwork. Start the signature
    // from the live orbit, even if the outer shell is still settling.
    static final float SIGN = 82, CLOSE = 102;
    static final int RESOLVE_MS = 320, WRITE_MS = 200, HOLD_MS = 140, CLOSE_MS = 420;
    static final int RESULT_MS = RESOLVE_MS + WRITE_MS + HOLD_MS + CLOSE_MS;
    // Measured height of the shell, in design units. It settles from a small overshoot.
    private static final float[] OPEN = {
        96,119,161,211,257,296,339,364,379,388,394,397,398,397,395,394,393,392,391,390,390,390,389,389
    };

    private IslandMotion() {}

    // The shell, the optical scan and the response run on separate clocks.
    // An early result may finish the opening. Only a result can resolve the orbit.
    static final float TURN_MS = 380;
    // Until both pairs of corner tips meet they still describe a face.
    // Keep this part of the turn at its original speed on fast confirmations.
    static final int ORBIT_READY_MS = 580;
    static final float CRUISE = 72;

    static float glyphFrame(float age, float shell, boolean motion, boolean retry) {
        if (!motion) return shell;
        // Bring the face into focus while the shell is still opening. A retry
        // already has a visible lock: unfold it directly to the open brackets.
        float intro = retry ? WAIT : 42 + (age-100) * (WAIT-42) / (TURN_MS-100);
        float turn = WAIT + (age - TURN_MS) * FRAMES_PER_MS;
        float scan = age < TURN_MS ? intro : Math.min(CRUISE, turn);
        if (shell <= WAIT) return Math.max(shell, scan);
        // Blend the change of velocity when the confirmation overtakes the scan.
        float overlap = Math.max(0, 2 - Math.abs(shell-scan));
        return Math.max(shell,scan) + overlap*overlap*.125f*FocusMotion.ease(WAIT,WAIT+2,shell);
    }

    static float interruptedAge(float age, float elapsed) {
        // A result can arrive while the face is just starting to turn green.
        // Preserve that first frame and let the still-open corners close on
        // the shackle, without completing an extra turn during the recoil.
        float atImpact = age-elapsed;
        if (atImpact <= TURN_MS) return Math.min(age,TURN_MS);
        if (atImpact < TURN_MS+100)
            return TURN_MS + (age-TURN_MS)*(1-FocusMotion.ease(0,61,elapsed));
        // Integrate a smooth stop, retaining exactly 24 ms of momentum.
        float t = FocusMotion.clamp(elapsed/48);
        return atImpact + 48*t*(1-t*t*(1-.5f*t));
    }

    static long resultDuration(float scanAge) {
        return RESULT_MS + Math.max(0, Math.round(ORBIT_READY_MS - scanAge));
    }

    static float entrance(float age) {
        return Math.min(WAIT, FIRST + Math.max(0,age) * FRAMES_PER_MS);
    }

    static float frame(float age, boolean success, float elapsed, float duration, boolean motion) {
        if (!motion) return success ? CONFIRMED : WAIT;
        float result = elapsed - (duration - RESULT_MS);
        if (!success || result <= 0) return entrance(age);
        if (result < RESOLVE_MS) return WAIT + (SIGN-WAIT)*result/RESOLVE_MS;
        result -= RESOLVE_MS;
        if (result < WRITE_MS) return SIGN + (CONFIRMED-SIGN)*result/WRITE_MS;
        result -= WRITE_MS;
        if (result < HOLD_MS) return CONFIRMED + (CLOSE-CONFIRMED)*result/HOLD_MS;
        return Math.min(LAST, CLOSE + (LAST-CLOSE)*(result-HOLD_MS)/CLOSE_MS);
    }

    static float height(float frame) {
        if (frame <= CLOSE) return sample(OPEN, frame - FIRST);
        // Preserve the original capsule and top anchor. A single speed peak
        // replaces the small second acceleration in the sampled return.
        double t = Math.min(1, (frame-CLOSE)/(LAST-CLOSE));
        double s = 1-t;
        return (float)(96 + 293*s*s*s*s*s*(1 + 5*t + 15*t*t));
    }

    static float exposure(float frame) {
        // About a third of the interval between two reference samples. Drive the
        // edge softness from distance travelled, not the phone's frame interval.
        return Math.abs(height(frame+.17f) - height(frame-.17f));
    }

    static float sample(float[] values, float index) {
        if (index <= 0) return values[0];
        int i = (int)index;
        if (i >= values.length - 1) return values[values.length - 1];
        float a = values[i], b = values[i+1];
        float d = b - a, t = index - i, s = 1 - t;
        float left = i == 0 ? 0 : tangent(a - values[i-1], d);
        float right = i+2 == values.length ? 0 : tangent(d, values[i+2] - b);
        return a + d * t*t * (3 - 2*t) + t*s * (left*s - right*t);
    }

    private static float tangent(float a, float b) {
        return a * b <= 0 ? 0 : 2 * a * b / (a + b);
    }
}
