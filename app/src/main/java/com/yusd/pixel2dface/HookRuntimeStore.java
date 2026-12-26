package com.yusd.pixel2dface;

import android.content.Context;
import android.os.SystemClock;
import android.provider.Settings;

import java.io.File;
import java.io.IOException;
import java.util.Properties;

/** Small runtime files stay separate from biometric data and use the same transaction lock. */
final class HookRuntimeStore {
    private static final String HEARTBEAT_FILE = "hook.heartbeat";
    private static final String COMPATIBILITY_FILE = "hook.compatibility";
    private static final String VERSION_FILE = "hook.version";
    private static final String SESSION_FILE = "unlock.session";
    private static final int MAX_COMPATIBILITY_BYTES = 2048;

    private HookRuntimeStore() { }

    static boolean heartbeat(Context context, String compatibility) {
        return heartbeat(context, compatibility, -1, "");
    }

    static boolean heartbeat(Context context, String compatibility, int moduleVersion, String build) {
        return heartbeat(context, compatibility, moduleVersion, build, ConnectionReport.UNKNOWN);
    }

    static boolean heartbeat(Context context, String compatibility, int moduleVersion, String build, int capabilities) {
        if (compatibility != null
                && compatibility.getBytes(java.nio.charset.StandardCharsets.UTF_8).length
                > MAX_COMPATIBILITY_BYTES) return false;
        return AtomicStoreFiles.locked(context, false, directory -> {
            long now = System.currentTimeMillis();
            File file = new File(directory, HEARTBEAT_FILE);
            long previous = heartbeatTimestamp(directory);
            // A typed report is tied to the same boot and build as the runtime
            // version. Older two- and three-field records remain readable.
            boolean changed = false;
            if (compatibility != null && !compatibility.trim().isEmpty()) {
                changed = publishIfChanged(directory, COMPATIBILITY_FILE, compatibility.trim(), MAX_COMPATIBILITY_BYTES);
            }
            if (moduleVersion >= 0) {
                String record = bootCount(context) + ":" + moduleVersion + ":" + build;
                if (capabilities != ConnectionReport.UNKNOWN) record += ":" + capabilities;
                changed |= publishIfChanged(directory, VERSION_FILE, record, 64);
            }
            if (changed || previous <= 0L || now < previous || now - previous >= 30_000L) {
                AtomicStoreFiles.writeText(file, Long.toString(now), 32);
            }
            return true;
        });
    }

    private static boolean publishIfChanged(File directory, String name, String value, int limit) throws IOException {
        File file = new File(directory, name);
        if (value.equals(readStatus(file, limit))) return false;
        AtomicStoreFiles.writeText(file, value, limit);
        return true;
    }

    // Reports are disposable. An oversized legacy file must not block the
    // next valid publication. I/O errors still propagate to the transaction.
    private static String readStatus(File file, int limit) throws IOException {
        try {
            return AtomicStoreFiles.readText(file, limit);
        } catch (AtomicStoreFiles.CorruptDataException oversized) {
            return null;
        }
    }

    /** A legacy report proves a connection but cannot identify code from a same-version rebuild. */
    static final class RuntimeVersion {
        static final RuntimeVersion UNKNOWN = new RuntimeVersion(0, "");
        final int code;
        private final String build;
        final int capabilities;

        RuntimeVersion(int code, String build) {
            this(code, build, ConnectionReport.UNKNOWN);
        }

        RuntimeVersion(int code, String build, int capabilities) {
            this.code = code;
            this.build = build;
            this.capabilities = capabilities;
        }

        boolean matchesInstalled() {
            return code == BuildConfig.VERSION_CODE && BuildConfig.MODULE_BUILD.equals(build);
        }
    }

    static RuntimeVersion runtimeVersion(Context context) {
        return AtomicStoreFiles.locked(context, RuntimeVersion.UNKNOWN, directory -> {
            String record = AtomicStoreFiles.readText(new File(directory, VERSION_FILE), 64);
            if (record == null) return RuntimeVersion.UNKNOWN;
            String[] fields = record.split(":", -1);
            if (fields.length < 2 || fields.length > 4) return RuntimeVersion.UNKNOWN;
            try {
                int boot = bootCount(context);
                int code = Integer.parseInt(fields[1]);
                if (boot < 0 || Integer.parseInt(fields[0]) != boot || code < 1)
                    return RuntimeVersion.UNKNOWN;
                int capabilities = fields.length == 4 ? Integer.parseInt(fields[3]) : ConnectionReport.UNKNOWN;
                if (capabilities < 0 || capabilities > ConnectionReport.ALL) capabilities = ConnectionReport.UNKNOWN;
                return new RuntimeVersion(code, fields.length >= 3 ? fields[2] : "", capabilities);
            } catch (NumberFormatException invalidRecord) {
                return RuntimeVersion.UNKNOWN;
            }
        });
    }

    static int moduleVersion(Context context) { return runtimeVersion(context).code; }

    static long heartbeat(Context context) {
        return AtomicStoreFiles.locked(context, 0L, directory -> {
            long value = heartbeatTimestamp(directory);
            if (value > 0L) return value;
            // Early betas stored the heartbeat alongside the template.
            return Math.max(0L, StorePolicy.longValue(
                    AtomicStoreFiles.readProperties(context, directory), "hook_heartbeat", 0L));
        });
    }

    private static long heartbeatTimestamp(File directory) throws IOException {
        String value = readStatus(new File(directory, HEARTBEAT_FILE), 32);
        if (value == null) return 0L;
        try { return Math.max(0L, Long.parseLong(value.trim())); }
        catch (NumberFormatException error) { return 0L; }
    }

    static String compatibility(Context context) {
        return AtomicStoreFiles.locked(context, "", directory -> {
            String value = AtomicStoreFiles.readText(
                    new File(directory, COMPATIBILITY_FILE), MAX_COMPATIBILITY_BYTES);
            return value == null ? "" : value.trim();
        });
    }

    static boolean authorize(Context context, String token) {
        if (!UnlockSessionPolicy.validToken(token)) return false;
        return AtomicStoreFiles.locked(context, false, directory -> {
            if (!mayUnlock(AtomicStoreFiles.readProperties(context, directory))) return false;
            return writeAuthorization(context, directory, token);
        });
    }

    /** Caller holds the store lock and has checked the configuration from that transaction. */
    static boolean writeAuthorization(Context context, File directory, String token) throws IOException {
        if (!UnlockSessionPolicy.validToken(token)) return false;
        int boot = bootCount(context);
        if (boot < 0) return false;
        AtomicStoreFiles.writeText(new File(directory, SESSION_FILE),
                UnlockSessionPolicy.create(token, System.currentTimeMillis(),
                        SystemClock.elapsedRealtime(), boot), UnlockSessionPolicy.MAX_RECORD_BYTES);
        return true;
    }

    static boolean consume(Context context, String token) {
        if (!UnlockSessionPolicy.validToken(token)) return false;
        return AtomicStoreFiles.locked(context, false, directory -> {
            return consumeAuthorization(context, directory, token)
                    && mayUnlock(AtomicStoreFiles.readProperties(context, directory));
        });
    }

    /** Delete before accepting; callers keep configuration loading in the same locked transaction. */
    static boolean consumeAuthorization(Context context, File directory, String token) throws IOException {
        if (!UnlockSessionPolicy.validToken(token)) return false;
        final String record;
        try {
            record = AtomicStoreFiles.readText(new File(directory, SESSION_FILE),
                    UnlockSessionPolicy.MAX_RECORD_BYTES);
        } catch (IOException invalidRecord) {
            invalidate(directory);
            return false;
        }
        UnlockSessionPolicy.Decision decision = UnlockSessionPolicy.inspect(record, token,
                System.currentTimeMillis(), SystemClock.elapsedRealtime(), bootCount(context));
        if (decision == UnlockSessionPolicy.Decision.KEEP_REJECT) return false;
        // Failed durable deletion must never return settings or permit a replay.
        invalidate(directory);
        return decision == UnlockSessionPolicy.Decision.CONSUME;
    }

    static void invalidate(File directory) throws IOException {
        AtomicStoreFiles.delete(new File(directory, SESSION_FILE));
    }

    private static boolean mayUnlock(Properties properties) {
        TemplateStore.StateSnapshot state = new TemplateStore.StateSnapshot(properties);
        return state.enabled && state.lockoutUntil <= System.currentTimeMillis();
    }

    private static int bootCount(Context context) {
        try {
            return Settings.Global.getInt(context.getContentResolver(),
                    Settings.Global.BOOT_COUNT, -1);
        } catch (RuntimeException unavailable) { return -1; }
    }
}
