package com.yusd.pixel2dface;

import java.nio.ByteBuffer;

/** One lighting request per capture, based on real pixels before any RGB conversion. */
final class CaptureLighting {
    private final LumaPlane plane = new LumaPlane();
    private long firstFrameAt = -1;
    private long previousDarkAt = -1;
    private boolean requested;

    boolean needsLight(ByteBuffer pixels, int width, int height, int rowStride,
            int pixelStride, long capturedAt) {
        if (requested) return false;
        if (firstFrameAt < 0) firstFrameAt = capturedAt;
        // Observe the end of auto-exposure, but keep the full 350 ms settling interval.
        long elapsed = capturedAt - firstFrameAt;
        if (elapsed < 200) return false;
        plane.bind(pixels, width, height, rowStride, pixelStride);
        int sum = 0, visible = 0;
        try {
            for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) {
                int value = plane.sample(width * (.2f + .6f * (x + .5f) / 16f),
                        height * (.2f + .6f * (y + .5f) / 16f));
                sum += value;
                if (value >= 90) visible++;
            }
        } finally { plane.unbind(); }
        // A dark background around an already illuminated face does not need a flash.
        if (sum >= 42 * 256 || visible >= 26) {
            previousDarkAt = -1;
            return false;
        }
        boolean consecutive = previousDarkAt >= 0 && capturedAt > previousDarkAt
                && capturedAt - previousDarkAt <= 200;
        previousDarkAt = capturedAt;
        if (elapsed < 350 || !consecutive) return false;
        requested = true;
        return true;
    }

    /** Exposure ramps sometimes start with solid frames. No crop can have a
     * standard deviation greater than half the full luminance range. */
    static boolean isBlank(ByteBuffer pixels, int width, int height, int rowStride, int pixelStride) {
        LumaPlane.checkLayout(pixels, width, height, rowStride, pixelStride);
        int base = pixels.position();
        int low = pixels.get(base + (height / 2) * rowStride + (width / 2) * pixelStride) & 255;
        int high = low;
        // A normal image exits on the first few pixels. Only a blank candidate
        // needs the whole plane, including its edges and excluding row padding.
        for (int row = 0; row < height; row++) {
            int offset = base + row * rowStride;
            for (int col = 0; col < width; col++, offset += pixelStride) {
                int value = pixels.get(offset) & 255;
                low = Math.min(low, value);
                high = Math.max(high, value);
                if (high - low >= 2 * FrameQualityPolicy.MIN_CONTRAST - 1) return false;
            }
        }
        return true;
    }
}
