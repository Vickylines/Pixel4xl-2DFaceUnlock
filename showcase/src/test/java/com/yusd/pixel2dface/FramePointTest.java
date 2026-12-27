package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class FramePointTest {
    private static FrameTrace trace(int style, int... times) {
        FrameTrace.Collector capture = new FrameTrace.Collector(style, 35);
        for (int i = 0; i < times.length; i++) {
            long tick = 3400L + i * 16L;
            capture.drawing(tick, times[i]);
            capture.metrics(tick * 1_000_000L, 1600L + i, -1, 12, -1, 0);
        }
        return capture.finish();
    }

    @Test public void aGapInOneStyleDoesNotShiftOtherMeasurements() {
        FrameTrace focus = trace(5, 1698, 1715, 1731, 1883);
        FrameTrace island = trace(1, 1533, 1883, 2287);
        FrameTrace halo = trace(0, 1708, 1722, 1883);
        FrameTrace lock = trace(6, 1716, 1883);
        FramePoint source = new FramePoint(focus, 1);
        assertEquals(168, island.frames[source.match(island)].position - source.time);
        assertEquals(0, source.match(halo));
        assertEquals(0, source.match(lock));
        assertEquals(1, source.match(focus));
        FramePoint.Gap gap = FramePoint.widest(focus, new FrameTrace[]{halo, island, focus, lock});
        assertEquals(168, gap.distance);
        assertSame(island, gap.other);
        assertEquals(1, gap.point.index);
        assertNull(FramePoint.widest(focus, new FrameTrace[]{null, focus, trace(0, 1698, 1715, 1731, 1883)}));
    }

    @Test public void equalAnimationTimesKeepTheirOwnFrameDurations() {
        FrameTrace focus = trace(5, 120, 120, 121);
        FramePoint second = new FramePoint(focus, 1);
        assertEquals(1, second.match(focus));
        assertEquals(0, second.match(trace(6, 120, 120, 138)));
        assertEquals(1601L, focus.frames[second.match(focus)].total);
    }

    @Test public void comparisonUsesVisibleOrdinalsAndCapturesTheSelectionAtSaveTime() {
        FrameTrace island = trace(1, 200, 300);
        FrameTrace lock = trace(6, 330, 440);
        FrameTrace[] latest = {null, island, null, lock};
        FrameExport group = new FrameExport(island, new FramePoint(lock, 1), latest);
        latest[1] = trace(1, 200, 280);
        assertEquals("{\"format\":\"motion-comparison\",\"version\":1,\"selectedRecord\":1," +
                "\"referenceRecord\":2,\"referenceFrame\":2,\"records\":[" + island.json() + "," + lock.json() + "]}",
                group.json());
        assertEquals("帧对照-2份-7100ms.json", group.name());
        assertEquals(island.json(), new FrameExport(island).json());
        assertEquals("帧耗时-灵动岛-7100ms.json", new FrameExport(island).name());
    }
}
