# 轻锁的阴影为什么变淡了

[下载离线演示](https://raw.githubusercontent.com/Vickylines/Pixel4xl-2DFaceUnlock/codex/portfolio-20261226/studio/docs/Pixel-Motion-Studio.zip)　[手机界面](../docs/check-phone.png)　[两种浏览器的测量记录](../docs/scene-comparison.json)

打开 `pixel-motion-check.html`，点「查看 3.200 秒」。这一帧的锁梁正在打开。切到「轮廓差异」，原版的内外边缘会出现一圈橙色。把倍率调到 8 倍，点锁梁固定一个像素，可以读到三个画面的 RGBA 值。

![第 145 帧，橙色为比 Android 少的像素，蓝色为多出的像素](../../assets/motion-shadow.png)

## 定位与修复

Android 的 [Paint.setShadowLayer](https://developer.android.com/reference/android/graphics/Paint#setShadowLayer(float,float,float,int)) 对半透明阴影采用阴影颜色自身的透明度。原版把这个颜色交给浏览器的 `shadowColor`，画笔透明度又作用了一次，过渡中的阴影随之变浅。

[当前实现](../web/paint.js)在画笔透明度足够时，先将阴影透明度除以画笔透明度。阴影比画笔更深时，分两次绘制阴影和主体。不透明阴影继续跟随画笔。

在 Chrome 159 上，3.200 秒的参考轮廓包含 1,388 个像素。原版覆盖其中 1,222 个，交并比为 88.04%。修复后覆盖全部 1,388 个，边缘多出 3 个，交并比为 99.78%。这次绘制的 Android 窗口总耗时为 50.39 毫秒，系统预算为 66.67 毫秒。

点「改善最大」查看当前浏览器改善最多的帧。选「窗口耗时」后可另找最慢帧，保存实测报告，再用[实验室](../README.md)查看相邻画面和分段耗时。

## 参考画面

[样例时序](../tests/short-retry.json)长 4.880 秒，在 1.150 秒失败、1.920 秒重试、3.100 秒成功。Android 15 模拟器依次测量四款动画，共 918 次绘制，其中 913 次匹配到窗口帧报告。完成计时后，Android Canvas 才按这些位置把图案重绘到 372 × 258 的透明画布。

浏览器读取相同的毫秒位置与 Java 时间轴。透明度达到 24 的像素算前景。交并比取交集面积除以并集面积，整段结果先累加面积再计算。颜色误差取并集内预乘透明度的 RGBA 四通道平均绝对差，范围为 0 到 255。

| 样式 | 匹配帧 / 绘制 | Chrome 原版 | Chrome 当前 | WebKit 原版 | WebKit 当前 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 面容光环 | 231 / 233 | 99.995% | 99.995% | 99.912% | 99.912% |
| 灵动岛 | 223 / 226 | 99.982% | 99.982% | 99.925% | 99.925% |
| 聚焦 | 243 / 243 | 99.983% | 99.983% | 99.939% | 99.939% |
| 轻锁 | 216 / 216 | 97.250% | 99.932% | 97.344% | 99.647% |

这组结果来自 Windows 上的 Chrome 159 和 WebKit 26.6，共比较 3,652 组画面。离线复测页只带[轻锁的原始记录和图像](../tests/padlock)，两版浏览器画面都在打开文件时生成。字体、光栅化和图形后端会影响边缘像素。

## 从源码复测

先按[构建说明](../README.md#构建与复测)生成两个 HTML。以下命令在 `studio` 目录的 Bash 中执行。原版适配层取自 [ca35064](https://github.com/Vickylines/Pixel4xl-2DFaceUnlock/commit/ca350648123e0eb5a86bdee1a427afb7fde2fbe8)。

```sh
mkdir -p reports/before
for part in geometry paint mesh canvas
do
  git show "ca35064:studio/web/$part.js" > "reports/before/$part.js"
done
node tests/case.mjs --baseline reports/before
ENGINE=webkit node tests/case.mjs --baseline reports/before
```

测试在独立页面分别运行历史适配层和当前适配层。每种浏览器核对 216 张 Android 原图、216 张原版画面、216 张当前画面的 RGBA 字节，并逐行核对导出的 CSV。

## 录制另一段动画

先按 [Android 构建说明](../../showcase/README.md#构建与验证)安装调试版和测试包。将 `emulator-5554` 替换为测试设备的序列号。在仓库根目录执行以下命令。

```sh
python tools/record_motion.py --serial emulator-5554 --scene studio/tests/short-retry.json --reference
cd studio
node tests/atlas.mjs
node inspection/pack.mjs
node tests/inspection.mjs
```

将 `--scene` 后的路径换成实验室导出的时序即可录制自己的片段。`reports/inspection.html` 保留所有参考画面、浏览器结果和原始帧记录。`reports/scene-comparison.json` 汇总每款的匹配数、交并比、颜色误差与峰值时刻。

已有上述 `reports/before` 目录时，可将两个引擎的原版与当前结果放进同一份报告。

```sh
node tests/atlas.mjs --baseline reports/before
ENGINE=webkit node tests/atlas.mjs --baseline reports/before
node inspection/pack.mjs chromium webkit
node tests/inspection.mjs
ENGINE=webkit node tests/inspection.mjs
```

打包时，相同图层只存一次。浏览器画面保存与 Android 原图逐字节异或的差值。工具裁去空白边缘、压缩、重新解压，逐帧重算交集、并集和颜色误差。点击「导出对照 CSV」可取得每帧的六项原始指标和两版画面得分。
