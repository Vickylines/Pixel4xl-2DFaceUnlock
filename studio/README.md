# 锁屏动画实验室

[下载离线演示](https://raw.githubusercontent.com/Vickylines/Pixel4xl-2DFaceUnlock/main/studio/docs/Pixel-Motion-Studio.zip)　[安装 Android 演示](../showcase/README.md)　[查看画面对照](inspection/README.md)

解压后直接打开网页。试设计时，可以从「壁纸试片」开始。想追踪 Android 绘制和合成时序，先看「重试的八毫秒」。

| 文件 | 体验 |
| --- | --- |
| `pixel-motion.html` | 调整失败、重试和成功的时刻，导出截图和动图 |
| `pixel-motion-light.html` | [壁纸试片](docs/light.md)，看 43 帧里哪一帧最容易和背景混在一起，移动图形或裁出新壁纸 |
| `pixel-motion-presentation.html` | [重试的八毫秒](docs/presentation.md)，沿着一帧动画追到系统合成，放大相邻两帧的差异 |
| `pixel-motion-hold.html` | [多留一毫秒](docs/playback.md)，用 36 轮记录试算，再和 144 轮实测对照 |
| `pixel-motion-playback.html` | 回看两轮记录，定位错过的画面，再用自己的浏览器试播 |
| `pixel-motion-alignment.html` | 查看一次相差 168 毫秒的采样，切换样式后找回原帧 |
| `pixel-motion-proof.html` | [对照两份原图](docs/film-review.md)，拖动时间轴查看相差的 5 毫秒 |
| `pixel-motion-sampling.html` | [保留 8 毫秒的重试](docs/sampling.md)，把导出的 PNG 拖回实验室继续编辑 |
| `pixel-motion-events.html` | [移动重试起点](docs/events.md)，查看三轮 Android 采样和逐帧报告 |
| `pixel-motion-refresh.html` | [模拟屏幕刷新](docs/display.md)，找出能看到短暂重试的播放速度 |
| `pixel-motion-check.html` | 按 Android 记录的 216 个时刻重绘轻锁阴影，检查修复前后的轮廓 |

![四款同步播放，时间轴可单独调整失败、重试和成功](../assets/motion-studio.png)

## 轻锁和天边的落日

在「暮港」里点「跳到最低点」，再点「放大看这一帧」。洋红色标出低对比的轮廓。点「裁壁纸」保持图形位置不变，从四种倍率里选取景，也可以直接拖动右图。

[![移动轻锁前后的画面和逐帧读数](docs/light/overview.png)](docs/light.md)

## 1,922 毫秒这一帧出现在哪里

打开 `pixel-motion-presentation.html`，点「查看两次回放」。在同一台 90 Hz 模拟器上，应用按 45 Hz 渲染时，第一轮「聚焦」从 1,911 毫秒跳到 1,933 毫秒。选中 90 Hz 那行，1,922 毫秒处多出一帧重试。

展开「这三帧相差多少」，看文字轮廓的变化。继续往下看应用与系统耗时，再点「导出四款窗口记录」，回到编辑器打开整组动画。

![比较 45 Hz 和 90 Hz 的采样，查看相邻三帧](docs/presentation.png)

[单页报告](docs/presentation.pdf)　[180 次播放明细](docs/presentation.csv)　[Android 采集方法](inspection/timeline/README.md)

## 多留一毫秒，哪一轮会看到重试

打开 `pixel-motion-hold.html`。原动图的重试从 1,920 毫秒开始，到 1,928 毫秒结束。点「下一档 9 ms」，WebKit 的第一条记录就从「跨过」变成「选中」。这一轮在 1,928 毫秒有一次回调。

![重试多留一毫秒，原来的三十六轮里多一轮选中](docs/hold.png)

打开 `pixel-motion-playback.html`，先点「看跳过的 1 帧」，再选「最近选中 1 次」。左图都能看到第 30 帧。前一轮是手动找回的，后一轮在 1,924 毫秒就选中了。

点「再播一次」试用自己的浏览器。点「最长间隔」，查看这两次回调之间跨过了哪些帧。保存网页后，原动图和最近两轮的回调时间会一起保留。[试播条件、数据和复现步骤](docs/playback.md)

## 调整重试时刻

选「失败后重试」，把绿色的「成功」标记拖到紫色的「重试」上。展开「成功动画时长」，把间隔从 0 调到 580 毫秒。灵动岛需要先完成入场，收到成功信号越晚，剩下的等待就越短。面容光环和轻锁的成功动画分别持续 670 和 430 毫秒。

再把间隔拖过 1.32 秒。聚焦刚好开始下一轮转动，确认动画反而会变长。选 0.25 倍速，点画面放大，观察它如何从当前角度接上对勾。

点「手动录制」可以亲自触发失败、上滑重试和成功。每段最多保留 12 秒。用方向键调整标记，每次移动 10 毫秒，按住 Shift 每次移动 100 毫秒。按空格播放或暂停，数字键 1 至 4 放大单款，按 0 返回同屏。

点「保存演示」生成可编辑的 HTML，也可导出截图或循环动图。动图目标帧率为每秒 15 或 30 帧，速度沿用当前播放设置。点选事件可设置封面。系统开启减少动态效果时，页面先显示静止画面。

## 对照同一时刻的两份动图

打开 `pixel-motion-proof.html`。在 1,928 毫秒，左侧还在提示上滑，右侧已显示成功。按左键退回 1 毫秒，观察右侧的变化。点「保存交互报告」，两份原图和当前选区会一起保存在离线网页中。

![在最大差异处放大时间轴，查看第 29 帧与第 31 帧的差异](docs/film-pair.png)

可以同时拖入两份动图，或在「逐帧验片」中点「对照另一种采样」。[查看计算方法、完整帧表和三种浏览器的复测结果](docs/film-review.md)。

## 哪一轮能看到重试

打开 `pixel-motion-refresh.html`。60 Hz 下，画面从第 29 帧直接跳到第 31 帧。点右箭头到下一轮，第 30 帧就会出现。改成原速，看看 60 Hz 和 120 Hz 下分别有多少起始时刻能取到这一帧。

![首次刷新等待 6 毫秒，第一轮错过第 30 帧](docs/refresh.png)

点「用 0.25×」，再点「另存 0.25× 动图」。封面和每一帧沿用原文件的压缩图像。点「保存模拟」可以把原动图、选中的刷新编号和各项设置一起发给同事。[查看计算方法与复测数据](docs/display.md)

## 检查实际导出的帧

在 `pixel-motion-sampling.html` 中点「导出画面」。先沿用等间隔，生成动图并点「逐帧验片」。第 29 帧从 1867 毫秒开始，第 30 帧到 1933 毫秒才出现。重试在 1920 毫秒开始，1928 毫秒就结束了。

返回「重新设置」，选「对齐事件」，用重试做封面，再次生成。第 30 帧从 1920 毫秒开始，时长 8 毫秒，半速播放为 16 毫秒。切换「本帧更新」查看本次写入的部分。浅色框表示更新区域，透明像素沿用上一帧。

也可以把原动图拖回编辑器，点「检查原动图」。方向键逐帧移动。「最大增量帧」会在首帧之后找到压缩数据最多的一帧。可以下载所选画面和整段的 CSV 帧表。帧表分开记录动画时钟和播放时长，单独保存的封面由「查看封面」打开。

## 两次采样为什么相差 168 毫秒

打开 `pixel-motion-alignment.html`。聚焦的第 104 帧在 1.715 秒，灵动岛相邻两帧在 1.533 和 1.883 秒。后一帧更近，但此时已越过 1.800 秒允许上滑的门槛。这段记录在 1.920 秒上滑重试。中间的图把灵动岛重绘到 1.715 秒，便于区分样式和时间的影响。

![聚焦基准帧、灵动岛同刻重绘与实际采样时刻](../assets/motion-alignment.png)

点「回到基准帧」，依次选择灵动岛、面容光环、轻锁和聚焦。逐次对齐上一款的采样会落到第 114 帧。现在每次都按基准时间查找，回到原记录时直接取第 104 帧，即使两帧共享同一毫秒也能找回原帧。

从实验室首页点「手机实测」「体验模拟器样本」「最大偏差」，会以第一款面容光环为基准。它和聚焦的第 104 帧都在 1.715 秒。点「回到基准帧」时观察样式和帧号，便能区分这两条记录。

[回归测试](tests/align.test.mjs)用四份 Android 15 模拟器记录共 1,134 帧作起点。每一帧依次切换其余三款，再回到原样式。六种顺序共 6,804 条路径，按上一款取近值时有 756 条偏离原帧，固定基准后全部返回原帧。

## 在手机上测一遍

1. 点「手机实测」，选样式，导出[时序文件](tests/short-retry.json)。直接体验可点「体验模拟器样本」。
2. 在 [Android 演示](../showcase/README.md)中点「切换时序」，导入文件。点「测量四款」，在「样式对照」里选「导出整组」。
3. 把记录拖回实验室。选「最慢帧」或点选一个阶段，查看当时的动画、窗口耗时与系统预算。按方向键逐帧查看。
4. 选「前后分屏」拖动分界线，或选「高亮变化」查看变化区域。点「保存报告」，收件人打开网页就能回到这次采样，导出 CSV 或重新编辑时序。

![在轻锁第 145 帧查看耗时、阶段统计和同一时序的四款动画](../assets/motion-measurement.png)

离线包中的 `retry-scene.json` 可直接导入手机。将 `retry-comparison.json` 单独拖进实验室，可打开上述四份记录和比较位置。

同一时序最多比较八份记录，跨样式时按动画时刻对齐。横轴可放大到一秒。模拟 60、90、120 Hz 时，统计按所选刷新率计算，系统给出的原始预算单独保留。文件结构见[时序与帧记录](../showcase/inspection/README.md)。

相邻帧对照使用 372 × 258 的透明画布。预乘透明度后，任一颜色通道或透明度相差至少 12 级的像素以橙色标出。[跨平台对照](inspection/README.md)比较同一时刻的 Android 与浏览器画面。

## 绘制与导出

Android 和浏览器共用 `DemoTimeline`，从事件时间计算扫描相位和结果进度。[TeaVM](https://teavm.org/docs/tooling/gradle.html) 将[清单](../showcase/renderer.list)中的 21 个 Java 绘图类编译到浏览器，绘图调用由 [Canvas 2D 适配层](web/canvas.js)执行。

光环的点阵直接采样四边形。灵动岛的多层轨迹先在同一个缓冲区混合，再上传变化的矩形。每款保留上一幅画面，[绘图输入](web/raster.js)相同时只更新时间。默认 7.1 秒四格动画每秒采样 30 次，852 次绘图请求中实际重绘 639 次，减少 25%。

导出 [APNG](https://www.w3.org/TR/png-3/) 时单独保存封面和完整首帧，其余帧只记录变化范围。最后一帧的显示时长按剩余时间计算。4.880 秒样例按每秒 15 帧采样，导出 73 帧和一张封面，半速播放时长为 9.760 秒。

[对齐事件](docs/sampling.md)通过调整帧时长保留失败、允许上滑、重试和成功时刻。用 14,000 组短重试测试，等间隔采样每秒 15 帧时跳过 6,567 次，对齐后全部保留。点「打开」选择实验室导出的原始 PNG，恢复时序、样式、封面和导出设置。

## 画面与性能

默认时序以 Android 15 模拟器的 213 张四格画面为参考，每格 680 × 488。任一 RGB 通道与背景相差至少 24 级的像素算前景。按样式累加交集和并集像素数，再计算交并比。通道误差是并集区域内 RGB 各通道的平均绝对差，范围为 0 到 255。

| 样式 | Chrome 交并比 | 通道误差 | WebKit 交并比 | 通道误差 |
| --- | ---: | ---: | ---: | ---: |
| 面容光环 | 99.617% | 0.824 | 99.839% | 0.630 |
| 灵动岛 | 99.903% | 0.508 | 99.990% | 1.003 |
| 聚焦 | 99.781% | 0.603 | 99.907% | 0.413 |
| 轻锁 | 99.509% | 2.235 | 99.826% | 1.869 |

在 Windows 上比较四块画布同屏绘制的耗时。两种实现各预热一轮，再交替测五轮，每轮取 213 个时刻。每个时刻都强制重绘四款。下表统计浏览器绘图调用耗时，单位为毫秒。完整版本与各款分项见[测量记录](docs/measurements.json)。

| 环境 | 逐次传输中位数 | 批量绘制中位数 | 逐次传输 P95 | 批量绘制 P95 |
| --- | ---: | ---: | ---: | ---: |
| Chrome 159 | 2.4 | 1.8 | 10.0 | 5.8 |
| WebKit 26.6 | 37 | 20 | 139 | 60 |

## 构建与复测

在本目录使用 JDK 17、Node.js 24、Python 3 和 Chrome。Windows 下将 `../gradlew` 换成 `..\gradlew.bat`。

```sh
../gradlew -p . generateJavaScript motionReference
npm ci --prefix ../tools/playback --ignore-scripts --no-fund --no-audit
node build.mjs
node inspection/case.mjs
node --test tests/*.test.mjs
python -B -m unittest discover -s inspection/timeline
node tests/timeline.mjs
node tests/studio.mjs
node tests/export-scene.mjs
node tests/device.mjs
node tests/pair.mjs
node tests/reuse.mjs
node tests/encoder.mjs
node tests/movie.mjs
node tests/movie.mjs --scene
node tests/movie.mjs --pulse
node tests/movie.mjs --pulse --uniform
node tests/cover.mjs
node tests/reopen.mjs
node tests/film.mjs
node tests/film-compare.mjs
node tests/film-reopen.mjs
node tests/refresh.mjs
node tests/refresh-sweep.mjs
node tests/playback.mjs
node tests/hold.mjs
node tests/presentation.mjs
node tests/presentation-pixels.mjs
node tests/light.mjs
node tests/light-fit.mjs
node tests/light-speed.mjs
node tests/pulse.mjs
node tests/pulse-browser.mjs
node tests/pulse-exports.mjs
node tests/cue-sweep.mjs
node tests/case.mjs
node tests/benchmark.mjs --compare
node tests/export-benchmark.mjs 6
python package.py
```

JVM 和浏览器逐项比较 74,340 组状态。复用画面的测试另取 1,064 帧与独立重绘逐像素比较。动图测试解码封面与每一帧，核对合成后的 RGBA 和总时长。

[构建流程](../.github/workflows/showcase.yml)还会在 Android 模拟器上采集画面。按[固定回放说明](../showcase/README.md#在浏览器逐帧对比)导出 213 张四格原图后，运行 `node tests/android.mjs`。要用 WebKit 复测，先在 `tools/playback` 安装 Playwright 的 WebKit，设置环境变量 `ENGINE=webkit`。

[Android CI](../.github/workflows/android.yml) 在主分支和 `codex/` 分支上分别运行单元测试、构建和 lint。Robolectric 的 Android 运行包按 `app/build.gradle` 缓存。动效回放、逐帧读数和浏览器导出见 [Motion showcase](../.github/workflows/showcase.yml) 的独立报告。

[手机布局](docs/phone.png)　[轻锁复测界面](docs/check-phone.png)　[自定义时序的画面对照数据](docs/scene-comparison.json)

## 许可

项目代码采用 [MIT](../LICENSE)。离线文件附有 [TeaVM 的 Apache 2.0 许可](https://github.com/konsoletyper/teavm/blob/0.17.1/LICENSE)和 [Noto Sans SC 的字体许可](type/OFL.txt)。提示文字采用 Noto Sans SC Medium 字形子集。
