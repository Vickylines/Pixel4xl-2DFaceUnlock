package com.yusd.pixel2dface;

/** Only bounded status fields cross the clipboard boundary. Platform strings,
 * enrollment data and framework logs never enter the report. */
final class ConnectionReport {
    static final int UNKNOWN = -1;
    static final int WAKE = 1, BROADCAST = 2, OVERLAY = 4, CAMERA_HOST = 8;
    static final int ALL = WAKE | BROADCAST | OVERLAY | CAMERA_HOST;

    private ConnectionReport() { }

    static String describe(int sdk, boolean connected, HookRuntimeStore.RuntimeVersion runtime,
            boolean secure, boolean camera) {
        boolean current = connected && runtime.matchesInstalled();
        String link = !connected ? "等待连接" : current ? "已连接" : "重启后生效";
        StringBuilder text = new StringBuilder("2D 人脸解锁 ").append(BuildConfig.VERSION_NAME)
                .append("　API ").append(sdk)
                .append("\n\n系统界面　").append(link)
                .append("\n屏幕锁　").append(secure ? "已设置" : "请设置")
                .append("\n相机权限　").append(camera ? "已授予" : "请授权");
        int flags = current ? runtime.capabilities : UNKNOWN;
        if (flags != UNKNOWN) {
            int wake = flags & (WAKE | BROADCAST);
            text.append("\n亮屏通知　").append(switch (wake) {
                case WAKE | BROADCAST -> "回调和广播";
                case WAKE -> "系统回调";
                case BROADCAST -> "系统广播";
                default -> "缺少接口";
            });
            text.append("\n锁屏动画　").append((flags & OVERLAY) != 0 ? "已接入" : "系统默认");
            text.append("\n相机宿主保护　").append((flags & CAMERA_HOST) != 0 ? "已接入" : "缺少接口");
        }
        return text.append("\n\n").append(nextStep(connected, current, flags, secure, camera)).toString();
    }

    private static String nextStep(boolean connected, boolean current, int flags, boolean secure, boolean camera) {
        if (!secure) return "先在系统设置中启用屏幕锁。";
        if (!connected) return "在 LSPosed 勾选系统界面，重启手机并用密码解锁一次，再点刷新。";
        if (!current) return "系统界面正在使用其他构建。重启手机后再检查连接。";
        if (!camera) return "请在应用权限中允许使用相机。";
        if (flags == UNKNOWN) return "亮屏一次后刷新，可查看系统上报的适配项。";
        if ((flags & (WAKE | BROADCAST)) == 0) return "请核对系统界面的作用域和 ROM 的亮屏支持。";
        if ((flags & CAMERA_HOST) == 0) return "请使用系统密码解锁，并核对当前 ROM 的兼容性。";
        if ((flags & OVERLAY) == 0) return "可在应用内预览动画，锁屏显示由系统管理。";
        return "可在首页测试识别，再到锁屏体验。";
    }
}
