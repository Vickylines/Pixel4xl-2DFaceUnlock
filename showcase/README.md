# 锁屏动画演示

在[浏览器实验室](../studio/README.md)录一段操作，把时序发给 Android 演示。手机按这份时序播放和测量，导出的报告可以在浏览器按采样时刻逐帧查看。

演示使用主应用的 Android Canvas 渲染器。默认时序持续 7.100 秒，经过扫描、失败、重试和成功。四格预览依次为面容光环、灵动岛、聚焦和轻锁。

![四种动画在相同时刻的扫描、重试与成功状态](../assets/lockscreen-retry.webp)

使用测试 APK 可以在 Android 15 模拟器采集[应用帧与系统合成记录](../studio/inspection/timeline/README.md)。查看[同一段 8 毫秒重试的 180 次播放](../studio/docs/presentation.md)。

## 操作

1. 点「扫描」暂停，切换样式，比较同一时刻的形态。
2. 点「失败」，看到「上滑重试」后轻扫或点按。默认时序在 1.800 秒失败，2.450 秒开放重试。
3. 拖动进度条检查过渡。暂停时，时间精确到毫秒。系统关闭动画时，用「下一步」逐个查看静态反馈。
4. 点「切换时序」选择首次成功、失败后重试，或导入[自定义时序](../studio/tests/short-retry.json)。列表按阶段着色，显示起始毫秒和总长。
5. 点「测量四款」连续播放四次。每款播完后自动切到下一款，四款都完成后进入「样式对照」。点「导出整组」保存一份 JSON。
6. 单独测量时点「测量帧耗时」。点「回看这一帧」跳到对应画面，再点「查看报告」打开报告。

<img src="../assets/motion-player.png" width="260" alt="演示页，切换四种样式"> <img src="../assets/motion-scenes.png" width="260" alt="时序选择和阶段起点"> <img src="../assets/motion-frames.png" width="260" alt="窗口帧耗时、绘制、GPU 与系统预算">

宽屏横放时，左侧保留预览和时间轴，右侧切换时序、阶段和样式。窄屏选中下方样式后，动画会滚回视野。

![横屏暂停在 1.100 秒，切换样式可在左侧查看相同时刻的画面](../assets/motion-landscape.png)

## 四款对照

<img src="../assets/motion-batch.png" width="320" alt="四款窗口 P95、超时帧数和采样偏差">

点一行可以查看该款样式最接近基准时刻的采样。切换样式时始终对齐最初选择的帧。点「回到基准」恢复原帧，用方向键或拖动图表选取新基准。

点「最大偏差」时，程序从基准记录逐帧查找其他样式的最近采样，定位两边时间相差最大的一组。将整组 JSON 拖进实验室，就能同时查看基准帧、另一款的同刻重绘和最近采样。两边时间相同时显示两幅图。

## 设计

`DemoTimeline` 以毫秒位置计算状态、相位和结果进度。前后拖动共享一套计算规则。扫描周期与成功时长来自 `AnimationStyle`，画面由 `LockscreenStyleRenderer` 绘制。静态缩略图只在页面建立时生成，播放期间只更新选中的样式。离开页面时停止计时，返回时从原位置继续。

Gradle 的 `syncRenderer` 从主应用复制绘图源码到构建目录。演示模块拥有独立清单和包名 `com.yusd.pixel2dface.showcase`。它使用模拟事件驱动画面，运行时权限、相机、识别模型、系统模块和用户数据均留在主应用。

`MotionClip` 保存事件和播放范围。`ClipHistory` 按时序分组，保留两份预设和最近四份自定义时序，每款样式保存最近一次完整测量。屏幕旋转保留报告和当前帧，应用进程重建从小型参数表恢复时序。

`MeasurementRun` 从当前样式开始轮测。每款先绘制初始画面，再订阅窗口帧指标。四份记录一起写入本次会话。中途取消、切到后台或旋转屏幕会结束本次测量，保留原来的样式、位置和完整记录。

## 阅读帧报告

测量覆盖整个演示窗口。每次绘制动画时，`MotionStage` 记录动画位置和 [View.getDrawingTime()](https://developer.android.com/reference/android/view/View#getDrawingTime())。`WindowSampler` 在主线程接收 [FrameMetrics](https://developer.android.com/reference/android/view/FrameMetrics)，将实际 `VSYNC_TIMESTAMP` 换算为毫秒，按相同时间戳匹配绘制。采集时只写入数字数组，结束后才排序和计算分位数。

- 蓝色柱表示窗口总耗时。Android 12 起，白线显示各帧的系统时间预算，橙色柱表示总耗时达到或超过该预算。绘制与 GPU 耗时各自列出。
- P95 取排序后的第 `ceil(0.95 × 样本数)` 项。系统[丢弃的回调报告](https://developer.android.com/reference/android/view/Window.OnFrameMetricsAvailableListener)和缺少匹配报告的绘制次数分别统计。
- 在「分段耗时」里点选阶段，回到这段时间最慢的一帧。点「下一处超时」按采样顺序循环查看超预算帧。相邻采样共用同一像素列时，图上同时保留窗口峰值和超预算峰值。
- 在同一设备和显示设置下重复几轮，再比较各款的耗时分布。采样偏差反映两轮测量的时间间隔，P95 反映整段的窗口耗时。

点「导出记录」保存当前样式，点「导出整组」保存同一时序的全部测量结果。文件包含相对时间、样式、系统 API 级别和计数。自定义时序同时保留事件时刻。详见[文件格式](inspection/README.md)。

[8 毫秒重试实测](../studio/docs/events.md)在同一台 Android 15 模拟器上逐次移动重试起点，分别记录四款动画。下载实验室后，打开 `pixel-motion-events.html`，点选一个格子，查看这个区间前后的帧号和采样时刻。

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

在最后一行的 `-w` 后加 `-e measureFrames true`，可运行四种样式的测量、导出、页面重建和键盘定位检查。加 `-e compact true` 可将演示窗口切到 320 dp、170% 字号。插桩代替系统选择文件的步骤，应用照常读写文档。测试结束后按导出记录重算分段峰值和分位数，对照界面读数。

在上面最后一行的 `-w` 后追加 `-e exportFrames true`，测试进程会以每秒 30 帧导出四格画面。调试版缓存目录为 `cache/motion`，文件从 `frame-0.png` 到 `frame-212.png`。本页动图和截图使用 Android 15 模拟器生成。

## 测量自定义时序

在仓库根目录运行下列命令。将模拟器编号替换为测试设备在 `adb devices` 中的编号。

```sh
python tools/record_motion.py --serial emulator-5554 --batch
python tools/record_motion.py --serial emulator-5554 --scene studio/tests/short-retry.json --reference
```

第一条命令运行四款连测，接着中断下一轮。脚本逐字节核对中断前后的整组文件，结果在 `showcase/build/batch-measurements/`。第二条命令输出四份独立测量、整组文件和截图到 `showcase/build/scene-measurements/`。加上 `--reference` 后，插桩在四轮计时结束后按采样位置重绘透明参考图，每张图容纳 16 帧。用[画面对照工具](../studio/inspection/README.md)比较 Android 和浏览器结果。

## 在浏览器逐帧对比

![双款对比，面容光环与灵动岛同时停在扫描阶段](../assets/motion-compare.png)

网页显示同一条时间轴上的两款或四款样式。点「失败」，再在画面上轻扫试一次重试。用左右方向键逐帧检查，或以 0.25 倍速查看变形过程。画面录自模拟器，打开本地 HTML 即可使用。

### 逐帧分析

打开「逐帧分析」后，可以用两种方法查找过渡中的关键画面。

1. 在「画面变化」里选中面容光环，点「最大变化」和「标出变化」。这一组录制会停在 3.800 秒。金色区域表示与前一帧相比，红、绿、蓝任一通道变化至少 8 级的像素。首帧作为起点。
2. 在「窗口耗时」里点「最慢帧」，或拖入默认重试时序的整组文件或 1 至 8 份单独记录。方向键逐条查看。画面选取最近的录制帧，CSV 保留两种时间。其他时序在[实验室](../studio/README.md)里按原始毫秒位置重绘。

![标出四种样式的变化，右侧曲线共用时间刻度](../assets/motion-analysis.png)

网页附带一轮 Android 15 模拟器记录。不同主机、图形后端与负载都会影响耗时。比较改动前后的表现时，建议固定设备和显示设置，多测几轮。

安装上面的独立调试包和测试包后，在仓库根目录运行以下命令。将 `emulator-5554` 换成 `adb devices` 中的测试模拟器编号。

```sh
python tools/record_motion.py --serial emulator-5554
```

追加 `--measure` 会在网页生成后启动独立进程，测量窗口耗时并导出 JSON、报告截图和测试结果，位于输出网页旁的 `measurements` 目录。单独测量可用 `--measure-only`，小屏测试加 `--compact`。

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

浏览器测试把四个画布还原为原始分辨率，逐帧对比 RGBA 数据，合计核对 852 个样式画面与 852 张变化标注。还会检查 11 种分析面板宽度、快速拖动、点击和轻扫重试、倍速、循环、减少动态效果、帧记录导入、临界时间和 CSV 数值。使用 WebKit 时先执行 `npx playwright install webkit`，再设置 `ENGINE=webkit` 运行相同命令。

[Motion showcase](../.github/workflows/showcase.yml) 在 API 29 和 35 上运行设备检查。成功后可从 Actions 下载 `Motion-showcase`，其中包含本次构建的独立演示 APK 与离线 HTML。`Frame-checks-API-*` 保存对应模拟器的测量结果。

## 主应用的运行检查

<img src="../assets/runtime-report.png" width="280" alt="运行检查列出连接、屏幕锁、相机和亮屏适配状态">

图中连接状态使用模拟数据。主应用将亮屏回调、广播、原生动画和相机宿主保护存为四项状态，并按开机次数和构建标识判断时效。旧记录继续提供连接信息。相同状态在 30 秒内再次上报，版本、适配信息和心跳文件均沿用原值。状态变化时立即更新。

`ConnectionReportTest` 覆盖 16 种组合。`SettingsStatusTest` 检查构建更换、重启、旧记录、重复写入与复制范围。运行界面回归时使用 `-PuiReview` 构建调试包，选择 `UiReviewInstrumentation` 的 `dialogReview` 场景。
