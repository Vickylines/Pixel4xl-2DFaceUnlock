package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.animation.LinearInterpolator;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import java.util.Locale;

/** Offline, permission-free renderer demo. All states are driven by a local timeline. */
public final class ShowcaseActivity extends Activity implements FrameReport.Actions {
    private final DemoUi ui = new DemoUi(this);
    private final Button[] styles = new Button[AnimationStyle.COUNT];
    private final Button[] stops = new Button[4];
    private final ValueAnimator clock = ValueAnimator.ofInt(0, DemoTimeline.END);
    private MotionStage stage;
    private SeekBar scrubber;
    private TextView caption, elapsed;
    private Button playback, measure;
    private TextView guidance;
    private WindowSampler sampler;
    private TraceFile reports;
    private FrameReport report;
    private int previousTime, reopen = -1;
    private int style, position, lastStep = -1, lastStamp = Integer.MIN_VALUE, announcedStyle = -1;
    private boolean animate, playing, foreground;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        animate = ValueAnimator.areAnimatorsEnabled();
        reports = (TraceFile)getLastNonConfigurationInstance();
        if (reports == null) reports = new TraceFile();
        if (state != null) reopen = state.getInt("report", -1);
        style = state == null ? AnimationStyle.FACE : AnimationStyle.normalize(state.getInt("style"));
        position = state == null ? (animate ? 0 : DemoTimeline.SCAN_SAMPLE) : state.getInt("time");
        playing = animate && (state == null || state.getBoolean("play"));
        clock.setInterpolator(new LinearInterpolator());
        clock.addUpdateListener(value -> {
            render((int) value.getAnimatedValue());
            if (position == DemoTimeline.END) {
                playing = false;
                updatePlayback();
                if (sampler != null) sampler.playbackFinished();
            }
        });
        setContentView(content());
        selectStyle(style);
        updatePlayback();
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        animate = ValueAnimator.areAnimatorsEnabled();
        if (!animate) playing = false;
        render(position);
        runClock();
        refreshMeasure();
        if (reopen >= 0 && reports.current(style) != null) present(reopen);
        reopen = -1;
    }

    @Override protected void onPause() {
        foreground = false;
        if (sampler != null) cancelMeasurement();
        clock.cancel();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putInt("style", style);
        state.putInt("time", sampler == null ? position : previousTime);
        state.putBoolean("play", playing && sampler == null);
        if (report != null && report.isShowing()) state.putInt("report",report.index());
        super.onSaveInstanceState(state);
    }

    @Override public Object onRetainNonConfigurationInstance() { return reports; }

    @Override protected void onDestroy() {
        if (report != null) report.dismiss();
        super.onDestroy();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == TraceFile.SAVE)
            reports.complete(this, resultCode == RESULT_OK && data != null ? data.getData() : null);
    }

    private View content() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(INK);
        if (Build.VERSION.SDK_INT >= 30) {
            scroll.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets padding = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(padding.left, padding.top, padding.right, padding.bottom);
                return insets;
            });
        }
        LinearLayout root = ui.row(true);
        int edge = ui.dp(20);
        root.setPadding(edge, ui.dp(22), edge, ui.dp(26));
        scroll.addView(root);
        scroll.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> {
            int margin = Math.max(edge, (r-l-scroll.getPaddingLeft()-scroll.getPaddingRight()-ui.dp(600))/2);
            if (root.getPaddingLeft() != margin) root.setPadding(margin, ui.dp(22), margin, ui.dp(26));
        });
        TextView title = ui.text("锁屏动画", 28, PAPER, true);
        title.setAccessibilityHeading(true);
        boolean large = getResources().getConfiguration().fontScale > 1.35f;
        LinearLayout header = ui.row(large);
        header.addView(title, large ? ui.full(0) : ui.cell(0));
        measure = ui.action("测量帧耗时", false);
        measure.setTag("measure");
        measure.setTextColor(BLUE);
        measure.setOnClickListener(v -> {
            if (sampler != null) cancelMeasurement();
            else if (reports.current(style) != null) present(-1);
            else repeat();
        });
        if (large) header.addView(measure, ui.full(8));
        else header.addView(measure);
        root.addView(header, ui.full(0));
        guidance = ui.text("", 14, MUTED, false);
        guidance.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        root.addView(guidance, ui.full(6));

        FrameLayout window = new FrameLayout(this);
        window.setBackground(ui.shape(PANEL, 24, 0));
        window.setClipToOutline(true);
        stage = new MotionStage(this);
        stage.setTag("stage");
        stage.setOnClickListener(v -> {
            if (position >= DemoTimeline.FAILURE && position < DemoTimeline.RETRY) {
                seek(DemoTimeline.RETRY, animate);
            } else {
                toggle();
            }
        });
        window.addView(stage, new FrameLayout.LayoutParams(-1,-1));
        caption = ui.text("", 16, PAPER, true);
        caption.setGravity(Gravity.CENTER);
        caption.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams bottom = new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM);
        bottom.bottomMargin = ui.dp(18);
        window.addView(caption, bottom);
        LinearLayout.LayoutParams scene = ui.full(20);
        int height = getResources().getConfiguration().screenHeightDp;
        scene.height = ui.dp(Math.min(330, Math.max(202, height * .31f)));
        root.addView(window, scene);

        LinearLayout transport = ui.row(false);
        playback = ui.button("播放");
        playback.setTag("play");
        playback.setOnClickListener(v -> toggle());
        paintButton(playback, true);
        transport.addView(playback, new LinearLayout.LayoutParams(-2,-2));
        scrubber = new SeekBar(this);
        scrubber.setTag("time");
        scrubber.setMax(DemoTimeline.END);
        scrubber.setMinHeight(ui.dp(48));
        scrubber.setContentDescription("动画时间轴");
        scrubber.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int value, boolean fromUser) {
                if (fromUser) seek(value, false);
            }
            @Override public void onStartTrackingTouch(SeekBar bar) { seek(position, false); }
            @Override public void onStopTrackingTouch(SeekBar bar) { }
        });
        transport.addView(scrubber, new LinearLayout.LayoutParams(0,-2,1));
        elapsed = ui.text("",14,MUTED,false);
        elapsed.setFontFeatureSettings("tnum");
        elapsed.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        elapsed.setTag("elapsed");
        elapsed.setMinWidth((int) Math.ceil(elapsed.getPaint().measureText("0.000 s")) + ui.dp(4));
        elapsed.setGravity(Gravity.END);
        transport.addView(elapsed);
        root.addView(transport, ui.full(14));

        String[] phases = {"扫描","失败","重试","成功"};
        int[] samples = {DemoTimeline.SCAN_SAMPLE, DemoTimeline.HINT_SAMPLE,
                DemoTimeline.RETRY + 270, DemoTimeline.SUCCESS + 605};
        boolean stack = getResources().getConfiguration().fontScale > 1.45f
                || getResources().getConfiguration().screenWidthDp < 338;
        int stepColumns = stack ? 2 : 4;
        LinearLayout steps = null;
        for (int i=0; i<phases.length; i++) {
            int sample = samples[i];
            Button step = ui.button(phases[i]);
            step.setTag("step-" + i);
            step.setOnClickListener(v -> seek(sample, false));
            if (i % stepColumns == 0) {
                steps = ui.row(false);
                root.addView(steps, ui.full(10));
            }
            steps.addView(step, ui.cell(i % stepColumns));
            stops[i] = step;
        }
        TextView label = ui.text("动画样式", 18, PAPER, true);
        label.setAccessibilityHeading(true);
        root.addView(label, ui.full(24));
        int columns = stack ? 1 : 2;
        for (int first=0; first<styles.length; first+=columns) {
            LinearLayout line = ui.row(false);
            for (int col=0; col<columns; col++) {
                int index = first + col;
                int option = AnimationStyle.at(index);
                Button tile = ui.button(AnimationStyle.name(option));
                tile.setTag("style-" + index);
                tile.setMinHeight(ui.dp(72));
                tile.setCompoundDrawablesRelativeWithIntrinsicBounds(thumbnail(option), null, null, null);
                tile.setCompoundDrawablePadding(ui.dp(4));
                tile.setOnClickListener(v -> selectStyle(option));
                line.addView(tile, ui.cell(col));
                styles[index] = tile;
            }
            root.addView(line, ui.full(10));
        }
        root.addView(ui.text("演示使用模拟结果。识别失败时，点按或上滑重试。",13,MUTED,false), ui.full(18));
        return scroll;
    }

    private BitmapDrawable thumbnail(int option) {
        UnlockFaceAnimationView example = new UnlockFaceAnimationView(this, option);
        int w = ui.dp(176), h = ui.dp(88);
        example.layout(0, 0, w, h);
        Bitmap bitmap = Bitmap.createBitmap(ui.dp(48),ui.dp(48), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        float amount = bitmap.getWidth() / (float) h;
        canvas.translate(-bitmap.getWidth() / 2f,0);
        canvas.scale(amount, amount);
        example.drawThumbnail(canvas);
        return new BitmapDrawable(getResources(), bitmap);
    }

    private void selectStyle(int chosen) {
        style = chosen;
        refreshMeasure();
        for (int i=0; i<styles.length; i++) {
            Button tile = styles[i];
            boolean selected = chosen == AnimationStyle.at(i);
            tile.setSelected(selected);
            tile.setTextColor(selected ? ACCENT : PAPER);
            tile.setBackground(ui.ripple(ui.shape(selected ? 0xff352e26 : PANEL,18, selected ? ACCENT : 0)));
        }
        render(position);
    }

    private void refreshMeasure() {
        boolean recording = sampler != null;
        boolean saved = reports.current(style) != null;
        measure.setText(recording ? "取消测量" : saved ? "查看报告" : "测量帧耗时");
        measure.setEnabled(animate || saved);
        measure.setAlpha(measure.isEnabled() ? 1 : .55f);
        guidance.setText(recording ? "正在测量 " + AnimationStyle.name(style) + "，本轮播放 7.1 秒。"
                : !animate ? "系统动画已关闭。用下一步检查静态反馈。"
                : "拖动时间轴，比较同一时刻的四种反馈。");
        for (Button b : styles) b.setEnabled(!recording);
        for (Button b : stops) b.setEnabled(!recording);
        scrubber.setEnabled(!recording);
        playback.setEnabled(!recording);
        stage.setEnabled(!recording);
    }

    private void present(int selected) {
        seek(position, false);
        report = new FrameReport(this, reports.current(style), reports.latest, selected, this);
        report.setOnDismissListener(d -> { if (d == report) report = null; });
        report.show();
    }

    @Override public void repeat() {
        if (!ValueAnimator.areAnimatorsEnabled()) {
            Toast.makeText(this, "测量时请开启系统动画", Toast.LENGTH_SHORT).show();
            return;
        }
        previousTime = position;
        sampler = new WindowSampler(getWindow(), stage, style, trace -> {
            sampler = null;
            if (trace.frames.length > 0) reports.remember(trace);
            refreshMeasure();
            if (trace.frames.length > 0) present(-1);
            else {
                seek(previousTime, false);
                Toast.makeText(this, "窗口正忙，请重新测量", Toast.LENGTH_SHORT).show();
            }
        });
        refreshMeasure();
        seek(0, true);
    }

    private void cancelMeasurement() {
        sampler.cancel();
        sampler = null;
        seek(previousTime, false);
        refreshMeasure();
    }

    @Override public void inspect(int at) { seek(at,false); }
    @Override public void save(FrameTrace trace) { reports.choose(this,trace); }
    FrameReport activeReport() { return report; }

    private void toggle() {
        if (!animate) {
            int next = position < DemoTimeline.FAILURE ? 1 : position < DemoTimeline.RETRY ? 2
                    : position < DemoTimeline.SUCCESS ? 3 : 0;
            stops[next].performClick();
        } else seek(position == DemoTimeline.END ? 0 : position, !playing);
    }

    private void seek(int at, boolean play) {
        clock.cancel();
        playing = play;
        render(at);
        runClock();
    }

    private void runClock() {
        updatePlayback();
        if (!foreground || !playing || !animate) return;
        clock.setIntValues(position, DemoTimeline.END);
        clock.setDuration(DemoTimeline.END - position);
        clock.start();
    }

    private void updatePlayback() {
        showTime(position);
        playback.setText(!animate ? "下一步" : playing ? "暂停" : position == DemoTimeline.END ? "重播" : "播放");
    }

    private void render(int at) {
        position = at;
        stage.update(style, at, animate);
        if (scrubber.getProgress() != at) scrubber.setProgress(at);
        int phase = at < DemoTimeline.FAILURE ? 0 : at < DemoTimeline.RETRY ? 1 : at < DemoTimeline.SUCCESS ? 2 : 3;
        if (phase != lastStep) {
            for (int i=0;i<stops.length;i++) paintButton(stops[i], i == phase);
            lastStep = phase;
        }
        showTime(at);
        String feedback = DemoTimeline.caption(at);
        if (announcedStyle != style || !feedback.contentEquals(caption.getText())) {
            caption.setText(feedback);
            stage.setContentDescription(AnimationStyle.name(style) + "，" + feedback);
            announcedStyle = style;
        }
    }

    private void showTime(int ms) {
        // Only touch the label ten times per second while playing. Paused seeks show the exact time.
        int key = playing ? ms / 100 : -1 - ms;
        if (lastStamp == key) return;
        lastStamp = key;
        String stamp = playing ? key / 10 + "." + key % 10 + " s"
                : String.format(Locale.ROOT, "%d.%03d s", ms / 1000, ms % 1000);
        elapsed.setText(stamp);
        if (Build.VERSION.SDK_INT >= 30) scrubber.setStateDescription(stamp);
    }

    private void paintButton(Button button, boolean selected) {
        button.setSelected(button != playback && selected);
        button.setTextColor(selected ? INK : PAPER);
        button.setBackground(ui.ripple(ui.shape(selected ? ACCENT : PANEL, 14, 0)));
    }
}
