package com.yusd.pixel2dface;

import org.junit.Test;
import static org.junit.Assert.*;

public final class ClipHistoryTest {
    private FrameTrace run(MotionClip clip,int style) {
        FrameTrace.Collector input=new FrameTrace.Collector(style,35,clip);
        input.drawing(60,0);
        input.metrics(60000004,4000000,16000000,90000,1200000,0);
        return input.finish();
    }

    @Test public void timingAndStyleBothIdentifyTheLatestRun() {
        ClipHistory book=new ClipHistory();
        FrameTrace preset=run(MotionClip.RETRY,5);
        book.remember(preset);
        book.select(MotionClip.DIRECT);
        assertNull(book.current(5));
        assertThrows(IllegalArgumentException.class,()->book.remember(preset));
        book.remember(run(MotionClip.DIRECT,5));
        MotionClip fast=new MotionClip(1200,2000,2400,3800);
        book.select(fast);
        assertNull(book.current(5));
        FrameTrace custom=run(fast,5);
        book.remember(custom);
        book.remember(run(fast,1));
        book.select(new MotionClip(1800,3520,5320,7100));
        assertSame(preset,book.current(5));
        assertNull(book.current(1));
        book.select(new MotionClip(1200,2000,2400,3800));
        assertSame(custom,book.current(5));
        assertEquals(1,book.current(1).style);
        assertEquals(3,book.count());
    }

    @Test public void restoreOnlyRelativeTimingsAndKeepRecentImports() {
        ClipHistory book=new ClipHistory();
        MotionClip first=new MotionClip(-1,-1,30,4000);
        book.select(first);
        for (int i=0;i<3;i++) book.select(new MotionClip(1000,2500,3100+i,6000));
        book.select(first);
        book.select(new MotionClip(2000,2700,3200,4500));
        assertEquals(6,book.count());
        assertEquals(first,book.clip(3));
        assertEquals(3102,book.clip(4).success);
        assertEquals(3101,book.clip(5).success);
        book.remember(run(book.active(),0));
        checkRestore(book);
        book.select(MotionClip.DIRECT);
        checkRestore(book);
        book.select(MotionClip.RETRY);
        checkRestore(book);
    }

    private void checkRestore(ClipHistory book) {
        ClipHistory next=ClipHistory.restore(book.save());
        assertEquals(book.active(),next.active());
        assertNull(next.current(0));
        assertEquals(book.count(),next.count());
        for (int i=0;i<next.count();i++) assertEquals(book.clip(i),next.clip(i));
    }
}
