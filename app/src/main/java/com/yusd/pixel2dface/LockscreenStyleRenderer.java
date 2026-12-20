package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.FocusMotion.ease;
import static com.yusd.pixel2dface.FocusRibbon.mix;
import static com.yusd.pixel2dface.UnlockFaceAnimationView.FAILURE;
import static com.yusd.pixel2dface.UnlockFaceAnimationView.SUCCESS;

import android.graphics.Canvas;

/** One presentation for the chooser, the preview and the native keyguard overlay. */
final class LockscreenStyleRenderer {
    private static final float RETRACT_MS = 116, CLOSE_MS = 186, REOPEN_MS = 322;
    private final FocusGlyph focus;
    private final FocusFailure failure;
    private final IslandSurface surface = new IslandSurface();
    private final FaceHalo halo;
    private final IslandGlyph island;
    private final PadlockGlyph padlock;

    LockscreenStyleRenderer(float fontScale, int style) {
        halo = style == AnimationStyle.FACE ? new FaceHalo() : null;
        focus = style == AnimationStyle.FOCUS ? new FocusGlyph() : null;
        island = style == AnimationStyle.ISLAND ? new IslandGlyph() : null;
        padlock = style == AnimationStyle.PADLOCK ? new PadlockGlyph() : null;
        failure = new FocusFailure(fontScale);
    }

    float hintWidth(boolean retry) { return failure.pillWidth(retry); }
    float hintY() { return island != null ? IslandSurface.TOP + 21f : 0; }

    void draw(Canvas canvas, int state, float phase, float progress, float age, float duration,
            boolean retry, float retryFrom, float drag, boolean motion) {
        boolean failed = state == FAILURE, confirmed = state == SUCCESS;
        boolean returning = retryFrom >= 0;
        float elapsed = progress * duration;
        float frame = island == null ? 0 : IslandMotion.frame(age, confirmed, elapsed, duration, motion);
        // A retry already has a visible shell. Never restart from the small top capsule.
        if (returning && island != null) frame = Math.max(frame, IslandMotion.WAIT);
        canvas.translate(0, -3.5f * drag);
        canvas.scale(1 + .014f * drag, 1 - .048f * drag);
        float enter = failed ? ease(154,616,elapsed) : 0;
        float leave = returning ? 1 - ease(25,360,age) : 0;
        float discAlpha = failed ? ease(18,168,elapsed) : 0;
        float surfaceFrame = frame;
        if (island != null && confirmed && motion && !returning && frame < IslandMotion.CLOSE)
            surfaceFrame = IslandMotion.entrance(age);
        float y = drawShell(canvas,surfaceFrame,enter,leave,retryFrom,retry,discAlpha);
        canvas.translate(0,y);
        if (failed) {
            float impact = FocusMotion.lockOffset(elapsed) * (padlock == null ? 1 : .65f);
            canvas.translate(impact,0);
            canvas.rotate(.62f*impact,0,8);
        }

        // Fold the old caption in before releasing its lock. No clip or
        // overlapping images on the frame where the finger leaves the screen.
        if (returning && age < RETRACT_MS) {
            failure.draw(canvas,retryFrom,true,1-ease(0,RETRACT_MS,age),padlock != null);
            return;
        }
        if (failed && elapsed >= CLOSE_MS) {
            failure.draw(canvas,elapsed,retry,1,padlock != null);
            return;
        }
        float closed = returning ? 1-ease(RETRACT_MS,REOPEN_MS,age) : 0;
        if (failed) {
            // A very early rejection can precede the appearance of the face.
            float end = island != null && !returning ? mix(106,CLOSE_MS,ease(100,410,age-elapsed)) : CLOSE_MS;
            closed = mix(closed,1,ease(12,end,elapsed));
        }
        float scale = returning ? mix(FocusFailure.COMPACT_SCALE,1,ease(RETRACT_MS,CLOSE_MS,age)) : 1;
        if (island != null) {
            canvas.scale(IslandSurface.UNIT,IslandSurface.UNIT);
            float glyphAge = failed ? IslandMotion.interruptedAge(age,elapsed) : age;
            island.draw(canvas,frame,surfaceFrame,glyphAge,motion,closed,scale,returning);
        } else if (halo != null) {
            halo.draw(canvas,phase,confirmed ? progress : 0,closed,scale);
        } else if (focus != null) {
            focus.draw(canvas,phase,confirmed ? elapsed : 0,closed,scale);
        } else {
            float release = confirmed ? elapsed : 0;
            if (returning) release *= ease(RETRACT_MS,250,age);
            padlock.draw(canvas,phase,release,closed,motion);
        }
    }

    private float drawShell(Canvas c, float frame, float enter, float leave, float retryFrom, boolean retry, float discAlpha) {
        float height = halo != null ? 65 : padlock != null ? 32 : 73;
        float width = height, y = 0, radius = focus != null ? 21 : height/2;
        if (island != null) {
            float measured = IslandMotion.height(frame);
            float open = (measured-96)/(389-96);
            height = measured * IslandSurface.UNIT;
            width = mix(327,380,open) * IslandSurface.UNIT;
            y = IslandSurface.TOP - 1.9f*open + height/2;
            radius = mix(48,117,open) * IslandSurface.UNIT;
        }
        float fromHint = ease(154,616,retryFrom) * leave;
        float stretch = mix(fromHint,1,enter);
        // A second, terminal rejection can arrive while the longer retry
        // caption is still disappearing. Each width has its own start time.
        width = mix(mix(width,hintWidth(true),fromHint),hintWidth(retry),enter);
        height = mix(height,42,stretch);
        y = mix(y,hintY(),stretch);
        radius = mix(radius,21,stretch);
        if (island != null) {
            surface.drawIsland(c,width,height,y,radius,IslandMotion.exposure(frame)*(1-stretch));
        } else if (padlock == null) {
            surface.draw(c,width,height,y,radius);
        } else if (stretch > 0 || discAlpha > 0) {
            float alpha = Math.max(discAlpha,ease(0,.4f,stretch));
            int save = alpha < 1 ? c.saveLayerAlpha(-88,-44,88,44,Math.round(255*alpha)) : c.save();
            surface.draw(c,width,height,y,radius);
            c.restoreToCount(save);
        }
        return y;
    }
}
