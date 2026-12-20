package com.yusd.pixel2dface;

import static org.junit.Assert.*;

import android.view.OrientationEventListener;
import androidx.activity.ComponentActivity;
import androidx.camera.core.Camera;
import java.lang.reflect.Proxy;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;

/** Exercise optional CameraX callbacks with no camera or stored enrollment. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 35})
public final class CameraLifecycleTest {
    private ActivityController<ComponentActivity> task;
    private CameraCaptureSession session;
    private int lightCalls;
    private boolean rejectSignal;

    @Before public void create() {
        task = Robolectric.buildActivity(ComponentActivity.class).setup();
        session = new CameraCaptureSession(task.get(), new CameraCaptureSession.Listener() {
            @Override public void onReady() { fail(); }
            @Override public void onFrame(FaceFrameExtractor.Result f, long start, long end) { fail(); }
            @Override public void onRejectedFrame(String reason) { fail(); }
            @Override public void onCameraError(String message) { fail("optional lighting aborted the camera"); }
            @Override public void onLowLight() {
                lightCalls++;
                if (rejectSignal) throw new SecurityException("broadcast restricted");
            }
        });
        Camera detached = (Camera) Proxy.newProxyInstance(Camera.class.getClassLoader(),
                new Class<?>[]{Camera.class}, (proxy, method, args) -> {
                    throw new IllegalStateException("camera detached during callback");
                });
        ReflectionHelpers.setField(session, "camera", detached);
    }

    @After public void close() {
        try { session.close(); }
        finally { task.close(); }
    }

    @Test public void cameraGoingAwayDuringLowLightIsRecoverable() {
        ReflectionHelpers.callInstanceMethod(session, "assistLowLight");
        session.close();
        ReflectionHelpers.callInstanceMethod(session, "assistLowLight");
        assertEquals(1, lightCalls);
    }

    @Test public void unavailableOptionalLightCannotAbortCapture() {
        rejectSignal = true;
        ReflectionHelpers.callInstanceMethod(session, "assistLowLight");
        assertEquals(1, lightCalls);
    }

    @Test public void faultySensorTeardownCannotKeepBothExecutorsAlive() throws Exception {
        OrientationEventListener broken = new OrientationEventListener(task.get()) {
            @Override public void onOrientationChanged(int angle) {}
            @Override public void disable() { throw new IllegalStateException("sensor unavailable"); }
        };
        ReflectionHelpers.setField(session, "orientationListener", broken);
        ExecutorService analyzer = ReflectionHelpers.getField(session, "analyzer");
        ExecutorService verifier = ReflectionHelpers.getField(session, "verifier");
        session.close();
        session.close();
        assertTrue(analyzer.awaitTermination(3, TimeUnit.SECONDS));
        assertTrue(verifier.awaitTermination(3, TimeUnit.SECONDS));
    }

    @Test public void workerFailureWaitsForMainThreadUnbindBeforeShuttingDown() throws Exception {
        CaptureSessionGate gate = ReflectionHelpers.getField(session, "gate");
        ExecutorService analyzer = ReflectionHelpers.getField(session, "analyzer");
        assertTrue(gate.acquireFrame());
        gate.requestClose();
        ReflectionHelpers.callInstanceMethod(session, "completeRead");
        assertFalse(analyzer.isShutdown());
        session.close();
        assertTrue(analyzer.awaitTermination(3, TimeUnit.SECONDS));
    }

    @Test public void unbindWaitsForDetectorToFinishBeforeClosingItsExecutor() throws Exception {
        CaptureSessionGate gate = ReflectionHelpers.getField(session, "gate");
        ExecutorService analyzer = ReflectionHelpers.getField(session, "analyzer");
        assertTrue(gate.acquireFrame());
        session.close();
        assertFalse(analyzer.isShutdown());
        ReflectionHelpers.callInstanceMethod(session, "completeRead");
        assertTrue(analyzer.awaitTermination(3, TimeUnit.SECONDS));
    }
}
