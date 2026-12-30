# 用 Android 帧时间线复查一次播放

[实验结果](../../docs/presentation.md)　[采样顺序](../../docs/timeline-plan.md)　[内置样本](../../samples/timeline)

只想看结果时，解压[离线包](../../docs/Pixel-Motion-Studio.zip)，打开 `pixel-motion-presentation.html`。样本已经包含四款动画、三轮采样和五种显示设置。

## 采集一组四款动画

以下命令从仓库根目录运行。使用 JDK 17、Android SDK 36、Python 3 和一台专用的 Android 15 模拟器。保留系统动画，启动后停在主屏幕。示例中的 `emulator-5554` 替换为 `adb devices` 中对应的测试设备。

```sh
./gradlew :showcase:assembleDebug :showcase:assembleDebugAndroidTest
adb -s emulator-5554 install -r showcase/build/outputs/apk/debug/showcase-debug.apk
adb -s emulator-5554 install -r showcase/build/outputs/apk/androidTest/debug/showcase-debug-androidTest.apk
python -m pip install perfetto==0.60.0
python studio/inspection/timeline/record.py --serial emulator-5554 --output studio/reports/one --retry 1920
```

Windows 下使用 `.\gradlew.bat`。示例使用独立播放器和测试 APK，采集逻辑在 [PresentationInspection](../../../showcase/src/androidTest/java/com/yusd/pixel2dface/PresentationInspection.java)。测试通过系统文件选择器导入时序，播放四款动画并导出整组记录。首次运行 [Perfetto Python 客户端](https://perfetto.dev/docs/analysis/trace-processor-python) 时会准备 Trace Processor。

在网页里点「导入记录」，选择 `studio/reports/one/presentation.json`。点「导出四款窗口记录」可将这一组带回 `pixel-motion.html` 继续编辑。

## 重复三轮

每次采集使用一个新目录。以下命令先预热，再做九次正式采集。第二条从已保存的原始记录复算结果，逐字节核对文件。第三条将每次播放汇总为一行。

```sh
python studio/inspection/timeline/record.py --serial emulator-5554 --output studio/reports/rounds
python studio/inspection/timeline/record.py --analyze-only --output studio/reports/rounds
python studio/inspection/timeline/summarize.py studio/reports/rounds/presentation.json studio/reports/retry.csv
```

`schedule.json` 保存本轮的屏幕模式、渲染频率和重试起点。采集前后读取 `dumpsys display` 的内置屏幕信息，分别记录当前模式的 fps 和 renderFrameRate。模拟器的峰值和最小刷新率会影响渲染频率。比较两档时，分别记录默认设置和目标设置，保留系统报告的读数。

本次使用 1,080 × 2,340、440 dpi、四核、3 GB 内存、主机 OpenGL 和 Android 15。两次软件渲染预试中模拟器退出。改用主机 OpenGL 后按计划重新预热和采集。独立验证命令又完成 36 次播放，复算 10,489 条窗口记录，另存于验证目录。报告的数据来自正式采集的 180 次播放。

原始 `.pftrace` 含有系统级时序和进程信息，保存在本机。对外演示使用 `presentation.json`。该文件只包含独立播放器窗口、对应的系统合成记录、相对时间与帧编号。

## 如何配对

1. [测试 APK](../../../showcase/src/androidTest/java/com/yusd/pixel2dface/PresentationInspection.java) 在主线程记录回调的 VSYNC 时间。独立窗口观察器记录 VSYNC、总耗时和绘制耗时。
2. [采集配置](source.pbtxt) 同时启用系统 [FrameTimeline](https://perfetto.dev/docs/data-sources/frametimeline)。对每条导出记录，以总耗时和绘制耗时查找候选时间戳，再减去相对偏移量。重复候选每帧只投一票。取票数唯一且超过半数的时间原点。
3. 在选定的时间原点下逐行核对三项读数。由主线程标记向上追到带数字编号的 `Choreographer#doFrame`，再按编号查找播放器主图层的 `surface_frame_token`。最后沿 `display_frame_token` 对应到系统合成帧。
4. 同一编号有多条候选时单独标记。系统标为丢弃的图层即使带有合成帧编号，也单列为丢弃。时长采用应用帧开始到合成帧结束的间隔，两端都使用同一份 Perfetto 时钟。

## 数据格式

`motion-presentation` 版本 1 以一次四款播放为一组。支持单组对象或一组对象的数组。`windows` 的四款样式依次为 0、1、5、6。安卓的记录编号和帧号从 1 开始。

| 列 | 含义 |
| --- | --- |
| 0 至 5 | 原窗口导出的动画时刻、VSYNC 相对偏移、总耗时、预算、绘制、GPU |
| 6 至 8 | 配对状态、应用帧编号、系统合成帧编号 |
| 9 至 12 | 应用与系统各自的开始和结束时间，以本次播放最早的对应应用帧为原点 |
| 13 至 18 | 应用是否按时完成、应用和系统各自的呈现及归因、预测类型 |

动画时刻为毫秒，其余时间为纳秒。`columns` 声明列名，`textColumns` 中的列存放 `labels` 的下标。缺少对应字段时写入 `null`。`windowSha256` 来自原始安卓导出文件。

`presented` 表示应用和系统均有完整呈现记录。`ambiguous` 表示多个候选，`unknown` 表示状态或结束时间缺失。`window`、`callback`、`surface`、`compositor` 分别标记链路缺口，`dropped` 表示应用图层被系统丢弃。

查看[配对程序](match_frames.py)、[离线核对脚本](summarize.py)和[浏览器统计](../../web/timeline/model.js)。
