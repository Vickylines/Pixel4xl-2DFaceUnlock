"""Record a comparison on a dedicated Android emulator, with the standalone test APK installed."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess
import uuid

from match_frames import PLAYER
from report import load_run, serialize, summary

INSTRUMENTATION = PLAYER + ".test/com.yusd.pixel2dface.ShowcaseInspection"
POSITIONS = [1920, 1926, 1931, 1926, 1931, 1920, 1931, 1920, 1926]


def scene(retry):
    return dict(format="motion-scene", version=1, style=5, failureMs=1150, retryMs=retry,
                successMs=retry+8, horizonMs=4880, durationMs=4880)


def device_rates(adb):
    info = adb("shell", "dumpsys", "display").decode("utf8", "replace")
    line = next((line for line in info.splitlines() if "DisplayDeviceInfo" in line and
                 "renderFrameRate" in line and "Built-in Screen" in line), None)
    if line is None:
        raise RuntimeError("Use an Android 15 emulator with its built-in screen active")
    hz = float(re.search(r"renderFrameRate ([0-9.]+)", line)[1])
    mode = int(re.search(r"modeId (\d+)", line)[1])
    fps = float(re.search(r"\{id=" + str(mode) + r",[^}]*?fps=([0-9.]+)", line)[1])
    return round(fps), round(hz)


def measure(adb, stem, retry):
    uid = "motion-" + uuid.uuid4().hex[:16]
    remote = "/data/misc/perfetto-traces/" + uid + ".pftrace"
    config = Path(__file__).with_name("source.pbtxt").read_text("utf8").replace("TRIGGER_NAME", uid)
    pid = adb("shell", "-T", "perfetto", "--background-wait", "--txt", "-c", "-", "-o", remote,
              data=config.encode()).decode().strip()
    try:
        payload = base64.b64encode(serialize(scene(retry))).decode("ascii")
        log = adb("shell", "am", "instrument", "-w", "-e", "scene64", payload, "-e",
                  "presentation", "true", INSTRUMENTATION)
    finally:
        adb("shell", "trigger_perfetto", uid)

    wait = f"while test -d /proc/{int(pid)}; do sleep 0.2; done\n"
    adb("shell", "-T", "sh", data=wait.encode(), seconds=15)
    try:
        if b"PASS: presentation capture" not in log:
            raise RuntimeError(log.decode("utf8", "replace"))
        adb("pull", remote, str(stem.with_suffix(".pftrace")))
    finally:
        adb("shell", "rm", "-f", remote)
    export = adb("exec-out", "run-as", PLAYER, "cat", "cache/motion/presentation.json")
    stem.with_suffix(".json").write_bytes(export)


def capture(adb, output, single=None):
    """Do the nine runs before running any trace analysis on the host."""
    mode, hz = device_rates(adb)
    print(f"Display mode {mode} Hz, render rate {hz} Hz")
    output.mkdir(parents=True)
    positions = [single] if single is not None else POSITIONS
    (output / "schedule.json").write_bytes(serialize(dict(mode=mode, hz=hz, positions=positions)))
    if single is None:
        measure(adb, output / "warmup", 1920)
    for index, retry in enumerate(positions, 1):
        if device_rates(adb) != (mode, hz):
            raise RuntimeError("Display settings changed during capture")
        print(f"Recording {index}/{len(positions)} at {retry} ms", flush=True)
        measure(adb, output / f"run-{index}", retry)
    if device_rates(adb) != (mode, hz):
        raise RuntimeError("Display settings changed during capture")
    analyze_directory(output)


def analyze_directory(output):
    schedule = json.loads((output / "schedule.json").read_bytes())
    runs = []
    for index, retry in enumerate(schedule["positions"], 1):
        sample = load_run(output / f"run-{index}", schedule["mode"], schedule["hz"], index)
        if sample["retryMs"] != retry:
            raise ValueError(f"Recording {index} does not match the schedule")
        print(index, summary(sample), flush=True)
        runs.append(sample)
    result = output / "presentation.json"
    encoded = serialize(runs)
    if result.exists():
        if result.read_bytes() != encoded:
            raise ValueError(f"Trace analysis differs from {result}")
        print("Verified:", result)
    else:
        result.write_bytes(encoded)
        print("Portable record:", result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--serial", help="Serial from adb devices")
    source.add_argument("--analyze-only", action="store_true", help="Rebuild or verify a recorded directory")
    parser.add_argument("--output", type=Path, required=True, help="Local recordings folder")
    parser.add_argument("--retry", type=int, choices=sorted(set(POSITIONS)), help="Record one comparison")
    args = parser.parse_args()

    if args.analyze_only:
        if args.retry is not None:
            parser.error("--analyze-only uses the saved schedule")
        analyze_directory(args.output)
        return

    def adb(*parts, data=None, seconds=75):
        return subprocess.check_output(["adb", "-s", args.serial, *parts], input=data, timeout=seconds)

    capture(adb, args.output, args.retry)


if __name__ == "__main__":
    main()
