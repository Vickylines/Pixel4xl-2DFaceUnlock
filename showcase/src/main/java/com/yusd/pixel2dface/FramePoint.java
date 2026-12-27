package com.yusd.pixel2dface;

/** Every style is matched directly against the last frame chosen by the user. */
final class FramePoint {
    final FrameTrace source;
    final int index;
    final int time;

    FramePoint(FrameTrace source, int index) {
        this.source = source;
        this.index = index;
        time = source.frames[index].position;
    }

    static final class Gap {
        final FramePoint point;
        final FrameTrace other;
        final int distance;

        Gap(FramePoint point, FrameTrace other, int distance) {
            this.point = point;
            this.other = other;
            this.distance = distance;
        }
    }

    static Gap widest(FrameTrace source, FrameTrace[] traces) {
        int maximum = 0, at = 0;
        FrameTrace target = null;
        for (FrameTrace trace : traces) {
            if (trace == null || trace == source) continue;
            for (int i = 0; i < source.frames.length; i++) {
                int ms = source.frames[i].position;
                int delta = Math.abs(trace.frames[trace.nearest(ms)].position - ms);
                if (delta > maximum) {
                    maximum = delta;
                    at = i;
                    target = trace;
                }
            }
        }
        return target == null ? null : new Gap(new FramePoint(source, at), target, maximum);
    }

    int match(FrameTrace trace) {
        // Two consecutive samples can have the same animation time.
        return source == trace ? index : trace.nearest(time);
    }
}
