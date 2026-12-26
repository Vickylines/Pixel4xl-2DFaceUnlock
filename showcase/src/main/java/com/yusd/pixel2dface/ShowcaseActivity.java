package com.yusd.pixel2dface;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Typeface;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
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

/** Offline, permission-free renderer demo. All states are driven by a local timeline. */
public final class ShowcaseActivity extends Activity {
    private static final int PAPER = 0xffeff3ff, MUTED = 0xffb1bcd3, ACCENT = 0xffffce7a;
    private static final int PANEL = 0xff1d2535, INK = 0xff10141f;
    private final Button[] styles = new Button[AnimationStyle.COUNT];
    private final Button[] stops = new Button[4];
    private final ValueAnimator clock = ValueAnimator.ofInt(0, DemoTimeline.END);
    private MotionStage stage;
    private SeekBar scrubber;
    private TextView caption, elapsed;
    private Button playback;
    private int style, position, lastStep = -1, lastTenth = -1, announcedStyle = -1;
    private boolean animate, playing, foreground;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        animate = ValueAnimator.areAnimatorsEnabled();
        style = state == null ? AnimationStyle.FACE : AnimationStyle.normalize(state.getInt("style"));
        position = state == null ? (animate ? 0 : DemoTimeline.SCAN_SAMPLE) : state.getInt("time");
        playing = animate && (state == null || state.getBoolean("play"));
        clock.setInterpolator(new LinearInterpolator());
        clock.addUpdateListener(value -> {
            render((int) value.getAnimatedValue());
            if (position == DemoTimeline.END) {
                playing = false;
                updatePlayback();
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
    }

    @Override protected void onPause() {
        foreground = false;
        clock.cancel();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putInt("style", style);
        state.putInt("time", position);
        state.putBoolean("play", playing);
        super.onSaveInstanceState(state);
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
        LinearLayout root = row(true);
        int edge = dp(20);
        root.setPadding(edge, dp(22), edge, dp(26));
        scroll.addView(root);
        scroll.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> {
            int margin = Math.max(edge, (r-l-scroll.getPaddingLeft()-scroll.getPaddingRight()-dp(600))/2);
            if (root.getPaddingLeft() != margin) root.setPadding(margin, dp(22), margin, dp(26));
        });
        TextView title = text("锁屏动画", 28, PAPER, true);
        title.setAccessibilityHeading(true);
        root.addView(title, full(0));
        root.addView(text("拖动时间轴，比较同一时刻的四种反馈。", 14, MUTED, false), full(6));

        FrameLayout window = new FrameLayout(this);
        window.setBackground(shape(PANEL, 24, 0));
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
        caption = text("", 16, PAPER, true);
        caption.setGravity(Gravity.CENTER);
        caption.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams bottom = new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM);
        bottom.bottomMargin = dp(18);
        window.addView(caption, bottom);
        LinearLayout.LayoutParams scene = full(20);
        int height = getResources().getConfiguration().screenHeightDp;
        scene.height = dp(Math.min(330, Math.max(202, height * .31f)));
        root.addView(window, scene);

        LinearLayout transport = row(false);
        playback = button("播放");
        playback.setTag("play");
        playback.setOnClickListener(v -> toggle());
        paintButton(playback, true);
        transport.addView(playback, new LinearLayout.LayoutParams(-2,-2));
        scrubber = new SeekBar(this);
        scrubber.setTag("time");
        scrubber.setMax(DemoTimeline.END);
        scrubber.setMinHeight(dp(48));
        scrubber.setContentDescription("动画时间轴");
        scrubber.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int value, boolean fromUser) {
                if (fromUser) seek(value, false);
            }
            @Override public void onStartTrackingTouch(SeekBar bar) { seek(position, false); }
            @Override public void onStopTrackingTouch(SeekBar bar) { }
        });
        transport.addView(scrubber, new LinearLayout.LayoutParams(0,-2,1));
        elapsed = text("",14,MUTED,false);
        elapsed.setFontFeatureSettings("tnum");
        elapsed.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        elapsed.setMinWidth(dp(45));
        elapsed.setGravity(Gravity.END);
        transport.addView(elapsed);
        root.addView(transport, full(14));

        String[] phases = {"扫描","失败","重试","成功"};
        int[] samples = {DemoTimeline.SCAN_SAMPLE, DemoTimeline.HINT_SAMPLE,
                DemoTimeline.RETRY + 270, DemoTimeline.SUCCESS + 605};
        boolean stack = getResources().getConfiguration().fontScale > 1.45f
                || getResources().getConfiguration().screenWidthDp < 338;
        int stepColumns = stack ? 2 : 4;
        LinearLayout steps = null;
        for (int i=0; i<phases.length; i++) {
            int sample = samples[i];
            Button step = button(phases[i]);
            step.setTag("step-" + i);
            step.setOnClickListener(v -> seek(sample, false));
            if (i % stepColumns == 0) {
                steps = row(false);
                root.addView(steps, full(10));
            }
            steps.addView(step, cell(i % stepColumns));
            stops[i] = step;
        }
        TextView label = text("动画样式", 18, PAPER, true);
        label.setAccessibilityHeading(true);
        root.addView(label, full(24));
        int columns = stack ? 1 : 2;
        for (int first=0; first<styles.length; first+=columns) {
            LinearLayout line = row(false);
            for (int col=0; col<columns; col++) {
                int index = first + col;
                int option = AnimationStyle.at(index);
                Button tile = button(AnimationStyle.name(option));
                tile.setTag("style-" + index);
                tile.setMinHeight(dp(72));
                tile.setCompoundDrawablesRelativeWithIntrinsicBounds(thumbnail(option), null, null, null);
                tile.setCompoundDrawablePadding(dp(4));
                tile.setOnClickListener(v -> selectStyle(option));
                line.addView(tile, cell(col));
                styles[index] = tile;
            }
            root.addView(line, full(10));
        }
        root.addView(text("演示使用模拟结果。识别失败时，点按或上滑重试。",13,MUTED,false), full(18));
        return scroll;
    }

    private BitmapDrawable thumbnail(int option) {
        UnlockFaceAnimationView example = new UnlockFaceAnimationView(this, option);
        int w = dp(176), h = dp(88);
        example.layout(0, 0, w, h);
        Bitmap bitmap = Bitmap.createBitmap(dp(48),dp(48), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        float amount = bitmap.getWidth() / (float) h;
        canvas.translate(-bitmap.getWidth() / 2f,0);
        canvas.scale(amount, amount);
        example.drawThumbnail(canvas);
        return new BitmapDrawable(getResources(), bitmap);
    }

    private void selectStyle(int chosen) {
        style = chosen;
        for (int i=0; i<styles.length; i++) {
            Button tile = styles[i];
            boolean selected = chosen == AnimationStyle.at(i);
            tile.setSelected(selected);
            tile.setTextColor(selected ? ACCENT : PAPER);
            tile.setBackground(ripple(shape(selected ? 0xff352e26 : PANEL,18, selected ? ACCENT : 0)));
        }
        render(position);
    }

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
        if (lastTenth != at / 100) {
            lastTenth = at / 100;
            String stamp = lastTenth / 10 + "." + lastTenth % 10 + " s";
            elapsed.setText(stamp);
            if (Build.VERSION.SDK_INT >= 30) scrubber.setStateDescription(stamp);
        }
        String feedback = DemoTimeline.caption(at);
        if (announcedStyle != style || !feedback.contentEquals(caption.getText())) {
            caption.setText(feedback);
            stage.setContentDescription(AnimationStyle.name(style) + "，" + feedback);
            announcedStyle = style;
        }
    }

    private void paintButton(Button button, boolean selected) {
        button.setSelected(button != playback && selected);
        button.setTextColor(selected ? INK : PAPER);
        button.setBackground(ripple(shape(selected ? ACCENT : PANEL, 14, 0)));
    }

    private LinearLayout row(boolean vertical) {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        view.setGravity(Gravity.CENTER_VERTICAL);
        return view;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextColor(color);
        label.setTextSize(size);
        label.setLineSpacing(0,1.08f);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return label;
    }

    private Button button(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextSize(15);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setMinWidth(dp(64));
        button.setMinimumWidth(0);
        button.setPaddingRelative(dp(9), dp(6), dp(9), dp(6));
        button.setStateListAnimator(null);
        return button;
    }
    private RippleDrawable ripple(GradientDrawable background) {
        return new RippleDrawable(ColorStateList.valueOf(0x38ffffff), background, null);
    }
    private GradientDrawable shape(int color, int radius, int border) {
        GradientDrawable background = new GradientDrawable();
        background.setCornerRadius(dp(radius));
        background.setColor(color);
        if (border != 0) background.setStroke(dp(1.5f),border);
        return background;
    }
    private LinearLayout.LayoutParams full(int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1,-2);
        params.topMargin = dp(top);
        return params;
    }
    private LinearLayout.LayoutParams cell(int col) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0,-2,1);
        if (col != 0) params.setMarginStart(dp(8));
        return params;
    }
    private int dp(float dp) { return Math.round(dp * getResources().getDisplayMetrics().density); }
}
