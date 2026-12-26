package com.yusd.pixel2dface;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** Run the shared timeline on the JVM independently of the browser compiler. */
public final class MotionReference {
    private static void emit(BufferedWriter out, String scenario, int style, int t,
            int fail, int retry, int success, boolean motion) throws IOException {
        DemoTimeline f = new DemoTimeline();
        f.sample(AnimationStyle.at(style), t, motion, fail, retry, success);
        out.write(scenario + "," + style + "," + t + "," + fail + "," + retry + "," + success + ","
                + (motion ? 1 : 0) + "," + f.state + "," + f.phase + "," + f.progress + ","
                + f.age + "," + f.duration + "," + f.retryFrom);
        out.newLine();
    }

    public static void main(String[] args) throws IOException {
        try (BufferedWriter out = Files.newBufferedWriter(Path.of(args[0]))) {
            out.write("scenario,style,ms,failure,retry,success,motion,state,phase,progress,age,duration,retryFrom");
            out.newLine();
            for (int i = 0; i < AnimationStyle.COUNT; i++) {
                for (int ms = 0; ms <= DemoTimeline.END; ms++) {
                    emit(out, "default", i, ms, DemoTimeline.FAILURE, DemoTimeline.RETRY,
                            DemoTimeline.SUCCESS, true);
                }
                for (int ms = 0; ms <= 4080; ms++) {
                    emit(out, "instant", i, ms + 319, -1, -1, ms, true);
                }
                for (int ms = 0; ms <= 3400; ms++) {
                    emit(out, "overlap", i, ms, 89, 89 + FocusFailure.RETRY_READY_MS,
                            89 + FocusFailure.RETRY_READY_MS, true);
                }
                for (int ms = 38000; ms >= 0; ms -= 19) {
                    emit(out, "backward", i, ms, 12000, 24000, 36000, true);
                    emit(out, "static", i, ms, 12000, 24000, 36000, false);
                }
            }
        }
    }
}
