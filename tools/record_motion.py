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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True, help="Android emulator selected for the showcase tests")
    parser.add_argument("--measure", action="store_true",
                        help="Sample all styles, verify their exports, then keep the JSON and screenshots")
    parser.add_argument("--compact", action="store_true", help="Run at 320 dp with 170 percent text")
    parser.add_argument("--output", type=Path, default=ROOT / "showcase/build/motion.html")
    args = parser.parse_args()
    adb = ["adb", "-s", args.serial]
    flags = ["-e", "exportFrames", "true"]
    if args.measure:
        flags.extend(["-e", "measureFrames", "true"])
    if args.compact:
        flags.extend(["-e", "compact", "true"])
    result = subprocess.check_output(adb + ["shell", "am", "instrument", "-w", *flags, TEST])
    passed = b"PASS: style 3" if args.measure else b"PASS: four styles"
    if passed not in result:
        raise RuntimeError(result.decode(errors="replace"))
    print(result.decode().strip())
    frames = ROOT / "showcase/build/motion-frames"
    data = subprocess.check_output(adb + ["exec-out", "run-as", PLAYER, "tar", "-cf", "-", "cache/motion"])
    collect(data, frames)
    if args.measure:
        reports = args.output.resolve().parent / "measurements"
        reports.mkdir(parents=True, exist_ok=True)
        for i in range(4):
            for name in (f"trace-{i}.json", f"report-{i}.png"):
                (reports / name).write_bytes(subprocess.check_output(
                    adb + ["exec-out", "run-as", PLAYER, "cat", "cache/motion/" + name]))
        (reports / "checks.txt").write_bytes(result)
    subprocess.run(["java", "-Djava.awt.headless=true", "tools/ExportMotion.java",
                    str(frames), str(args.output.resolve())], cwd=ROOT, check=True)
    print(args.output.resolve())


if __name__ == "__main__":
    main()
