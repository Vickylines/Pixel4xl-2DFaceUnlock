"""Build a local comparison page from the installed standalone debug player."""
import argparse
import base64
import json
from math import ceil
from pathlib import Path
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[1]
PLAYER = "com.yusd.pixel2dface.showcase"
TEST = PLAYER + ".test/com.yusd.pixel2dface.ShowcaseInspection"
COUNT = 213


def collect(adb, folder, output, wanted):
    output.mkdir(parents=True, exist_ok=True)
    cmd = adb + ["exec-out", "run-as", PLAYER, "tar", "-cf", "-", "cache/" + folder]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as process, \
            tarfile.open(fileobj=process.stdout, mode="r|") as archive:
        for member in archive:
            name = Path(member.name).name
            if name in wanted and member.isfile():
                (output / name).write_bytes(archive.extractfile(member).read())
                wanted.remove(name)
        process.stdout.read()
        if process.wait():
            raise RuntimeError(f"Android export failed for {folder}")
    if wanted:
        raise RuntimeError(f"{len(wanted)} missing files from {folder}")


def inspect(adb, operation, compact, scene=None, reference=False):
    flags = ["-e", operation, "true"]
    if scene is not None:
        flags.extend(["-e", "scene64", base64.b64encode(scene).decode("ascii")])
    if reference:
        flags.extend(["-e", "captureSamples", "true"])
    if compact:
        flags.extend(["-e", "compact", "true"])
    result = subprocess.run(adb + ["shell", "am", "instrument", "-w", *flags, TEST],
                            stdout=subprocess.PIPE, timeout=900 if reference else 360, check=True).stdout
    expected = {"measureFrames": b"PASS: style 3", "exportFrames": b"PASS: four styles",
                "batchFrames": b"PASS: batch captured"}[operation]
    if expected not in result:
        raise RuntimeError(result.decode(errors="replace"))
    print(result.decode().strip(), flush=True)
    return result


def capture(adb, output, compact):
    inspect(adb, "exportFrames", compact)
    frames = ROOT / "showcase/build/motion-frames"
    collect(adb, "motion", frames, {f"frame-{n}.png" for n in range(COUNT)})
    subprocess.run(["java", "-Djava.awt.headless=true", "tools/ExportMotion.java",
                    str(frames), str(output)], cwd=ROOT, check=True)
    print(output, flush=True)


def references(adb, folder, counts):
    raw = subprocess.check_output(adb + ["exec-out", "run-as", PLAYER, "cat", "cache/motion-reference/layout.json"])
    layout = json.loads(raw)
    if layout["samples"] != sum(counts):
        raise RuntimeError("Android reference count differs from the measured rows")
    batch = layout["columns"] * layout["rows"]
    pages = {f"{i}-{n}.png" for i, count in enumerate(counts) for n in range(ceil(count / batch))}
    collect(adb, "motion-reference", folder, pages)
    (folder / "layout.json").write_bytes(raw)


def measure(adb, folder, compact, scene=None, reference=False):
    result = inspect(adb, "measureFrames", compact, scene, reference)
    counts = []
    folder.mkdir(parents=True, exist_ok=True)
    names = [f"trace-{i}.json" for i in range(4)] + [f"report-{i}.png" for i in range(4)] + ["comparison.json"]
    records = []
    if scene is not None:
        (folder / "scene.json").write_bytes(scene)
        names.extend(["scenes.png", "imported.png"])
    for name in names:
        data = subprocess.check_output(adb + ["exec-out", "run-as", PLAYER, "cat", "cache/motion/" + name])
        if name.endswith(".png"):
            if not data.startswith(b"\x89PNG"):
                raise RuntimeError(f"Invalid screenshot {name}")
        elif name == "comparison.json":
            group = json.loads(data)
            if group["format"] != "motion-comparison" or group["records"] != records:
                raise RuntimeError("Comparison and individual Android exports differ")
        else:
            trace = json.loads(data)
            if trace["format"] != "motion-frames" or not trace["frames"]:
                raise RuntimeError(f"Invalid measurement {name}")
            records.append(trace)
            counts.append(len(trace["frames"]))
        (folder / name).write_bytes(data)
    if reference:
        references(adb, folder / "reference", counts)
    (folder / "checks.txt").write_bytes(result)
    print(folder, flush=True)


def batch(adb, folder, compact):
    result = inspect(adb, "batchFrames", compact)
    collect(adb, "motion", folder, {"batch.json", "batch-retained.json", "batch-progress.png", "batch-results.png"})
    content = (folder / "batch.json").read_bytes()
    if content != (folder / "batch-retained.json").read_bytes() or len(json.loads(content)["records"]) != 4:
        raise RuntimeError("An interruption changed the previous batch")
    (folder / "checks.txt").write_bytes(result)
    print(folder, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True, help="Android emulator selected for the showcase tests")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--batch", action="store_true", help="Measure four styles and verify interruption recovery")
    mode.add_argument("--measure", action="store_true", help="Measure in a fresh process after recording")
    mode.add_argument("--measure-only", action="store_true", help="Verify JSON and screenshots only")
    mode.add_argument("--scene", type=Path, help="Import a Studio JSON file and measure its four styles")
    parser.add_argument("--reference", action="store_true", help="Render every measured --scene position on Android")
    parser.add_argument("--compact", action="store_true", help="Run at 320 dp with 170 percent text")
    parser.add_argument("--output", type=Path, default=ROOT / "showcase/build/motion.html")
    args = parser.parse_args()
    adb = ["adb", "-s", args.serial]
    output = args.output.resolve()
    if args.reference and not args.scene:
        parser.error("--reference requires --scene")
    if args.batch:
        batch(adb, output.parent / "batch-measurements", args.compact)
        return
    if args.scene:
        with args.scene.open("rb") as document:
            data = document.read(4097)
        if len(data) > 4096:
            parser.error("Please supply a motion-scene file up to 4096 bytes")
        measure(adb, output.parent / "scene-measurements", args.compact, data, args.reference)
        return
    if not args.measure_only:
        capture(adb, output, args.compact)
    if args.measure or args.measure_only:
        measure(adb, output.parent / "measurements", args.compact)


if __name__ == "__main__":
    main()
