package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.widget.FrameLayout;
import java.time.Duration;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35})
public final class ScreenLightLifecycleTest {
    @Test public void pastDeadlineMustNotAddAFrameOfLight() {
        try (ActivityController<Activity> task = Robolectric.buildActivity(Activity.class).setup().visible()) {
            FrameLayout frame = new FrameLayout(task.get());
            task.get().setContentView(frame);
            frame.layout(0, 0, 1080, 2000);
            SystemUiScreenLight light = new SystemUiScreenLight(new Handler(Looper.getMainLooper()));
            light.show(frame, SystemClock.elapsedRealtime() - 1);
            assertNull(ReflectionHelpers.getField(light, "light"));
        }
    }

    @Test public void repeatedLayoutHonoursEarlierExpiryWithoutRestartingLight() {
        try (ActivityController<Activity> task = Robolectric.buildActivity(Activity.class).setup().visible()) {
            FrameLayout frame = new FrameLayout(task.get());
            task.get().setContentView(frame);
            frame.layout(0, 0, 1080, 2000);
            SystemUiScreenLight light = new SystemUiScreenLight(new Handler(Looper.getMainLooper()));
            long start = SystemClock.elapsedRealtime();
            light.show(frame, start + 6000);
            View first = ReflectionHelpers.getField(light, "light");
            assertNotNull(first);
            light.show(frame, start + 400);
            light.show(frame, start + 6000);
            assertSame(first, ReflectionHelpers.getField(light, "light"));
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(410));
            assertNull(ReflectionHelpers.getField(light, "light"));
            assertNull(first.getParent());
            light.remove();
        }
    }
}
