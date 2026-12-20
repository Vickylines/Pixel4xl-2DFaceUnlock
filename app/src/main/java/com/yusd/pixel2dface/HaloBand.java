package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.blend;
import static com.yusd.pixel2dface.FocusRibbon.mix;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

/**
 * Sample a turning field of points on either side of one continuous orbit.
 * Inner and outer rows drift past one another. A light travelling around the
 * field focuses individual rows into the confirmation stroke.
 */
final class HaloBand {
    private static final int COUNT = 100, SIDE = 4;
    private static final double TAU = 2*Math.PI;
    private final HaloPoints points = new HaloPoints(COUNT*(2*SIDE+1));
    private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path orbit = new Path();
    private final float[] xs = new float[COUNT], ys = new float[COUNT];

    HaloBand() {
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeJoin(Paint.Join.ROUND);
        for (int i=0; i<COUNT; i++) {
            xs[i] = (float)Math.cos(TAU*i/COUNT);
            ys[i] = (float)Math.sin(TAU*i/COUNT);
        }
    }

    void draw(Canvas c, float phase, float success, float arrest, int finish, float target) {
        double angle = TAU*phase;
        float x = (float)Math.sin(angle), y = -(float)Math.cos(angle);
        float seal = Math.max(arrest,ease(.065f,.58f,success));
        orbit.rewind();
        for (int row=-SIDE; row<=SIDE; row++) {
            float v = row/(float)SIDE;
            // Drift by a whole number of samples, so even the fastest
            // latitude has exactly the same neighbours at the loop boundary.
            double shift = TAU/COUNT*(row*.382f+phase*9+1.27f*Math.sin(angle+v*1.42f));
            float ca = (float)Math.cos(shift), sa = (float)Math.sin(shift);
            float cv = (float)Math.cos(1.32f*v), sv = (float)Math.sin(1.32f*v);
            // Keep the cold-to-warm transition out of the mint confirmation range.
            int blue = blend(0xff576df4,0xff58e2ff,.5f+.5f*v);
            int gold = blend(0xffff795e,0xffffdeb0,.5f+.5f*v);
            for (int i=0; i<COUNT; i++) {
                float u = xs[i]*ca-ys[i]*sa, w = ys[i]*ca+xs[i]*sa;
                float near = u*x+w*y, side = w*x-u*y;
                float sin2 = 2*u*w, cos2 = u*u-w*w;
                float crest = sin2*x-cos2*y;
                float behind = cos2*x+sin2*y;
                float wave = crest*cv+behind*sv;
                float roll = u*crest+w*behind;
                float depth = .5f + .5f*(side*cv + near*sv);
                float hot = ease(.48f,.998f,near);
                float pulse = ease(.28f,.985f,-near);
                float start = .034f+.081f*(1-near)+.027f*v;
                float join = Math.max(arrest,ease(start,.39f+start,success));
                float center = 22.27f + 1.24f*side + .56f*roll;
                float spread = (4.36f+1.08f*behind)*v;
                float radius = mix(center+spread + 1.86f*wave*(1-v*v),target,join);
                float px = u*radius, py = w*radius;
                if (row == 0) {
                    if (i == 0) orbit.moveTo(px,py);
                    else orbit.lineTo(px,py);
                }
                if (join >= .97f) continue;
                float twinkle = .5f+.5f*wave;
                int tint = blend(blue,gold,ease(-.21f,.65f,near+.33f*wave));
                tint = blend(tint,0xfff5fbff,(.11f+.86f*hot)*(.39f+.61f*twinkle));
                float size = .25f+.26f*twinkle+.11f*depth+.115f*hot;
                float light = .43f+.25f*depth+.19f*twinkle+.13f*hot;
                float glint = ease(.62f,1,pulse*twinkle);
                int color = blend(blend(tint,0xffbcfaff,glint),finish,join);
                float fade = light*(1-ease(.56f,.97f,join));
                points.add(px,py,size*(1-.17f*join),color,fade*(.91f+.19f*depth));
            }
        }
        points.draw(c);
        orbit.close();
        stroke.setStrokeWidth(mix(.55f,LockGlyph.CIRCLE_WIDTH,seal));
        stroke.setColor(blend(0xffabecff,finish,seal));
        stroke.setAlpha(Math.round(mix(148,255,seal)));
        c.drawPath(orbit,stroke);
    }
}
