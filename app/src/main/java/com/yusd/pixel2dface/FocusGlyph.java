package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.clamp;
import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.blend;
import static com.yusd.pixel2dface.FocusRibbon.mix;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

/** The face follows the rolling light. Its smile becomes the first stroke in the sealed reticle. */
final class FocusGlyph {
    private static final int WHITE = 0xfff2edff;
    private static final int MARK_GREEN = 0xff70f6c6;
    private static final int INK = 0xff0b1320;
    private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final FocusRibbon ribbon = new FocusRibbon();
    private final FocusCheckmark checkmark = new FocusCheckmark(INK);
    private final LockGlyph lock = new LockGlyph();

    FocusGlyph() {
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeCap(Paint.Cap.ROUND);
        line.setStrokeJoin(Paint.Join.ROUND);
    }

    void draw(Canvas canvas, float startPhase, float elapsed, float rejected, float lockScale) {
        if (rejected >= .46f) {
            float closed = ease(.46f,1,rejected);
            float size = mix(1,lockScale,closed);
            canvas.scale(size,size);
            lock.fromCircle(canvas,closed,blend(WHITE,0xffffffff,closed));
            return;
        }
        canvas.scale(.875f,.875f);
        float turn = FocusMotion.scanTurn(startPhase);
        float landed = 0, retainedRim = 0;
        if (elapsed > 0) {
            retainedRim = FocusRibbon.returningRim(turn);
            long remaining = FocusMotion.remainingTurnMs(startPhase);
            turn = FocusMotion.resultTurn(startPhase, remaining == 0 ? 1 : clamp(elapsed / remaining), remaining);
            landed = elapsed - remaining;
        }
        float cue = ease(0, 126, elapsed);
        float seal = cue * ease(.80f, .932f, turn);
        float fold = FocusMotion.fold(turn);
        float response = cue * ease(-122, 176, landed);
        float arrest = ease(0,.46f,rejected);
        int tone = blend(WHITE, MARK_GREEN, response);
        float phase = (startPhase + elapsed / FocusMotion.CYCLE_MS)%1;
        float square = ease(126,325,landed);
        ribbon.draw(canvas,turn,phase,tone,seal,retainedRim,arrest,square);
        float opacity = (1 - ease(.12f,.94f,fold)) * (1-arrest);
        if (opacity <= 0) return;
        double angle = 2*Math.PI*turn;
        float offset = (float)Math.sin(angle);
        float attention = (1-cue)*(1-arrest);
        float sway = (float)Math.sin(2*Math.PI*phase)*attention;
        float nod = ease(.687f,.769f,phase)*(1-ease(.769f,.94f,phase))*attention;
        float blink = ease(.718f,.755f,phase)*(1-ease(.755f,.82f,phase))*attention;
        int save = canvas.save();
        canvas.translate(9.7f*offset*(.26f+.74f*fold)+1.63f*sway,-2.3f*fold+1.35f*nod);
        canvas.rotate(13*offset+4*sway);
        canvas.scale(Math.max(.18f,(float)Math.cos(angle)),1-.073f*nod);
        drawFeatures(canvas,tone,opacity,response,landed,cue,blink);
        canvas.restoreToCount(save);
    }

    private void drawFeatures(Canvas canvas, int color, float opacity, float smile, float landed, float cue, float blink) {
        float eyeY = -6.05f - .16f * smile;
        float eyeHalf = 1.65f - .27f * smile;
        float release = cue * ease(-6, 118, landed);
        if (release < 1) {
            eyeHalf = mix(eyeHalf,.4f,release)*(1-blink);
            path.rewind();
            for (int i=-1; i<=1; i+=2) {
                float eye = i*7.35f;
                path.moveTo(eye-1.26f*blink,eyeY-eyeHalf);
                path.quadTo(eye,eyeY-.83f*blink,eye+1.26f*blink,eyeY+eyeHalf);
            }
            stroke(canvas,color,2.52f-.53f*blink,opacity*(1-release));
        }
        float nose = 1 - cue * ease(-22, 93, landed);
        if (nose > 0) {
            path.rewind();
            path.moveTo(.66f, -5.2f);
            path.lineTo(.66f, 1.13f);
            path.quadTo(.66f, 3.24f, -1.5f, 3.24f);
            path.lineTo(-2.6f, 3.24f);
            stroke(canvas, color, 2, opacity * nose);
        }
        drawMouth(canvas, color, opacity, smile, cue * ease(-18, 126, landed), landed);
    }

    private void drawMouth(Canvas canvas, int color, float opacity, float smile, float gather, float landed) {
        float cheekX = 8 + .55f * smile, cheekY = 8 - 1.10f * smile;
        float lowY = 11.5f + .18f * smile;
        if (gather == 0) {
            path.rewind();
            path.moveTo(-cheekX, cheekY);
            path.cubicTo(mix(-cheekX, 0, .225f), mix(cheekY, lowY, 5f / 7f),
                    mix(-cheekX, 0, .60f), lowY, 0, lowY);
            path.cubicTo(.40f * cheekX, lowY, .775f * cheekX, mix(lowY, cheekY, 2f / 7f), cheekX, cheekY);
            stroke(canvas, color, 2.1f, opacity);
            return;
        }
        checkmark.draw(canvas, blend(color, 0xffc7fbeb, .21f * gather), opacity,
                cheekX, cheekY, lowY, gather, landed);
    }

    private void stroke(Canvas canvas, int color, float width, float opacity) {
        setLine(INK, width + 1.35f, .65f * opacity);
        canvas.drawPath(path, line);
        setLine(color, width, opacity);
        canvas.drawPath(path, line);
    }

    private void setLine(int color, float width, float opacity) {
        line.setColor((color & 0x00ffffff) | (Math.round(255 * opacity) << 24));
        line.setStrokeWidth(width);
    }
}
