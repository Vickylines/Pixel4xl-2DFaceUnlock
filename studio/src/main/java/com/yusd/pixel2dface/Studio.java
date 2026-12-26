package com.yusd.pixel2dface;

import com.yusd.graphics.Drawing.Canvas;
import org.teavm.jso.JSExport;

/** Stateless seeking with one retained renderer per visible artwork. */
public final class Studio {
    private static final DemoTimeline frame = new DemoTimeline();
    private static final LockscreenStyleRenderer[] styles = new LockscreenStyleRenderer[AnimationStyle.COUNT];
    private static float typeScale = 1;

    @JSExport
    public static void textScale(float scale) {
        typeScale = scale;
        java.util.Arrays.fill(styles, null);
    }

    @JSExport
    public static int readyAfter() { return FocusFailure.RETRY_READY_MS; }

    @JSExport public static int islandConfirmation() { return IslandMotion.RESULT_MS; }
    @JSExport public static int focusConfirmation() { return (int)FocusMotion.resultDuration(1, false); }

    @JSExport
    public static String label(int n) { return AnimationStyle.name(AnimationStyle.at(n)); }

    @JSExport
    public static int cycle(int n) { return (int)AnimationStyle.cycle(AnimationStyle.at(n)); }

    @JSExport
    public static void sample(int n, int t, int failure, int retry, int success, boolean motion) {
        frame.sample(AnimationStyle.at(n), t, motion, failure, retry, success);
    }

    @JSExport public static int state() { return frame.state; }
    @JSExport public static float phase() { return frame.phase; }
    @JSExport public static float progress() { return frame.progress; }
    @JSExport public static float age() { return frame.age; }
    @JSExport public static float duration() { return frame.duration; }
    @JSExport public static float retryFrom() { return frame.retryFrom; }

    @JSExport
    public static void draw(Canvas canvas, int n, boolean motion, float pull) {
        if (styles[n] == null)
            styles[n] = new LockscreenStyleRenderer(typeScale,AnimationStyle.at(n));
        int saved = canvas.save();
        styles[n].draw(canvas,frame.state,frame.phase,frame.progress,frame.age,frame.duration,
                true,frame.retryFrom,pull,motion);
        canvas.restoreToCount(saved);
    }
}
