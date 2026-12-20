package com.yusd.pixel2dface;

import android.os.Build;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.View;

/** One semantic request per result. The platform owns intensity and the user's touch settings. */
final class ResultHaptics {
    private ResultHaptics() {}

    static void play(View host, boolean success) {
        if (host == null || !host.isShown() || !host.isHapticFeedbackEnabled()) return;
        int effect;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            effect = success ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.REJECT;
        } else {
            effect = success ? HapticFeedbackConstants.KEYBOARD_TAP : HapticFeedbackConstants.LONG_PRESS;
        }
        try {
            host.performHapticFeedback(effect);
        } catch (RuntimeException error) {
            // The app preview has no Xposed runtime. Neither surface should depend on a motor.
            Log.w("Pixel2DFace", "Unable to play result haptic", error);
        }
    }
}
