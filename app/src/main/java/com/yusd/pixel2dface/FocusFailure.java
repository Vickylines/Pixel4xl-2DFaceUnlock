package com.yusd.pixel2dface;

import android.graphics.BlendMode;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.Typeface;

/** The lock stays closed as it shakes, gets smaller and makes room for the swipe hint. */
final class FocusFailure {
    static final String SWIPE_HINT = "上滑重试";
    static final String PASSCODE_HINT = "输入密码";
    static final float COMPACT_SCALE = .56f;
    static final int RETRY_READY_MS = 650;
    static final int HINT_HOLD_MS = 5200;
    private static final float HALF_WIDTH = LockGlyph.HALF_WIDTH;
    private static final float GAP = 5.5f;
    // The view is 176 units wide. Leave room for the swipe stretch and keyline.
    private static final float MAX_PILL = 170f;
    private static final float INSETS = 26f + 2 * HALF_WIDTH * COMPACT_SCALE + GAP;
    private static final float MAX_LABEL = MAX_PILL - INSETS;
    private final LockGlyph lock = new LockGlyph();
    private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    private final LinearGradient revealEdge = new LinearGradient(0, 0, 1, 0,
            Color.WHITE, 0x00ffffff, Shader.TileMode.CLAMP);
    private final Paint edgeMask = new Paint(Paint.DITHER_FLAG);
    private final Matrix revealMatrix = new Matrix();
    private final float retryWidth, passcodeWidth, baseline;

    FocusFailure(float fontScale) {
        text.setTypeface(Typeface.create(Typeface.DEFAULT, 500, false));
        // Keep the caption inside the 42-unit shell even at the largest system text size.
        text.setTextSize(Math.min(24f, 17f * fontScale));
        float desired = Math.max(text.measureText(SWIPE_HINT), text.measureText(PASSCODE_HINT));
        if (desired > MAX_LABEL) text.setTextSize(text.getTextSize() * MAX_LABEL / desired);
        retryWidth = text.measureText(SWIPE_HINT);
        passcodeWidth = text.measureText(PASSCODE_HINT);
        Paint.FontMetrics metrics = text.getFontMetrics();
        baseline = -.5f * (metrics.ascent + metrics.descent);
        text.setColor(Color.WHITE);
        edgeMask.setShader(revealEdge);
        edgeMask.setBlendMode(BlendMode.DST_IN);
    }

    float pillWidth(boolean retry) {
        // Android can round each glyph advance separately at larger font scales.
        return Math.min(MAX_PILL, INSETS + (retry ? retryWidth : passcodeWidth));
    }

    void draw(Canvas canvas, float elapsed, boolean retry, float unfold, boolean compact) {
        String hint = retry ? SWIPE_HINT : PASSCODE_HINT;
        float labelWidth = retry ? retryWidth : passcodeWidth;
        float travel = FocusMotion.hintTravel(elapsed) * unfold;
        float scale = compact ? COMPACT_SCALE : FocusMotion.lockScale(elapsed);
        float x = -.5f * (labelWidth + GAP) * travel;
        int saved = canvas.save();
        canvas.translate(x, 0);
        canvas.scale(scale, scale);
        lock.draw(canvas, 1, Color.WHITE, 1);
        canvas.restoreToCount(saved);

        float reveal = FocusMotion.ease(.17f, 1, travel);
        if (reveal == 0) return;
        float left = x + HALF_WIDTH * scale + GAP * travel;
        if (reveal >= 1) {
            canvas.drawText(hint, left, baseline, text);
            return;
        }
        // Mask the reveal edge after drawing. A shader on the text itself also
        // tints its shadow, making already-visible characters bloom as they move.
        float width = labelWidth * reveal, right = left + width;
        float feather = Math.min(7.5f, width) * (1 - FocusMotion.ease(.84f, 1, reveal));
        revealMatrix.setScale(Math.max(.01f, feather), 1);
        revealMatrix.postTranslate(right - feather, 0);
        revealEdge.setLocalMatrix(revealMatrix);
        int labelAlpha = Math.round(255 * FocusMotion.ease(.17f, .70f, travel));
        saved = canvas.save();
        canvas.clipRect(left - 2, -26, right, 26);
        canvas.saveLayerAlpha(left - 2, -26, right, 26, labelAlpha);
        canvas.drawText(hint, left, baseline, text);
        canvas.drawRect(right - feather, -26, right, 26, edgeMask);
        canvas.restoreToCount(saved);
    }
}
