"""Build a local comparison page from the installed standalone debug player."""
import argparse
import io
from pathlib import Path
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[1]
PLAYER = "com.yusd.pixel2dface.showcase"
TEST = PLAYER + ".test/com.yusd.pixel2dface.ShowcaseInspection"
COUNT = 213


def collect(data, output):
    output.mkdir(parents=True, exist_ok=True)
    wanted = {f"frame-{n}.png" for n in range(COUNT)}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as archive:
        for member in archive:
            name = Path(member.name).name
            if name in wanted and member.isfile():
                (output / name).write_bytes(archive.extractfile(member).read())
                wanted.remove(name)
    if wanted:
        raise RuntimeError(f"Frame export is missing {len(wanted)} of {COUNT} frames")


def inspect(adb, operation, compact):
    flags = ["-e", operation, "true"]
    if compact:
        flags.extend(["-e", "compact", "true"])
    result = subprocess.run(adb + ["shell", "am", "instrument", "-w", *flags, TEST],
                            stdout=subprocess.PIPE, timeout=360, check=True).stdout
    expected = b"PASS: style 3" if operation == "measureFrames" else b"PASS: four styles"
    if expected not in result:
        raise RuntimeError(result.decode(errors="replace"))
    print(result.decode().strip(), flush=True)
    return result


def capture(adb, output, compact):
    inspect(adb, "exportFrames", compact)
    frames = ROOT / "showcase/build/motion-frames"
    data = subprocess.check_output(adb + ["exec-out", "run-as", PLAYER, "tar", "-cf", "-", "cache/motion"])
    collect(data, frames)
    subprocess.run(["java", "-Djava.awt.headless=true", "tools/ExportMotion.java",
                    str(frames), str(output)], cwd=ROOT, check=True)
    print(output, flush=True)


def measure(adb, folder, compact):
    result = inspect(adb, "measureFrames", compact)
    folder.mkdir(parents=True, exist_ok=True)
    for i in range(4):
        for name in (f"trace-{i}.json", f"report-{i}.png"):
            (folder / name).write_bytes(subprocess.check_output(
                adb + ["exec-out", "run-as", PLAYER, "cat", "cache/motion/" + name]))
    (folder / "checks.txt").write_bytes(result)
    print(folder, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True, help="Android emulator selected for the showcase tests")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--measure", action="store_true", help="Measure in a fresh process after recording")
    mode.add_argument("--measure-only", action="store_true", help="Verify JSON and screenshots only")
    parser.add_argument("--compact", action="store_true", help="Run at 320 dp with 170 percent text")
    parser.add_argument("--output", type=Path, default=ROOT / "showcase/build/motion.html")
    args = parser.parse_args()
    adb = ["adb", "-s", args.serial]
    output = args.output.resolve()
    if not args.measure_only:
        capture(adb, output, args.compact)
    if args.measure or args.measure_only:
        measure(adb, output.parent / "measurements", args.compact)


if __name__ == "__main__":
    main()
