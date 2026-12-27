package com.yusd.pixel2dface;

/** Geometry for the static part of a trace, built once per layout. A blue peak
 * and a shorter over-budget sample can occupy the same screen column. */
final class FrameBars {
    final float[] all, late;

    FrameBars(FrameTrace trace, int left, int width, float top, float base, long ceiling) {
        long[] peak = new long[width+1], over = new long[width+1];
        for (FrameTrace.Frame frame : trace.frames) {
            int column = Math.round(width * (frame.position / (float)trace.clip.end));
            peak[column] = Math.max(peak[column],frame.total);
            if (frame.late()) over[column] = Math.max(over[column],frame.total);
        }
        all = lines(peak,left,top,base,ceiling);
        late = lines(over,left,top,base,ceiling);
    }

    private static float[] lines(long[] heights, int left, float top, float base, long ceiling) {
        int count = 0;
        for (long value : heights) if (value > 0) count++;
        float[] data = new float[4*count];
        int at = 0;
        for (int x=0; x<heights.length; x++) {
            if (heights[x] == 0) continue;
            data[at++] = left+x;
            data[at++] = base;
            data[at++] = left+x;
            data[at++] = base - (base-top) * (heights[x] / (float)ceiling);
        }
        return data;
    }
}
