package com.yusd.pixel2dface;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.FrameLayout;
import androidx.core.content.ContextCompat;

/** Prepare an inert lockscreen window early; attach only after consuming the private grant. */
final class UnlockCameraHost {
    private final Activity activity;
    private final String token;
    private final Runnable dismiss;
    private final Handler main = new Handler(Looper.getMainLooper());
    private BroadcastReceiver receiver;
    private BroadcastReceiver cancelReceiver;
    private boolean closed;
    private boolean prepared;
    private boolean attached;
    private int readyAttempts;
    private final Runnable exitWatcher = new Runnable() {
        @Override public void run() {
            if (closed || activity.isFinishing() || activity.isDestroyed()) return;
            KeyguardManager keyguard = activity.getSystemService(KeyguardManager.class);
            // Weak authentication can make isDeviceLocked=false while the lock screen
            // still awaits a swipe. Keep the host until the keyguard itself also exits.
            if (keyguard == null || (!keyguard.isDeviceLocked() && !keyguard.isKeyguardLocked())) dismiss.run();
            else main.postDelayed(this, 80);
        }
    };

    UnlockCameraHost(Activity activity, String token, Runnable dismiss) {
        this.activity = activity; this.token = token; this.dismiss = dismiss;
    }

    /** Prepare the window and cancellation listeners before asynchronous model loading. */
    boolean prepareWindow() {
        if (closed) return false;
        if (prepared) return true;
        activity.setShowWhenLocked(true);
        // Recognition follows an existing wake; it must never undo the user's sleep request.
        activity.setTurnScreenOn(false);
        activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
        activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND
                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        activity.getWindow().setStatusBarColor(Color.TRANSPARENT);
        activity.getWindow().setNavigationBarColor(Color.TRANSPARENT);
        FrameLayout content = new FrameLayout(activity);
        content.setBackgroundColor(Color.TRANSPARENT);
        activity.setContentView(content);
        WindowManager.LayoutParams attributes = activity.getWindow().getAttributes();
        attributes.width = 1; attributes.height = 1; attributes.gravity = Gravity.TOP | Gravity.START;
        attributes.x = 0; attributes.y = 0; attributes.dimAmount = 0; attributes.alpha = 0;
        activity.getWindow().setAttributes(attributes);
        activity.getWindow().setLayout(1, 1);
        try {
            registerListeners();
            prepared = true;
            return true;
        } catch (SecurityException | IllegalArgumentException | IllegalStateException unavailable) {
            // Do not start a capture that can miss a sleep or cancellation signal.
            android.util.Log.w("Pixel2DFace", "Capture cancellation listener unavailable");
            dismiss.run();
            return false;
        }
    }

    private void registerListeners() {
        // Sleep/cancel can arrive while the launch grant and model are still loading.
        // Waiting until attach() loses that cancellation if the screen wakes again quickly.
        BroadcastReceiver screen = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) { dismiss.run(); }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(screen, filter,
                Context.RECEIVER_NOT_EXPORTED);
        else activity.registerReceiver(screen, filter);
        receiver = screen;
        BroadcastReceiver cancel = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) {
                if (intent != null && Constants.ACTION_CANCEL_CAPTURE.equals(intent.getAction())
                        && token != null && token.equals(intent.getStringExtra(Constants.EXTRA_SESSION_TOKEN))) {
                    android.util.Log.i("Pixel2DFace", "Capture host cancellation received");
                    dismiss.run();
                }
            }
        };
        // A platform status-bar permission restricts senders; the token fences old sessions.
        IntentFilter cancelFilter = new IntentFilter(Constants.ACTION_CANCEL_CAPTURE);
        ContextCompat.registerReceiver(activity, cancel, cancelFilter,
                "android.permission.STATUS_BAR_SERVICE", main, ContextCompat.RECEIVER_EXPORTED);
        cancelReceiver = cancel;
    }

    void attach() {
        if (attached || !prepareWindow()) return;
        attached = true;
        activity.getWindow().getDecorView().post(this::notifyReady);
    }

    private void notifyReady() {
        if (closed || activity.isFinishing() || activity.isDestroyed()) return;
        IBinder binder = activity.getWindow().getAttributes().token;
        if (binder == null) {
            if (readyAttempts++ < 12) main.postDelayed(this::notifyReady, 16);
            return;
        }
        Bundle extras = new Bundle();
        extras.putString(Constants.EXTRA_SESSION_TOKEN, token);
        extras.putBinder(Constants.EXTRA_ACTIVITY_TOKEN, binder);
        if (!sendToSystemUi(new Intent(Constants.ACTION_CAMERA_HOST_READY).putExtras(extras))) {
            dismiss.run();
        }
    }

    void awaitKeyguardDismissal() {
        if (closed) return;
        // Once camera work ends, this Activity must stop occluding the native lock screen.
        // Input pass-through alone does not restore SystemUI's swipe-to-dismiss state.
        releaseLockScreen();
        main.post(exitWatcher);
        main.postDelayed(() -> { if (!closed) dismiss.run(); }, 60_000);
    }

    void close() {
        if (closed) return;
        closed = true;
        releaseLockScreen();
        main.removeCallbacksAndMessages(null);
        unregister(receiver);
        receiver = null;
        unregister(cancelReceiver);
        cancelReceiver = null;
        sendToSystemUi(new Intent(Constants.ACTION_CAMERA_HOST_FINISHED)
                .putExtra(Constants.EXTRA_SESSION_TOKEN, token));
    }

    private void unregister(BroadcastReceiver listener) {
        if (listener == null) return;
        try {
            activity.unregisterReceiver(listener);
        } catch (IllegalArgumentException | SecurityException unavailable) {
            android.util.Log.w("Pixel2DFace", "Capture listener unavailable on release");
        }
    }

    boolean sendToSystemUi(Intent signal) {
        try {
            activity.sendBroadcast(signal.setPackage(Constants.SYSTEM_UI_PACKAGE));
            return true;
        } catch (SecurityException | IllegalStateException unavailable) {
            android.util.Log.w("Pixel2DFace", "Capture signal unavailable");
            return false;
        }
    }

    void releaseLockScreen() {
        activity.setShowWhenLocked(false);
        activity.setTurnScreenOn(false);
        activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    }
}
