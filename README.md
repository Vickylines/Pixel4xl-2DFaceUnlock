# 2D 人脸解锁

[![Android CI](https://github.com/Vickylines/Pixel4xl-2DFaceUnlock/actions/workflows/android.yml/badge.svg)](https://github.com/Vickylines/Pixel4xl-2DFaceUnlock/actions/workflows/android.yml)
[![Release](https://img.shields.io/github/v/release/Vickylines/Pixel4xl-2DFaceUnlock)](https://github.com/Vickylines/Pixel4xl-2DFaceUnlock/releases/latest)
[![MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

为 Pixel 和类原生 Android 系统开发的 LSPosed 模块。亮屏后，前置摄像头在本机识别面容。锁图标打开即可上滑进入系统。

[下载正式版](https://github.com/Vickylines/Pixel4xl-2DFaceUnlock/releases/latest)　[更新日志](CHANGELOG.md)　[兼容性](COMPATIBILITY.md)　[安全与隐私](SECURITY.md)

## 锁屏动画

![从左至右为面容光环、灵动岛、聚焦、轻锁，依次展示扫描与成功](assets/lockscreen-preview.webp)

从左至右为面容光环、灵动岛、聚焦和轻锁。打开「锁屏动画」切换样式，点「预览动画」体验识别、成功和失败。图中四款动画均由 Pixel 4 XL 上的项目渲染器绘制。

### 在浏览器中调整动画

[下载离线演示](https://raw.githubusercontent.com/Vickylines/Pixel4xl-2DFaceUnlock/main/studio/docs/Pixel-Motion-Studio.zip)　[调整动画时序](studio/README.md)　[复测轻锁阴影](studio/inspection/README.md)

解压后打开 `pixel-motion.html`，把「成功」标记拖到「重试」旁边，观察四款动画如何从扫描接上成功反馈。可以手动录制上滑重试，导出时序、可编辑网页或循环动图。

![锁屏动画实验室中的同步预览和事件时间轴](assets/motion-studio.png)

打开 `pixel-motion-light.html`，用[壁纸试片](studio/docs/light.md)比较四款动画。先在暮港的晚霞中移动轻锁，再固定轻锁，换一幅取景。可以导出壁纸、两张并排的试片和 43 帧读数。

打开 `pixel-motion-presentation.html`，点「查看两次回放」。在同一台 Android 15 模拟器上，比较 45 Hz 与 90 Hz 渲染时的[重试画面](studio/docs/presentation.md)。选中 1,922 毫秒那一帧，放大文字差异，再追到系统合成记录。也可以直接看[一页报告](studio/docs/presentation.pdf)。

打开 `pixel-motion-hold.html`，把重试时长从 8 毫秒调到 9 毫秒。36 轮试播的回调时间保持原样，选中重试的轮数从 26 变成 27。往下翻，把四种时长的试算和重新导出动图后的 144 轮记录放在一起看。打开 `pixel-motion-playback.html`，可以在[两次原速回放](studio/docs/playback.md)间切换，或在自己的浏览器里试播。

打开 `pixel-motion-alignment.html`，查看两款动画相差 168 毫秒的采样。点「回到基准帧」可恢复聚焦的第 104 帧，或导出带时间和窗口耗时的[对照图](assets/motion-alignment.png)。

打开 `pixel-motion-sampling.html`，点「导出画面」和「对齐事件」。[8 毫秒的重试](studio/docs/sampling.md)出现在第 30 帧，下一帧就是成功。保存动图，再将 PNG 拖回实验室继续编辑。

打开 `pixel-motion-proof.html`，在 1,928 毫秒[对照两份原图](studio/docs/film-review.md)。左侧还在提示上滑，右侧已经成功。可以逐毫秒移动时间轴，保存当前对照图或整份交互报告。

打开 `pixel-motion-refresh.html`，看第 30 帧为什么会在 [60 Hz 模拟中消失](studio/docs/display.md)。向左挪一格，比较首次刷新差了多少时间。选用 0.25 倍速，另存一份节奏更慢的动图。

打开 `pixel-motion-check.html`，浏览器会按 Android 记录的 216 个时刻重绘轻锁。点「查看 3.200 秒」，橙色标出原版阴影少画的像素。切换到「窗口耗时」，可以查看同一帧的绘制、GPU 和系统预算。

![第 145 帧的 Android 参考图、原版阴影和修复结果](assets/motion-shadow.png)

### 在普通手机上体验

[独立演示](showcase/README.md)支持 Android 10 及以上版本。它用模拟事件驱动项目的绘图代码，权限列表为空。点「失败」后在画面上轻扫即可重试。

点「切换时序」导入浏览器录制的事件，再选「测量四款」。在[样式对照](assets/motion-batch.png)里比较 P95 和超时帧数，点「导出整组」。把 JSON 拖回实验室，可逐帧查看并保存离线报告。

[固定录制回放](showcase/README.md#在浏览器逐帧对比)使用 Android 模拟器录制的 213 张四格画面，支持双款对比、逐帧分析和窗口耗时对照。

![四种样式在 3.800 秒的变化区域，金色标出了与前一帧不同的像素](assets/motion-analysis.png)

## 安装

设备需要前置相机、Root、兼容的 LSPosed 框架和系统屏幕锁。适配范围为 Android 10 至 17 的类原生系统。

1. 从 [GitHub Releases](https://github.com/Vickylines/Pixel4xl-2DFaceUnlock/releases/latest) 下载并安装 `Pixel2DFaceUnlock-universal-*.apk`。
2. 在 LSPosed 中启用模块，作用域只选「系统界面」`com.android.systemui`。
3. 重启手机，先用系统密码解锁一次。
4. 打开应用，点「录入面容」，按系统提示确认身份并授权相机。
5. 点「测试识别」，再按习惯选择严格、均衡或便捷模式。

升级时直接覆盖安装，可保留录入数据和设置。重启后，点首页右上角的「连接与关于」查看模块状态。此处也可手动检查更新，下载交给系统浏览器。

### 运行检查

打开「连接与关于」中的「运行检查」。页面列出系统界面、屏幕锁和相机权限，再根据本次开机收到的适配信息显示亮屏通知、锁屏动画和相机宿主保护。按底部建议调整后，点右上角刷新。

反馈兼容性问题时，可点「复制摘要」分享页面上的文字。摘要仅包含版本、Android API、状态和操作建议。

## 使用

- 在锁屏时钟页，识别成功后上滑进入系统。已经打开密码键盘时，成功后可直接进入系统。
- 识别失败后，从提示上滑可重新识别，也可直接输入密码。
- 开机首次解锁、锁定模式和系统要求强认证时，使用系统密码。

普通前摄的 2D 识别存在照片或视频冒用风险，适合日常锁屏。支付和应用验证仍由系统与对应应用处理。

## 构建

使用 JDK 17 和 Android SDK 36。Windows 可运行 `build.ps1`。

```sh
./gradlew :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
```

APK 位于 `app/build/outputs/apk/release/`。本地构建使用本机签名。覆盖升级请下载正式版。

独立验证包使用独立包名和合成测试数据，可在开发设备上运行。

```sh
./gradlew :app:assembleValidation :app:assembleValidationAndroidTest -Pvalidation
```

## 许可

项目自有源码采用 [MIT 许可](LICENSE)。随包提供 [MobileFaceNet 模型来源](app/src/main/assets/models/provenance.json)、[第三方许可](app/src/main/assets/licenses)和[测试图片出处](app/src/androidTest/assets/astronaut-LICENSE.txt)。
