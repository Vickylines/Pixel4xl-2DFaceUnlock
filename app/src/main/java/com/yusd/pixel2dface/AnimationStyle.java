package com.yusd.pixel2dface;

/** Stable persisted IDs shared by app settings, IPC and the SystemUI renderer. */
final class AnimationStyle {
    static final int FACE = 0, ISLAND = 1, FOCUS = 5, PADLOCK = 6;
    // IDs 2 through 4 belonged to removed styles and remain reserved.
    private static final int[] IDS = {FACE, ISLAND, FOCUS, PADLOCK};
    private static final String[] NAMES = {"面容光环", "灵动岛", "聚焦", "轻锁"};
    static final int COUNT = IDS.length;
    private AnimationStyle() { }

    static int at(int position) { return IDS[position]; }

    static int positionOf(int style) {
        for (int position = 0; position < IDS.length; position++) {
            if (IDS[position] == style) return position;
        }
        return 0;
    }

    static long cycle(int style) {
        return switch (style) {
            case ISLAND -> IslandMotion.CYCLE_MS;
            case FOCUS -> FocusMotion.CYCLE_MS;
            case PADLOCK -> PadlockGlyph.CYCLE_MS;
            default -> FaceHalo.CYCLE_MS;
        };
    }

    static long successDuration(int style, float age, float phase) {
        return switch (style) {
            case ISLAND -> IslandMotion.resultDuration(age);
            case FOCUS -> FocusMotion.resultDuration(phase, false);
            case PADLOCK -> PadlockGlyph.DURATION_MS;
            default -> FaceHalo.RESULT_MS;
        };
    }

    static int normalize(int value) { return at(positionOf(value)); }
    static String name(int style) { return NAMES[positionOf(style)]; }
}
