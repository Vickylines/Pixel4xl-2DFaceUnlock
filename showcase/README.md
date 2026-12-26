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

## 在浏览器逐帧对比

![双款对比，面容光环与灵动岛同时停在扫描阶段](../assets/motion-compare.png)

网页显示同一条时间轴上的两款或四款样式。点「失败」，再在画面上轻扫试一次重试。用左右方向键逐帧检查，或以 0.25 倍速查看变形过程。画面录自模拟器，打开本地 HTML 即可使用。

安装上面的独立调试包和测试包后，在仓库根目录运行以下命令。将 `emulator-5554` 换成 `adb devices` 中的测试模拟器编号。

```sh
python tools/record_motion.py --serial emulator-5554
```

脚本先运行原生交互测试，再从演示应用缓存取出 213 张 1360 × 976 的四格画面。JDK 17 将它们打包到 `showcase/build/motion.html`。已经有原始画面时也可单独执行导出。

```sh
java tools/ExportMotion.java showcase/build/motion-frames showcase/build/motion.html
```

播放器把同一背景保存一次。每个样式的每一帧只记录相对背景的变化区域，完全相同的图像共用一份数据。跳到任意时刻只需读取背景和该帧对应的图像。播放器会等所有可见样式就绪后一起绘制。

### 分享与校验

以下可选工具使用 Node.js 22 及以上版本、Chrome 和 Playwright。工具依赖限定在 `tools/playback`。无损压缩后生成 `showcase/build/motion-compact.html`，可单独发送给读者。

```sh
cd tools/playback
npm ci
npm test
npm run compact
npm test -- ../../showcase/build/motion-compact.html
```

浏览器测试把四个画布还原为原始分辨率，逐帧对比 RGBA 数据，合计核对 852 个样式画面。还会覆盖九种窗口宽度、快速拖动、点击和轻扫重试、倍速、循环及减少动态效果。使用 WebKit 时先执行 `npx playwright install webkit`，再设置 `ENGINE=webkit` 运行相同命令。

## 主应用的运行检查

<img src="../assets/runtime-report.png" width="280" alt="运行检查列出连接、屏幕锁、相机和亮屏适配状态">

图中连接状态使用模拟数据。主应用将亮屏回调、广播、原生动画和相机宿主保护存为四项状态，并按开机次数和构建标识判断时效。旧记录继续提供连接信息。相同状态在 30 秒内再次上报，版本、适配信息和心跳文件均沿用原值。状态变化时立即更新。

`ConnectionReportTest` 覆盖 16 种组合。`SettingsStatusTest` 检查构建更换、重启、旧记录、重复写入与复制范围。运行界面回归时使用 `-PuiReview` 构建调试包，选择 `UiReviewInstrumentation` 的 `dialogReview` 场景。
