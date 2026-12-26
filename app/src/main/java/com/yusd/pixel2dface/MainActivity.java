package com.yusd.pixel2dface;

import android.Manifest;
import android.app.KeyguardManager;
import android.app.admin.DevicePolicyManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.activity.ComponentActivity;
import androidx.appcompat.app.AlertDialog;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.button.MaterialButtonToggleGroup;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.materialswitch.MaterialSwitch;
import com.google.android.material.snackbar.Snackbar;
import java.util.function.BooleanSupplier;

public final class MainActivity extends ComponentActivity {
    private static final int REQUEST_ENROLL = 100, REQUEST_TEST = 101, REQUEST_CAMERA = 102;
    private static final boolean VALIDATION = "validation".equals(BuildConfig.BUILD_TYPE);
    private final DeviceCredentialConfirmation credentials = new DeviceCredentialConfirmation(this);
    private final UpdateDialog updates = new UpdateDialog(this);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable statusTick = new Runnable() {
        @Override public void run() {
            if (resumed) renderSummary(System.currentTimeMillis());
        }
    };
    private TextView statusView;
    private View faceSection;
    private MaterialSwitch enabledSwitch;
    private MaterialButton primaryButton, enrollButton, testButton, deleteButton, previewButton;
    private MaterialButton animationStyleButton;
    private MaterialButton strictRecognitionButton, balancedRecognitionButton, comfortRecognitionButton;
    private MaterialButtonToggleGroup profileChooser;
    private TemplateStore.StateSnapshot displayedState;
    private AlertDialog activeDialog;
    private long heartbeat;
    private HookRuntimeStore.RuntimeVersion runtime = HookRuntimeStore.RuntimeVersion.UNKNOWN;
    private boolean rendering, saving, resumed, openingCapture;
    private int refreshGeneration;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setNavigationBarContrastEnforced(false);
        boolean lightBars = getResources().getBoolean(R.bool.light_system_bars);
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
                .setAppearanceLightStatusBars(lightBars);
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
                .setAppearanceLightNavigationBars(lightBars);
        setTitle(R.string.app_name);
        setContentView(buildContent());
        setControlsEnabled(false);
    }
    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        refreshState();
    }
    @Override protected void onPause() {
        resumed = false;
        refreshGeneration++;
        main.removeCallbacks(statusTick);
        super.onPause();
    }
    @Override protected void onDestroy() {
        credentials.cancel();
        if (activeDialog != null) {
            activeDialog.dismiss();
            activeDialog = null;
        }
        updates.close();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private View buildContent() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(true);
        scroll.setBackgroundColor(getColor(R.color.page));
        LinearLayout root = Ui.column(this);
        root.setPadding(dp(24), dp(16), dp(24), dp(32));
        scroll.addView(root);
        ViewCompat.setOnApplyWindowInsetsListener(scroll, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return windowInsets;
        });
        scroll.addOnLayoutChangeListener((view, l, t, r, b, ol, ot, or, ob) -> {
            int available = r - l - scroll.getPaddingLeft() - scroll.getPaddingRight();
            int edge = Math.max(dp(24), (available - dp(560)) / 2);
            if (root.getPaddingLeft() != edge) root.setPadding(edge, dp(16), edge, dp(32));
        });
        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.addView(Ui.heading(this, getString(R.string.app_title), 28),
                new LinearLayout.LayoutParams(0, -2, 1));
        MaterialButton about = Ui.iconButton(this, "连接与关于", R.drawable.ic_info);
        about.setOnClickListener(v -> showDiagnostics());
        header.addView(about, new LinearLayout.LayoutParams(dp(48), dp(48)));
        root.addView(header, Ui.space(this, 0, 24));
        LinearLayout hero = Ui.column(this);
        hero.setPadding(dp(20), dp(20), dp(20), dp(20));
        hero.setBackground(Ui.rounded(this, R.color.accent_surface, 28));
        LinearLayout status = new LinearLayout(this);
        status.setGravity(Gravity.CENTER_VERTICAL);
        ImageView face = new ImageView(this);
        face.setImageResource(R.drawable.ic_face_unlock);
        face.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        status.addView(face, new LinearLayout.LayoutParams(dp(46), dp(46)));
        statusView = Ui.heading(this, "读取中", 22);
        statusView.setBreakStrategy(android.graphics.text.LineBreaker.BREAK_STRATEGY_BALANCED);
        statusView.setTextColor(getColor(R.color.on_accent_surface));
        LinearLayout.LayoutParams statusText = new LinearLayout.LayoutParams(0, -2, 1);
        statusText.setMarginStart(dp(14));
        status.addView(statusView, statusText);
        hero.addView(status, Ui.space(this, 0, 18));
        primaryButton = Ui.button(this, "录入面容", true);
        primaryButton.setOnClickListener(v -> performPrimaryAction());
        hero.addView(primaryButton, new LinearLayout.LayoutParams(-1, -2));
        root.addView(hero, Ui.space(this, 0, 24));
        LinearLayout faceSettings = section(root, "面容");
        faceSection = (View) faceSettings.getParent();
        enabledSwitch = new MaterialSwitch(this);
        enabledSwitch.setText("人脸解锁");
        enabledSwitch.setTextSize(17);
        enabledSwitch.setMinHeight(dp(60));
        enabledSwitch.setOnCheckedChangeListener((button, checked) -> {
            if (rendering) return;
            rendering = true;
            button.setChecked(displayedState.enabled);
            rendering = false;
            saveProtectedSetting(() -> TemplateStore.trySetEnabled(this, checked));
        });
        if (!VALIDATION) faceSettings.addView(enabledSwitch);
        testButton = action(faceSettings, "测试识别", () -> startCapture(Constants.MODE_TEST, REQUEST_TEST));
        // Allow space for two four-character labels, both icons and the card insets.
        float scale = getResources().getConfiguration().fontScale;
        boolean stackActions = scale > 1.25f
                || getResources().getConfiguration().screenWidthDp < 172 + 128 * scale;
        LinearLayout management = stackActions ? Ui.column(this) : new LinearLayout(this);
        enrollButton = Ui.button(this, "重新录入", false);
        enrollButton.setStrokeWidth(0);
        enrollButton.setOnClickListener(v -> startCapture(Constants.MODE_ENROLL, REQUEST_ENROLL));
        management.addView(enrollButton, stackActions ? Ui.space(this, 0, 0)
                : new LinearLayout.LayoutParams(0, -2, 1));
        deleteButton = Ui.button(this, "删除面容", false);
        deleteButton.setStrokeWidth(0);
        deleteButton.setOnClickListener(v -> confirmDeletion());
        management.addView(deleteButton, stackActions ? Ui.space(this, 0, 0)
                : new LinearLayout.LayoutParams(0, -2, 1));
        faceSettings.addView(management, Ui.space(this, 2, 2));
        deleteButton.setTextColor(new ColorStateList(new int[][]{
                new int[]{-android.R.attr.state_enabled}, new int[]{}}, new int[]{
                (getColor(R.color.muted) & 0x00FFFFFF) | 0x61000000, getColor(R.color.danger)}));
        LinearLayout recognition = group(root, "识别模式");
        profileChooser = chooser();
        strictRecognitionButton = choice(profileChooser, "严格", () -> selectRecognitionProfile(0));
        balancedRecognitionButton = choice(profileChooser, "均衡", () -> selectRecognitionProfile(1));
        comfortRecognitionButton = choice(profileChooser, "便捷", () -> selectRecognitionProfile(2));
        recognition.addView(profileChooser, Ui.space(this, 0, 0));
        if (!VALIDATION) {
            LinearLayout appearance = section(root, "锁屏动画");
            if (!stackActions) appearance.setOrientation(LinearLayout.HORIZONTAL);
            animationStyleButton = action(appearance, "选择动画", () -> showDialog(
                    AnimationGallery.chooser(this, displayedState.animationStyle, this::selectAnimationStyle)));
            animationStyleButton.setIconResource(R.drawable.ic_styles);
            animationStyleButton.setIconGravity(MaterialButton.ICON_GRAVITY_TEXT_START);
            previewButton = action(appearance, "预览动画", this::showAnimationPreview);
            previewButton.setIconResource(R.drawable.ic_play);
            previewButton.setIconGravity(MaterialButton.ICON_GRAVITY_TEXT_START);
            if (!stackActions) {
                animationStyleButton.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
                previewButton.setLayoutParams(new LinearLayout.LayoutParams(-2, -2));
            }
            for (MaterialButton button : new MaterialButton[]{animationStyleButton, previewButton}) {
                button.setMinHeight(dp(52));
                button.setPaddingRelative(dp(4), dp(10), dp(4), dp(10));
                button.setIconSize(dp(22));
            }
        }
        return scroll;
    }
    private LinearLayout group(LinearLayout root, String label) {
        LinearLayout section = Ui.column(this);
        section.addView(Ui.heading(this, label, 18), Ui.space(this, 0, 12));
        root.addView(section, Ui.space(this, 0, 24));
        return section;
    }
    private LinearLayout section(LinearLayout root, String label) {
        LinearLayout section = group(root, label);
        LinearLayout content = Ui.column(this);
        content.setPadding(dp(16), dp(8), dp(16), dp(8));
        content.setBackground(Ui.rounded(this, R.color.surface, 24));
        section.addView(content);
        return content;
    }
    private MaterialButton action(LinearLayout parent, String label, Runnable action) {
        MaterialButton button = Ui.button(this, label, false);
        button.setStrokeWidth(0);
        button.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        button.setPaddingRelative(0, dp(10), 0, dp(10));
        button.setOnClickListener(v -> action.run());
        parent.addView(button, Ui.space(this, 2, 2));
        return button;
    }
    private MaterialButtonToggleGroup chooser() {
        MaterialButtonToggleGroup chooser = new MaterialButtonToggleGroup(this);
        chooser.setSingleSelection(true);
        chooser.setSelectionRequired(true);
        return chooser;
    }
    private MaterialButton choice(MaterialButtonToggleGroup chooser, String label, Runnable action) {
        MaterialButton button = Ui.button(this, label, false);
        button.setCheckable(true);
        button.setBackgroundTintList(new ColorStateList(new int[][]{
                new int[]{android.R.attr.state_checked}, new int[]{}},
                new int[]{getColor(R.color.accent_surface), getColor(R.color.surface)}));
        button.setPaddingRelative(dp(8), dp(12), dp(8), dp(12));
        button.setOnClickListener(v -> action.run());
        chooser.addView(button, new LinearLayout.LayoutParams(0, -2, 1));
        return button;
    }

    private void refreshState() {
        int request = ++refreshGeneration;
        StoreTasks.execute(() -> {
            TemplateStore.StateSnapshot state = TemplateStore.readState(this);
            long lastHeartbeat = TemplateStore.getHookHeartbeat(this);
            HookRuntimeStore.RuntimeVersion runtimeVersion = HookRuntimeStore.runtimeVersion(this);
            runOnUiThread(() -> {
                if (!resumed || isFinishing() || isDestroyed() || request != refreshGeneration) return;
                displayedState = state;
                heartbeat = lastHeartbeat;
                runtime = runtimeVersion;
                renderState();
                if (activeDialog != null && activeDialog.isShowing()) {
                    View refresh = activeDialog.findViewById(R.id.refresh_connection);
                    if (refresh != null) {
                        activeDialog.setMessage(diagnosticsDetails());
                        refresh.setEnabled(true);
                    }
                    View report = activeDialog.findViewById(R.id.refresh_report);
                    if (report != null) {
                        activeDialog.setMessage(connectionReport());
                        report.setEnabled(true);
                        activeDialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                    }
                }
                setControlsEnabled(!saving && !openingCapture && !credentials.isPending());
            });
        });
    }
    private boolean cameraGranted() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }
    private boolean deviceSecure() { return getSystemService(KeyguardManager.class).isDeviceSecure(); }
    private boolean connectedThisBoot() {
        // A boot-scoped report survives wall clock corrections after startup.
        if (runtime.code > 0) return true;
        long age = System.currentTimeMillis() - heartbeat;
        return heartbeat > 0 && age >= 0 && age <= SystemClock.elapsedRealtime();
    }
    private boolean updatePending() {
        return connectedThisBoot() && !runtime.matchesInstalled();
    }
    private void renderState() {
        faceSection.setVisibility(!displayedState.readFailed && (displayedState.enrolled
                || displayedState.legacyTemplates || !displayedState.storageAvailable) ? View.VISIBLE : View.GONE);
        rendering = true;
        enabledSwitch.setChecked(displayedState.enabled && displayedState.enrolled);
        rendering = false;
        enrollButton.setText(displayedState.enrolled ? "重新录入" : "录入面容");
        profileChooser.check((displayedState.recognitionProfile == 0 ? strictRecognitionButton
                : displayedState.recognitionProfile == 2 ? comfortRecognitionButton
                : balancedRecognitionButton).getId());
        if (!VALIDATION) animationStyleButton.setText(AnimationStyle.name(displayedState.animationStyle));
        renderSummary(System.currentTimeMillis());
    }
    void renderSummary(long now) {
        main.removeCallbacks(statusTick);
        String title, action;
        if (!deviceSecure()) { title = "先设置屏幕锁"; action = "前往设置"; }
        else if (displayedState.readFailed) { title = "面容读取失败"; action = "重新加载"; }
        else if (!displayedState.storageAvailable) { title = "面容数据异常"; action = "删除面容"; }
        else if (!displayedState.enrolled) {
            title = displayedState.legacyTemplates ? "请重新录入" : "添加你的面容";
            action = "录入面容";
        } else if (!cameraGranted()) { title = "需要相机权限"; action = "授权相机"; }
        else if (VALIDATION) { title = "面容已录入"; action = "测试识别"; }
        else if (!displayedState.enabled) { title = "解锁已关闭"; action = "开启解锁"; }
        else if (displayedState.lockoutUntil > now) {
            long remaining = displayedState.lockoutUntil - now;
            long seconds = (remaining - 1) / 1000 + 1;
            title = seconds < 60 ? seconds + " 秒后恢复" : "识别已暂停";
            if (resumed) main.postDelayed(statusTick, seconds < 60
                    ? (remaining - 1) % 1000 + 1 : Math.min(60_000, remaining - 59_000));
            action = "测试识别";
        } else if (!connectedThisBoot()) { title = "等待模块连接"; action = "查看连接"; }
        else if (updatePending()) { title = "重启后生效"; action = "查看连接"; }
        else { title = "解锁已开启"; action = "测试识别"; }
        if (!statusView.getText().toString().equals(title)) statusView.setText(title);
        if (!primaryButton.getText().toString().equals(action)) primaryButton.setText(action);
        testButton.setVisibility(displayedState.storageAvailable && displayedState.enrolled && cameraGranted()
                && !"测试识别".equals(action) ? View.VISIBLE : View.GONE);
    }
    private void performPrimaryAction() {
        if (!deviceSecure()) Ui.openSettings(this, new Intent(DevicePolicyManager.ACTION_SET_NEW_PASSWORD), -1);
        else if (displayedState.readFailed) {
            setControlsEnabled(false);
            refreshState();
        } else if (!displayedState.storageAvailable) confirmDeletion();
        else if (!displayedState.enrolled)
            startCapture(Constants.MODE_ENROLL, REQUEST_ENROLL);
        else if (!cameraGranted()) requestPermissions(new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA);
        else if (!VALIDATION && !displayedState.enabled)
            saveProtectedSetting(() -> TemplateStore.trySetEnabled(this, true));
        else if (!VALIDATION && (!connectedThisBoot() || updatePending())
                && displayedState.lockoutUntil <= System.currentTimeMillis()) showDiagnostics();
        else startCapture(Constants.MODE_TEST, REQUEST_TEST);
    }
    private void confirmDeletion() {
        showDialog(new MaterialAlertDialogBuilder(this).setTitle("删除面容并停用人脸解锁？")
                .setNegativeButton("取消", null)
                .setPositiveButton("删除", (dialog, which) ->
                        saveProtectedSetting(() -> TemplateStore.tryClearTemplates(this))));
    }
    private void selectRecognitionProfile(int profile) {
        renderState(); // Keep the saved selection until device credentials confirm the change.
        if (profile != displayedState.recognitionProfile)
            saveProtectedSetting(() -> TemplateStore.trySetRecognitionProfile(this, profile));
    }
    private void selectAnimationStyle(int style) {
        renderState();
        if (style != displayedState.animationStyle)
            saveSetting(() -> TemplateStore.trySetAnimationStyle(this, style));
    }
    private void showAnimationPreview() {
        showDialog(AnimationGallery.preview(this, displayedState.animationStyle));
    }
    private String diagnosticsDetails() {
        String version = "版本 " + BuildConfig.VERSION_NAME;
        if (VALIDATION) return version;
        String status = displayedState == null ? "读取中…"
                : !connectedThisBoot() ? "等待模块连接"
                : updatePending() ? "重启手机后生效" : "模块已连接";
        return status + "\n" + version;
    }
    private MaterialButton refreshButton(int id) {
        MaterialButton refresh = Ui.iconButton(this, "刷新", R.drawable.ic_refresh);
        refresh.setId(id);
        refresh.setOnClickListener(button -> {
            button.setEnabled(false);
            if (id == R.id.refresh_report) activeDialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
            refreshState();
        });
        return refresh;
    }

    private void showDiagnostics() {
        MaterialAlertDialogBuilder about = new MaterialAlertDialogBuilder(this)
                .setCustomTitle(Ui.dialogTitle(this, "连接与关于", refreshButton(R.id.refresh_connection)))
                .setMessage(diagnosticsDetails())
                .setNegativeButton("检查更新", (dialog, which) -> updates.check())
                .setPositiveButton("完成", null);
        if (!VALIDATION) about.setNeutralButton("运行检查", (dialog, which) -> showConnectionReport());
        showDialog(about);
    }

    private String connectionReport() {
        if (displayedState == null) return "正在读取系统状态…";
        return ConnectionReport.describe(android.os.Build.VERSION.SDK_INT, connectedThisBoot(), runtime,
                deviceSecure(), cameraGranted());
    }

    private void showConnectionReport() {
        showDialog(new MaterialAlertDialogBuilder(this)
                .setCustomTitle(Ui.dialogTitle(this, "运行检查", refreshButton(R.id.refresh_report)))
                .setMessage(connectionReport())
                .setNegativeButton("返回", (dialog, which) -> showDiagnostics())
                .setPositiveButton("复制摘要", (dialog, which) -> {
                    // Copy exactly what is visible. The report never contains a template or a raw log.
                    TextView message = ((AlertDialog) dialog).findViewById(android.R.id.message);
                    getSystemService(ClipboardManager.class).setPrimaryClip(
                            ClipData.newPlainText("2D 人脸解锁运行检查", message.getText().toString()));
                    if (android.os.Build.VERSION.SDK_INT < 33) {
                        Snackbar.make(primaryButton, "已复制运行摘要", Snackbar.LENGTH_SHORT).show();
                    }
                }));
        if (activeDialog != null && displayedState == null)
            activeDialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
    }

    private void showDialog(MaterialAlertDialogBuilder builder) {
        if (isFinishing() || isDestroyed()) return;
        if (activeDialog != null) activeDialog.dismiss();
        AlertDialog next = builder.create();
        activeDialog = next;
        next.setOnDismissListener(d -> {
            if (activeDialog == next) activeDialog = null;
        });
        next.show();
    }
    private void startCapture(String mode, int requestCode) {
        if (openingCapture || saving || credentials.isPending() || isFinishing() || isDestroyed()) return;
        openingCapture = true;
        setControlsEnabled(false);
        try {
            startActivityForResult(new Intent(this, FaceCaptureActivity.class)
                    .putExtra(Constants.EXTRA_MODE, mode), requestCode);
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            openingCapture = false;
            refreshState();
            Snackbar.make(primaryButton, "识别启动失败", Snackbar.LENGTH_LONG).show();
        }
    }
    private void saveProtectedSetting(BooleanSupplier write) {
        if (saving || credentials.isPending()) return;
        setControlsEnabled(false);
        credentials.request("确认修改设置", () -> saveSetting(write, true), this::refreshState);
    }
    private void saveSetting(BooleanSupplier write) {
        saveSetting(write, false);
    }
    private void saveSetting(BooleanSupplier write, boolean protectedSetting) {
        if (saving) return;
        saving = true;
        setControlsEnabled(false);
        StoreTasks.execute(() -> {
            boolean saved = write.getAsBoolean();
            runOnUiThread(() -> {
                saving = false;
                if (!resumed || isFinishing() || isDestroyed()) return;
                if (!saved) Snackbar.make(primaryButton, "保存失败", Snackbar.LENGTH_LONG)
                        .setAction("重试", v -> {
                            if (protectedSetting) saveProtectedSetting(write);
                            else saveSetting(write);
                        }).show();
                refreshState();
            });
        });
    }
    private void setControlsEnabled(boolean enabled) {
        boolean enrolled = displayedState != null && displayedState.enrolled;
        primaryButton.setEnabled(enabled);
        boolean editable = enabled && displayedState != null && displayedState.storageAvailable;
        enabledSwitch.setEnabled(editable && enrolled
                && (displayedState.enabled || (deviceSecure() && cameraGranted())));
        enrollButton.setEnabled(editable && deviceSecure());
        testButton.setEnabled(editable && enrolled && cameraGranted());
        deleteButton.setEnabled(enabled && displayedState != null && !displayedState.readFailed
                && (enrolled || displayedState.legacyTemplates || !displayedState.storageAvailable));
        strictRecognitionButton.setEnabled(editable);
        balancedRecognitionButton.setEnabled(editable);
        comfortRecognitionButton.setEnabled(editable);
        if (!VALIDATION) {
            animationStyleButton.setEnabled(editable);
            previewButton.setEnabled(enabled);
        }
    }
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (credentials.onActivityResult(requestCode, resultCode)) return;
        if (requestCode == REQUEST_ENROLL || requestCode == REQUEST_TEST) openingCapture = false;
        refreshState();
    }
    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != REQUEST_CAMERA) return;
        if (!cameraGranted() && !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA))
            showDialog(new MaterialAlertDialogBuilder(this).setTitle("请开启相机权限")
                    .setNegativeButton("返回", null)
                    .setPositiveButton("前往设置", (dialog, which) -> Ui.openSettings(this, new Intent(
                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())), -1)));
        refreshState();
    }
    private int dp(int value) { return Ui.dp(this, value); }
}
