package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

/** Feed the actual recognition engine before timing any passive rejection. */
public final class PassiveMismatchTest {
    private static final FrameQualityPolicy.Sample CLEAR = sample(0, 110, .97f);
    private final EmbeddingIdentity model = new EmbeddingIdentity(vector(0), .24f);
    private final RecognitionEngine engine = new RecognitionEngine(model, .20f);
    private final long session = engine.beginSession(0);
    private final PassiveUnlockFailurePolicy policy = new PassiveUnlockFailurePolicy();

    private static FrameQualityPolicy.Sample sample(float yaw, float brightness, float eyes) {
        return new FrameQualityPolicy.Sample(1, eyes, eyes, .18f, .18f, yaw, 0, 0,
                .35f, .1f, .1f, brightness, 32, 12);
    }

    private static float[] vector(float distance) {
        float[] value = new float[EmbeddingIdentity.DIMENSIONS];
        value[0] = 1 - distance;
        value[1] = (float) Math.sqrt(1 - value[0] * value[0]);
        return value;
    }

    private boolean miss(long t, FrameQualityPolicy.Sample sample, float distance) {
        RecognitionEngine.Decision decision = engine.recognize(session, t, t + 60, sample,
                vector(distance), null);
        assertEquals(FrameQualityPolicy.Reason.IDENTITY_MISMATCH, decision.reason);
        assertFalse(decision.votes.confirmed);
        return policy.shouldStopAfterComparison(decision, sample, model.maximumThreshold(), t);
    }

    @Test public void consistentMissRequiresTimeAndTwoFullWindows() {
        for (long t = 0; t < 2400; t += 100) assertFalse(miss(t, CLEAR, .5f));
        assertTrue(miss(2400, CLEAR, .5f));
    }

    @Test public void slowFramesCannotShortenMinimumObservationCount() {
        for (int i = 0; i < 11; i++) assertFalse(miss(300L * i, CLEAR, .5f));
        assertTrue(miss(3300, CLEAR, .5f));
    }

    @Test public void giveNearMatchesAndPoorFramesTheFullSession() {
        long time = 0;
        for (int i = 0; i < 30; i++, time += 100) assertFalse(miss(time, CLEAR, .22f));
        for (FrameQualityPolicy.Sample sample : new FrameQualityPolicy.Sample[]{
                sample(16, 110, .97f), sample(0, 24, .97f), sample(0, 110, .80f)}) {
            for (int i = 0; i < 30; i++, time += 100) assertFalse(miss(time, sample, .6f));
        }
    }

    @Test public void interruptedEvidenceCannotJoinAcrossAGapRejectionOrBlink() {
        for (long t = 0; t < 2400; t += 100) assertFalse(miss(t, CLEAR, .5f));
        assertFalse(miss(2700, CLEAR, .5f));
        for (long t = 2800; t < 5100; t += 100) assertFalse(miss(t, CLEAR, .5f));
        policy.breakContinuity();
        for (long t = 5100; t < 7500; t += 100) assertFalse(miss(t, CLEAR, .5f));
        assertFalse(policy.shouldStop(FrameQualityPolicy.Reason.EYES_CLOSED, 7500));
        assertFalse(miss(7600, CLEAR, .5f));
    }

    @Test public void genuineFaceArrivingAtDeadlineStillNeedsItsOwnFreshVotes() {
        for (long t = 0; t < 2400; t += 100) assertFalse(miss(t, CLEAR, .5f));
        for (int i = 0; i < 4; i++) {
            long t = 2400 + i * 100;
            RecognitionEngine.Decision decision = engine.recognize(session, t, t + 60,
                    CLEAR, vector(.03f), null);
            assertFalse(policy.shouldStopAfterComparison(decision, CLEAR, model.maximumThreshold(), t));
            assertEquals(i + 1, decision.votes.matches);
            assertEquals(i == 3, decision.votes.confirmed);
        }
    }
}
