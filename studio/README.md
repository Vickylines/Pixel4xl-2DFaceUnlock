# 锁屏动画实验室

[下载离线演示](https://raw.githubusercontent.com/Vickylines/Pixel4xl-2DFaceUnlock/codex/portfolio-20261226/studio/docs/Pixel-Motion-Studio.zip)　[查看测量数据](docs/measurements.json)　[手机上的布局](docs/phone.png)

解压后打开 `pixel-motion.html`。动画使用本地模拟事件，所有操作都在浏览器里完成。把演示嵌入作品集时，收起预览区会暂停播放。展开后可从原来的画面继续。

![四款同步播放，时间轴可单独调整失败、重试和成功](../assets/motion-studio.png)

## 先试一次

选「失败后重试」，把绿色的「成功」标记拖到紫色的「重试」上，两件事会同时发生。展开「成功动画时长」，把间隔从 0 调到 580 毫秒。灵动岛需要先完成入场，这段等待随间隔增加而缩短。面容光环和轻锁始终分别用 670 和 430 毫秒。

再把间隔拖过 1.32 秒。聚焦刚好开始下一轮转动，因此确认动画会变长。选 0.25 倍速播放，点画面放大，可以看到它如何从当前角度接上对勾。

## 录制和分享

1. 点「手动录制」，选「失败」。提示出现后，在画面上滑动或点「重试」，最后点「成功」。每段操作最多保留 12 秒。
2. 拖动标记调整事件。方向键每次调 10 毫秒，配合 Shift 每次调 100 毫秒。时间轴末端为收尾动画自动延长。
3. 点「保存演示」生成可编辑的 HTML。重新打开时会保留时间、视图、速度和循环设置。
4. 点「导出画面」保存截图或生成循环动图。动图支持每秒采样 15 或 30 帧，按当前速度播放，暂停的画面用作静态封面。

系统开启减少动态效果时，页面先显示静态画面。按空格可播放或暂停，左右键按每秒 30 帧步进。数字键 1 至 4 放大单款，按 0 返回同屏。

## 从 Android 到浏览器

[文件清单](../showcase/renderer.list)限定了绘图源码。Android 演示和浏览器共用 `DemoTimeline`，从事件时间推导扫描相位和结果进度。浏览器使用其中 21 个 Java 绘图类，[TeaVM](https://teavm.org/docs/tooling/gradle.html) 编译时将绘图接口接到 [Canvas 2D 适配层](web/canvas.js)。手动录制只记下事件时刻。时间轴回拖和再次播放使用同一套计算。

光环的点阵可直接采样四边形。灵动岛的多层轨迹先在同一个缓冲区混合，再上传变化的矩形。导出 [APNG](https://www.w3.org/TR/png-3/) 时先写入独立封面和完整首帧，其余帧只记录变化范围，原样保留的像素用透明值表示。取消导出会释放预览资源。

### 复现与测量

在本目录使用 JDK 17、Node.js 24、Python 3 和 Chrome。Windows 下将 `../gradlew` 换成 `..\gradlew.bat`。

```sh
../gradlew -p . generateJavaScript motionReference
npm ci --prefix ../tools/playback --ignore-scripts --no-fund --no-audit
node build.mjs
node --test tests/scenario.test.mjs tests/apng.test.mjs
node tests/timeline.mjs
node tests/studio.mjs
node tests/movie.mjs
node tests/benchmark.mjs --compare
python package.py
```

[构建流程](../.github/workflows/showcase.yml) 在 API 35 上另行运行 `node tests/android.mjs`。本地先依照 [Android 演示](../showcase/README.md) 导出默认字号的 213 张原画，再执行该命令。可用环境变量 `ENGINE=webkit` 切换到 Playwright 的 WebKit。

- JVM 和浏览器逐项比较 74,340 组状态，包含提前结束、同刻触发、倒序和静态反馈。
- 浏览器测试覆盖 320 到 1440 像素的五档宽度，实际完成录制、导出和重新打开。动图测试解码封面和全部 213 帧，将逐帧合成后的 RGBA 与独立绘制结果比对。
- 画面对照以任一颜色通道与背景相差至少 24 的像素为前景。每款合并 213 帧，取两个前景的交集像素数除以并集像素数。色差是在并集上统计的 RGB 通道平均绝对误差，单通道范围 0 至 255。

| 样式 | Chrome 前景重合率 | 通道误差 | WebKit 前景重合率 | 通道误差 |
| --- | ---: | ---: | ---: | ---: |
| 面容光环 | 99.62% | 0.824 | 99.84% | 0.630 |
| 灵动岛 | 99.90% | 0.508 | 99.99% | 1.003 |
| 聚焦 | 99.78% | 0.603 | 99.91% | 0.413 |
| 轻锁 | 99.50% | 2.243 | 99.80% | 1.892 |

在 Windows 上以四个 680 × 488 画布同屏绘制，每组先预热一轮，再交替测五轮，每轮取 213 个时间点。下表为四款合计的绘图调用耗时，单位为毫秒。浏览器版本与分项数据见[测量记录](docs/measurements.json)。Android 窗口帧耗时由[独立演示](../showcase/README.md)采集。

| 环境 | 逐次传输中位数 | 合并传输中位数 | 逐次传输 P95 | 合并传输 P95 |
| --- | ---: | ---: | ---: | ---: |
| Chrome 159 | 3.0 | 2.1 | 10.8 | 9.8 |
| WebKit 26.6 | 52 | 20 | 174 | 47 |

## 许可

项目代码采用 [MIT](../LICENSE)。离线文件附有 [TeaVM 的 Apache 2.0 许可](https://github.com/konsoletyper/teavm/blob/0.17.1/LICENSE)和 [Noto Sans SC 的字体许可](type/OFL.txt)。提示文字采用 Noto Sans SC Medium 字形子集。
