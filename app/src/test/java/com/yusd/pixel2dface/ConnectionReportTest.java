package com.yusd.pixel2dface;

import static org.junit.Assert.*;
import org.junit.Test;

public final class ConnectionReportTest {
    private String describe(int bits, boolean connected, String build, boolean secure, boolean camera) {
        return ConnectionReport.describe(35, connected,
                new HookRuntimeStore.RuntimeVersion(BuildConfig.VERSION_CODE, build, bits), secure, camera);
    }

    @Test public void allCapabilityCombinationsHaveAnExplicitWakePath() {
        for (int flags = 0; flags <= ConnectionReport.ALL; flags++) {
            String text = describe(flags, true, BuildConfig.MODULE_BUILD, true, true);
            String[] wake = {"缺少接口", "系统回调", "系统广播", "回调和广播"};
            assertTrue(text.contains("亮屏通知　" + wake[flags & 3]));
            assertEquals((flags & 4) != 0, text.contains("锁屏动画　已接入"));
            assertEquals((flags & 8) != 0, text.contains("相机宿主保护　已接入"));
            assertFalse(text.contains("模板"));
            assertFalse(text.contains("PRIVATE"));
        }
    }

    @Test public void otherBootOrOldBuildDoesNotClaimCurrentCapabilities() {
        for (String text : new String[] {
                describe(15, false, BuildConfig.MODULE_BUILD, true, true),
                describe(15, true, "old_build", true, true),
                describe(-1, true, BuildConfig.MODULE_BUILD, true, true) }) {
            assertFalse(text.contains("已接入"));
            assertFalse(text.contains("回调和广播"));
        }
    }

    @Test public void guidanceFollowsPrerequisites() {
        String build = BuildConfig.MODULE_BUILD;
        assertTrue(describe(0, false, build, false, false).endsWith("启用屏幕锁。"));
        assertTrue(describe(0, false, build, true, false).contains("LSPosed"));
        assertTrue(describe(15, true, build, true, false).endsWith("使用相机。"));
        assertTrue(describe(15, true, build, true, true).contains("首页测试识别"));
    }
}
