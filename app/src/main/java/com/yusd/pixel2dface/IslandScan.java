package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.blend;

import android.graphics.Canvas;

/** The silver face at the start of a scan. Its features lead the frame
 * slightly in depth as the four corners bend into the two rotating rings. */
final class IslandScan {
    private static final double TAU = 2 * Math.PI;
    private float amount, x, y, yaw, pitch;
    private float xx, xy, yy;
    private float light;
    float projectedX, projectedY;

    void pose(float age, float frame, boolean motion, float lock) {
        amount = motion ? (1 - ease(0, .23f, lock)) * ease(52.4f, 60, frame) * (1 - ease(62, 66, frame)) : 0;
        if (amount == 0) return;
        double angle = TAU * (age % IslandMotion.CYCLE_MS) / IslandMotion.CYCLE_MS - 3.85;
        angle += .09 * Math.sin(2 * angle);
        x = (float) Math.cos(angle);
        y = (float) Math.sin(angle);
        // Foreshorten the plane in the direction it faces.
        yaw = .40f * x * amount;
        pitch = .28f * y * amount;
        xx = 1 - .5f * yaw * yaw;
        xy = -.5f * yaw * pitch;
        yy = 1 - .5f * pitch * pitch;
    }

    boolean active() { return amount > 0; }

    void aim(Canvas canvas) {
        if (active()) {
            canvas.translate(33 * yaw, 27 * pitch);
            canvas.skew(xy, xy * .6f);
            canvas.scale(xx, yy);
        }
    }

    int faceColor() {
        return blend(IslandGlyph.SILVER, 0xffdae5ef, amount * .70f);
    }

    // The base coordinates are the original four corners, before the orbit folds.
    // Measure the light there, so it moves along the material even as it bends.
    void project(float a, float b) {
        float along = (a*x + b*y) / (float) Math.sqrt(a*a + b*b);
        light = ease(.025f, 1, along);
        float focus = amount * light;
        float sx = a * (1 - .044f * focus);
        float sy = b * (1 - .044f * focus);
        // Reach into the open gap on the illuminated side. Never close the frame.
        sx *= 1 - .43f * focus * (1 - ease(39, 73, Math.abs(a)));
        sy *= 1 - .43f * focus * (1 - ease(39, 73, Math.abs(b)));
        projectedX = xx*sx + xy*sy + 9*yaw;
        projectedY = xy*sx + yy*sy + 9*pitch;
    }

    float thickness() { return 1 + .17f * light * amount; }
    float reflection() { return amount * (.08f + .92f * light * light); }
}
