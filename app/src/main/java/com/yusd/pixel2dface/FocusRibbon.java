package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;

/** Four reticle corners join before their shared rim folds into an optical loop. */
final class FocusRibbon {
    static final float RIM_RADIUS = 23.2f;
    static final float RIM_WIDTH = 1.9f;
    private final Path corner = new Path();
    private final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final FocusWeave weave = new FocusWeave();

    FocusRibbon() {
        ink.setStyle(Paint.Style.STROKE);
        ink.setStrokeJoin(Paint.Join.ROUND);
        ink.setStrokeCap(Paint.Cap.ROUND);
    }

    static float returningRim(float turn) { return 1 - ease(.92f,1,turn); }

    void draw(Canvas canvas, float turn, float phase, int color, float seal, float retained, float arrest,
            float square) {
        float round = ease(0,.078f,turn)*returningRim(turn);
        if (turn >= .92f) round = Math.max(round,retained);
        round = mix(mix(round,1,seal),1,arrest);
        float radius = mix(RIM_RADIUS,LockGlyph.CIRCLE/.875f,arrest);
        float width = mix(mix(2.16f,RIM_WIDTH,round),LockGlyph.CIRCLE_WIDTH/.875f,arrest);
        color = blend(color,Color.WHITE,arrest);
        float open = ease(.078f,.235f,turn)*(1-ease(.764f,.92f,turn))*(1-arrest);
        if (open > 0) {
            weave.draw(canvas,turn,open,radius,width,color);
        } else if (round >= 1) {
            ink.setStrokeWidth(width);
            ink.setColor(color);
            // The shot is in focus. Recover the corner radius of the original
            // viewfinder without opening its four gaps for a second time.
            float bend = mix(radius,12.7f,square);
            canvas.drawRoundRect(-radius,-radius,radius,radius,bend,bend,ink);
        } else {
            brackets(canvas,phase,color,round,radius,width);
        }
    }

    private void brackets(Canvas canvas, float phase, int color, float round, float radius, float width) {
        double a = 2*Math.PI*phase;
        float sway = (float)Math.sin(a);
        float half = 22.9f + 1.15f*sway;
        float side = mix(half,radius,round);
        float gap = (8.35f-1.2f*sway)*(1-round);
        float joint = (half-11)*(1-round);
        float handle = mix(half-4.92f,.552285f*radius,round);
        corner.rewind();
        corner.moveTo(-side,-gap);
        corner.lineTo(-side,-joint);
        corner.cubicTo(-side,-handle,-handle,-side,-joint,-side);
        corner.lineTo(-gap,-side);
        int save = canvas.save();
        canvas.rotate(4*sway*(1-round));
        ink.setStrokeWidth(width);
        for (int i=0; i<4; i++) {
            float incidence = (float)Math.cos(a-i*Math.PI/2);
            int tint = blend(0xff77bcff,0xffff9ccf,.5f+.5f*incidence);
            ink.setColor(blend(color,tint,.84f*(1-round)));
            canvas.drawPath(corner,ink);
            canvas.rotate(90);
        }
        canvas.restoreToCount(save);
    }

    static int blend(int from, int to, float t) {
        return Color.rgb(Math.round(mix(Color.red(from), Color.red(to), t)),
                Math.round(mix(Color.green(from), Color.green(to), t)),
                Math.round(mix(Color.blue(from), Color.blue(to), t)));
    }

    static float mix(float a, float b, float t) { return a + (b - a) * t; }
}
