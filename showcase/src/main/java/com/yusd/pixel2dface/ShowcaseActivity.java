package com.yusd.pixel2dface;

import static com.yusd.pixel2dface.DemoUi.*;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Rect;
import android.graphics.drawable.BitmapDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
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
    private final ValueAnimator clock = ValueAnimator.ofInt(0, 1);
    private MotionStage stage;
    private ScrollView scroll;
    private SeekBar scrubber;
    private TextView caption, elapsed, activeClip, guidance;
    private Button playback, measure, measureAll, choose;
    private MeasurementRun run;
    private final Runnable capture = this::startCapture;
    private final Runnable warmUp = () -> stage.postOnAnimation(capture);
    private LinearLayout steps;
    private WindowSampler sampler;
    private Session session;
    private FrameReport report;
    private ClipPicker picker;
    private int reopen = -1, referenceStyle;
    private int style, position, lastStep = -1, lastStamp = Integer.MIN_VALUE, announcedStyle = -1;
    private boolean animate, playing, foreground, reopenPicker, reopenGroup;

    private static final class Session {
        final ClipFile input = new ClipFile();
        final TraceFile output = new TraceFile();
        final ClipHistory history;

        Session(Bundle state) {
            history = ClipHistory.restore(state == null ? null : state.getIntArray("clips"));
        }
    }

    private MotionClip clip() { return session.history.active(); }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        animate = ValueAnimator.areAnimatorsEnabled();
        session = (Session)getLastNonConfigurationInstance();
        if (session == null) session = new Session(state);
        if (state != null) {
            reopen = state.getInt("report", -1);
            referenceStyle = state.getInt("referenceStyle");
            reopenPicker = state.getBoolean("picker");
            reopenGroup = state.getBoolean("comparing");
        }
        style = state == null ? AnimationStyle.FACE : AnimationStyle.normalize(state.getInt("style"));
        position = state == null ? (animate ? 0 : DemoTimeline.SCAN_SAMPLE) : state.getInt("time");
        playing = animate && (state == null || state.getBoolean("play"));
        clock.setInterpolator(new LinearInterpolator());
        clock.addUpdateListener(value -> {
            render((int) value.getAnimatedValue());
            if (position == clip().end) {
                playing = false;
                updatePlayback();
                if (sampler != null) sampler.playbackFinished();
            }
        });
        setContentView(content());
        buildSteps();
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
        if (reopen >= 0 && session.history.current(style) != null)
            present(new FramePoint(session.history.current(referenceStyle), reopen), reopenGroup);
        if (reopenPicker) showPicker();
        reopen = -1;
        reopenPicker = false;
        session.input.listen(this::imported);
    }

    @Override protected void onPause() {
        foreground = false;
        session.input.listen(null);
        if (run != null) cancelMeasurement();
        clock.cancel();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putInt("style", run == null ? style : run.initialStyle);
        state.putInt("time", run == null ? position : run.initialTime);
        state.putIntArray("clips", session.history.save());
        state.putBoolean("picker", picker != null && picker.isShowing());
        state.putBoolean("play", playing && run == null);
        if (report != null && report.isShowing()) {
            FramePoint point = report.reference();
            state.putBoolean("comparing", report.comparing());
            state.putInt("referenceStyle", point.source.style);
            state.putInt("report", point.index);
        }
        super.onSaveInstanceState(state);
    }

    @Override public Object onRetainNonConfigurationInstance() { return session; }

    @Override protected void onDestroy() {
        if (report != null) report.dismiss();
        if (picker != null) picker.dismiss();
        super.onDestroy();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == TraceFile.SAVE)
            session.output.complete(this, resultCode == RESULT_OK && data != null ? data.getData() : null);
        if (requestCode == ClipFile.OPEN && resultCode == RESULT_OK && data != null && data.getData() != null) {
            session.input.read(getApplicationContext(), data.getData());
            refreshMeasure();
        }
    }

    private void imported(ClipFile.Result result) {
        if (result.clip == null) {
            refreshMeasure();
            guidance.setText(result.error);
            return;
        }
        change(result.clip, result.style);
    }

    private void showPicker() {
        seek(position, false);
        picker = new ClipPicker(this, session.history, next -> change(next, style));
        picker.setOnDismissListener(d -> { if (d == picker) picker = null; });
        picker.show();
    }

    private void change(MotionClip next, int selected) {
        session.history.select(next);
        position = animate ? 0 : next.preview(next.phase(0));
        playing = animate;
        buildSteps();
        selectStyle(selected);
        runClock();
    }

    private View content() {
        PlayerLayout layout = new PlayerLayout(this, ui);
        scroll = layout.viewport;
        LinearLayout root = layout.player, controls = layout.controls;
        boolean split = layout.split;
        TextView title = ui.text("锁屏动画", 28, PAPER, true);
        title.setAccessibilityHeading(true);
        boolean large = getResources().getConfiguration().fontScale > 1.35f;
        LinearLayout header = ui.row(large);
        header.addView(title, large ? ui.full(0) : ui.cell(0));
        measure = ui.action("测量帧耗时", false);
        measure.setTag("measure");
        measure.setTextColor(BLUE);
        measure.setOnClickListener(v -> {
            if (run != null) cancelMeasurement();
            else if (session.history.current(style) != null) presentPeak();
            else repeat();
        });
        if (large) header.addView(measure, ui.full(8));
        else header.addView(measure);
        root.addView(header, ui.full(0));
        guidance = ui.text("", 14, MUTED, false);
        guidance.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        guidance.setTag("guidance");
        root.addView(guidance, ui.full(6));

        LinearLayout choices = ui.row(large);
        activeClip = ui.text("", 15, PAPER, true);
        activeClip.setTag("active-clip");
        activeClip.setFontFeatureSettings("tnum");
        choices.addView(activeClip, large ? ui.full(0) : ui.cell(0));
        choose = ui.action("切换时序", false);
        choose.setTag("choose-clip");
        choose.setOnClickListener(v -> showPicker());
        if (large) choices.addView(choose, ui.full(6));
        else choices.addView(choose);
        controls.addView(choices, ui.full(split ? 0 : 10));

        FrameLayout window = new FrameLayout(this);
        window.setBackground(ui.shape(PANEL, 24, 0));
        window.setClipToOutline(true);
        stage = new MotionStage(this);
        stage.setTag("stage");
        stage.setOnClickListener(v -> {
            if (clip().canRetry(position)) {
                seek(clip().retry, animate);
            } else {
                toggle();
            }
        });
        window.addView(stage, new FrameLayout.LayoutParams(-1,-1));
        caption = ui.text("", 16, PAPER, true);
        caption.setGravity(Gravity.CENTER);
        caption.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams bottom = new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM);
        bottom.bottomMargin = ui.dp(split ? 10 : 18);
        window.addView(caption, bottom);
        LinearLayout.LayoutParams scene = ui.full(split ? 8 : 12);
        // ScrollView measures the controls at their natural size, then gives the stage
        // the remaining inset-free space. Short windows keep the minimum and scroll.
        scene.height = ui.dp(split ? 174 : 202);
        scene.weight = 1f;
        root.addView(window, scene);

        LinearLayout transport = ui.row(false);
        playback = ui.button("播放");
        playback.setTag("play");
        playback.setOnClickListener(v -> toggle());
        paintButton(playback, true);
        transport.addView(playback, new LinearLayout.LayoutParams(-2,-2));
        scrubber = new SeekBar(this);
        scrubber.setTag("time");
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
        elapsed.setMinWidth((int) Math.ceil(elapsed.getPaint().measureText("00.000 s")) + ui.dp(4));
        elapsed.setGravity(Gravity.END);
        transport.addView(elapsed);
        root.addView(transport, ui.full(split ? 8 : 14));

        steps = ui.row(true);
        controls.addView(steps, ui.full(0));
        boolean stack = stackButtons();
        TextView label = ui.text("动画样式", 18, PAPER, true);
        label.setAccessibilityHeading(true);
        boolean stacked = ui.compact();
        LinearLayout comparison = ui.row(stacked);
        comparison.addView(label, stacked ? ui.full(0) : ui.cell(0));
        measureAll = ui.action("测量四款", false);
        measureAll.setTag("measure-all");
        measureAll.setTextColor(BLUE);
        measureAll.setOnClickListener(v -> startMeasurement(true));
        if (stacked) comparison.addView(measureAll, ui.full(8));
        else comparison.addView(measureAll);
        controls.addView(comparison, ui.full(split ? 12 : 18));
        int columns = stack ? 1 : 2;
        for (int first=0; first<styles.length; first+=columns) {
            LinearLayout line = ui.row(false);
            for (int col=0; col<columns; col++) {
                int index = first + col;
                int option = AnimationStyle.at(index);
                Button tile = ui.button(AnimationStyle.name(option));
                tile.setTag("style-" + index);
                tile.setMinHeight(ui.dp(split ? 64 : 72));
                tile.setCompoundDrawablesRelativeWithIntrinsicBounds(thumbnail(option), null, null, null);
                tile.setCompoundDrawablePadding(ui.dp(4));
                tile.setOnClickListener(v -> {
                    selectStyle(option);
                    stage.requestRectangleOnScreen(new Rect(0, 0, stage.getWidth(), stage.getHeight()));
                });
                line.addView(tile, ui.cell(col));
                styles[index] = tile;
            }
            controls.addView(line, ui.full(split ? 8 : 10));
        }
        return layout;
    }

    private boolean stackButtons() {
        return getResources().getConfiguration().fontScale > 1.45f
                || getResources().getConfiguration().screenWidthDp < 338;
    }

    private void buildSteps() {
        MotionClip clip = clip();
        activeClip.setText(clip.summary());
        scrubber.setMax(clip.end);
        steps.removeAllViews();
        lastStep = -1;
        String[] phases = {"扫描", "失败", "重试", "成功"};
        int columns = stackButtons() ? 2 : 4;
        int count = 0;
        LinearLayout row = null;
        for (int i = 0; i < phases.length; i++) {
            int sample = clip.preview(i);
            if (sample < 0) {
                stops[i] = null;
                continue;
            }
            int column = count++ % columns;
            if (column == 0) {
                row = ui.row(false);
                steps.addView(row, ui.full(10));
            }
            Button step = ui.button(phases[i]);
            step.setTag("step-" + i);
            step.setOnClickListener(v -> seek(sample, false));
            row.addView(step, ui.cell(column));
            stops[i] = step;
        }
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
        boolean recording = run != null;
        boolean group = recording && run.allStyles();
        boolean reading = session.input.reading();
        boolean editing = !recording && !reading;
        boolean saved = session.history.current(style) != null;
        measure.setText(recording ? "取消测量" : saved ? "查看报告" : "测量帧耗时");
        measure.setEnabled(!reading && (animate || saved));
        measure.setAlpha(measure.isEnabled() ? 1 : .55f);
        String progress = group ? run.ordinal() + " / " + run.count() : "";
        measureAll.setText(group ? "已完成 " + (run.ordinal()-1) + " / " + run.count() : "测量四款");
        measureAll.setEnabled(editing && animate);
        measureAll.setAlpha(measureAll.isEnabled() || group ? 1 : .55f);
        choose.setEnabled(editing);
        choose.setAlpha(editing ? 1 : .55f);
        guidance.setText(reading ? "正在读取时序文件。"
                : group ? "第 " + progress + " 款　正在测量" + AnimationStyle.name(style)
                : recording ? "正在测量" + AnimationStyle.name(style) + "，本轮播放 " + clip().duration() + " 秒。"
                : !animate ? "系统动画已关闭。可点按阶段名称查看静态反馈。"
                : "模拟演示。拖动时间轴，比较四款动画。");
        for (Button b : styles) b.setEnabled(editing);
        for (Button b : stops) if (b != null) b.setEnabled(editing);
        scrubber.setEnabled(editing);
        playback.setEnabled(editing && (animate || clip().success > 0));
        playback.setAlpha(playback.isEnabled() ? 1 : .55f);
        stage.setEnabled(editing);
    }

    private void presentPeak() {
        FrameTrace trace = session.history.current(style);
        present(new FramePoint(trace, trace.slowest), false);
    }

    private void present(FramePoint selected, boolean group) {
        seek(position, false);
        report = new FrameReport(this, session.history.current(style), session.history.latest(), selected, this, group);
        report.setOnDismissListener(d -> { if (d == report) report = null; });
        report.show();
    }

    @Override public void repeat() { startMeasurement(false); }

    private void startMeasurement(boolean all) {
        if (!ValueAnimator.areAnimatorsEnabled()) {
            Toast.makeText(this, "测量时请开启系统动画", Toast.LENGTH_SHORT).show();
            return;
        }
        run = new MeasurementRun(clip(), style, position, all);
        scroll.scrollTo(0, 0);
        stage.setKeepScreenOn(true);
        prepareStyle();
    }

    private void prepareStyle() {
        seek(0, false);
        selectStyle(run.style());
        // Let Android draw the new layout and renderer before sampling the
        // animation. Every style, including the first, uses the same warm-up.
        stage.postOnAnimation(warmUp);
    }

    private void startCapture() {
        sampler = new WindowSampler(getWindow(), stage, style, run.clip, this::measured);
        seek(0, true);
    }

    private void measured(FrameTrace trace) {
        sampler = null;
        if (trace.frames.length == 0) {
            cancelMeasurement();
            Toast.makeText(this, "窗口正忙，请重新测量", Toast.LENGTH_SHORT).show();
        } else if (run.accept(trace, session.history)) {
            boolean group = run.allStyles();
            finishRun(position);
            FrameTrace first = session.history.current(style);
            present(new FramePoint(first, first.slowest), group);
        } else {
            prepareStyle();
        }
    }

    private void cancelMeasurement() {
        stage.removeCallbacks(warmUp);
        stage.removeCallbacks(capture);
        if (sampler != null) sampler.cancel();
        sampler = null;
        finishRun(run.initialTime);
    }

    private void finishRun(int at) {
        int original = run.initialStyle;
        run = null;
        stage.setKeepScreenOn(false);
        seek(at, false);
        selectStyle(original);
    }

    @Override public void compare(int selectedStyle, FramePoint target) {
        selectStyle(selectedStyle);
        present(target, false);
    }

    @Override public void inspect(int at) { seek(at,false); }
    @Override public void save(FrameExport document) { session.output.choose(this, document); }
    FrameReport activeReport() { return report; }
    ClipPicker activePicker() { return picker; }

    private void toggle() {
        if (!animate) seek(clip().next(position), false);
        else seek(position == clip().end ? 0 : position, !playing);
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
        clock.setIntValues(position, clip().end);
        clock.setDuration(clip().end - position);
        clock.start();
    }

    private void updatePlayback() {
        showTime(position);
        playback.setText(!animate ? (clip().success == 0 ? "静态" : "下一步")
                : playing ? "暂停" : position == clip().end ? "重播" : "播放");
    }

    private void render(int at) {
        position = at;
        stage.update(style, at, animate, clip());
        if (scrubber.getProgress() != at) scrubber.setProgress(at);
        int phase = clip().phase(at);
        if (phase != lastStep) {
            for (int i=0;i<stops.length;i++) if (stops[i] != null) paintButton(stops[i], i == phase);
            lastStep = phase;
        }
        showTime(at);
        boolean retry = clip().canRetry(at);
        String feedback = retry ? "也可点按画面重试" : clip().caption(at);
        if (announcedStyle != style || !feedback.contentEquals(caption.getText())) {
            caption.setText(feedback);
            String action = retry ? "上滑重试，" + feedback : feedback;
            stage.setContentDescription(AnimationStyle.name(style) + "，" + action);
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
