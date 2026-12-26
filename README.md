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

[下载锁屏动画实验室](https://raw.githubusercontent.com/Vickylines/Pixel4xl-2DFaceUnlock/codex/portfolio-20261226/studio/docs/Pixel-Motion-Studio.zip)　[查看原理和测量数据](studio/README.md)

解压后打开 `pixel-motion.html`。拖动失败、重试和成功标记，比较四款动画如何衔接。也可以手动录制一次上滑重试，保存为可编辑网页或循环动图。实验室直接运行由项目 Java 绘图代码编译而成的脚本，支持离线使用。

![锁屏动画实验室中的同步预览和事件时间轴](assets/motion-studio.png)

### 在普通手机上体验

[独立演示](showcase/README.md) 支持 Android 10 及以上版本。点「失败」，在画面上轻轻上滑即可重试。拖动时间轴，再切换样式，可以比较同一时刻的四种反馈。演示用本地模拟事件驱动主应用的绘图代码，权限列表为空。点「测量帧耗时」可以定位播放过程中最慢的一帧。

[浏览器对比页](showcase/README.md#在浏览器逐帧对比) 使用同一时间轴上的 213 帧 Android 录制画面。打开「逐帧分析」，可标出相邻画面变化的像素，或拖入手机导出的 JSON，对照样式、时间和窗口耗时。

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
