# 锁屏动画演示

演示使用主应用的 Android Canvas 渲染器。一次播放约 7 秒，经过扫描、失败、重试和成功。四格预览从左到右、从上到下依次为面容光环、灵动岛、聚焦和轻锁。

![四种动画在相同时刻的扫描、重试与成功状态](../assets/lockscreen-retry.webp)

## 操作

1. 点「扫描」暂停，切换样式，比较同一时刻的形态。
2. 点「失败」，在提示上轻扫或点按即可重试。
3. 拖动进度条检查过渡。系统关闭动画时，用「下一步」逐个查看静态反馈。

<img src="../assets/motion-player.png" width="280" alt="演示页，可拖动进度条并切换四种样式">

## 设计

`DemoTimeline` 以毫秒位置计算状态、相位和结果进度。前后拖动共享一套计算规则。扫描周期与成功时长来自 `AnimationStyle`，画面由 `LockscreenStyleRenderer` 绘制。静态缩略图只在页面建立时生成，播放期间只更新选中的样式。离开页面时停止计时，返回时从原位置继续。

Gradle 的 `syncRenderer` 从主应用复制绘图源码到构建目录。演示模块拥有独立清单和包名 `com.yusd.pixel2dface.showcase`。它使用模拟事件驱动画面，运行时权限、相机、识别模型、系统模块和用户数据均留在主应用。

## 构建与验证

使用 JDK 17 和 Android SDK 36。演示支持 Android 10 及以上版本，Windows 将 `./gradlew` 换为 `gradlew.bat`。

```sh
./gradlew :showcase:testDebugUnitTest :showcase:lintRelease :showcase:assembleRelease
adb install -r showcase/build/outputs/apk/release/showcase-release.apk
```

本机签名的演示包与主应用可以共存。测试覆盖四种样式逐毫秒取样、回拖、关闭动画和成功过渡。以下命令在开发模拟器上检查权限、内容提供器、播放、暂停、拖动、样式切换、手势及点按重试。

```sh
./gradlew :showcase:assembleDebug :showcase:assembleDebugAndroidTest
adb install -r showcase/build/outputs/apk/debug/showcase-debug.apk
adb install -r showcase/build/outputs/apk/androidTest/debug/showcase-debug-androidTest.apk
adb shell am instrument -w com.yusd.pixel2dface.showcase.test/com.yusd.pixel2dface.ShowcaseInspection
```

在上面最后一行的 `-w` 后追加 `-e exportFrames true`，测试进程会以每秒 30 帧导出四格画面。调试版缓存目录为 `cache/motion`，文件从 `frame-0.png` 到 `frame-212.png`。本页动图和截图使用 Android 15 模拟器生成。

## 主应用的运行检查

<img src="../assets/runtime-report.png" width="280" alt="运行检查列出连接、屏幕锁、相机和亮屏适配状态">

图中连接状态使用模拟数据。主应用将亮屏回调、广播、原生动画和相机宿主保护存为四项状态，并按开机次数和构建标识判断时效。旧记录继续提供连接信息。相同状态在 30 秒内再次上报，版本、适配信息和心跳文件均沿用原值。状态变化时立即更新。

`ConnectionReportTest` 覆盖 16 种组合。`SettingsStatusTest` 检查构建更换、重启、旧记录、重复写入与复制范围。运行界面回归时使用 `-PuiReview` 构建调试包，选择 `UiReviewInstrumentation` 的 `dialogReview` 场景。
