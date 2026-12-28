"""Measure an eight millisecond retry at seventeen positions in the standalone player."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT = ROOT / "studio" / "reports" / "pulse"


def scene(offset):
    retry = 1920 + offset
    return dict(format="motion-scene", version=1, style=5, failureMs=1150, retryMs=retry,
                successMs=retry + 8, horizonMs=4880, durationMs=4880)


def schedule(number):
    order = [i * 7 % 17 for i in range(17)]
    if number == 2:
        return order[::-1]
    if number == 3:
        return [(3 + i * 5) % 17 for i in range(17)]
    return order


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True, help="Emulator running the debug showcase and its Android tests")
    parser.add_argument("--out", type=Path, help="Output folder for this round")
    parser.add_argument("--round", type=int, choices=(1, 2, 3), default=1, help="Order in which to try the 17 starts")
    parser.add_argument("--shift", type=int, choices=range(17), help="Measure one offset")
    args = parser.parse_args()
    output = args.out or DEFAULT / str(args.round)
    shifts = schedule(args.round) if args.shift is None else [args.shift]
    for offset in shifts:
        path = output.resolve() / f"{offset:02d}"
        path.mkdir(parents=True, exist_ok=True)
        source = path / "pulse.json"
        source.write_text(json.dumps(scene(offset), separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"Starting retry +{offset} ms", flush=True)
        subprocess.run([sys.executable, str(ROOT / "tools" / "record_motion.py"), "--serial", args.serial,
                        "--scene", str(source), "--output", str(path / "motion.html")], cwd=ROOT, check=True)
        group = json.loads((path / "scene-measurements" / "comparison.json").read_text("utf-8"))
        trials = []
        for item in group["records"]:
            retry, success = item["retryMs"], item["successMs"]
            if (retry, success) != (1920 + offset, 1928 + offset):
                raise ValueError("Exported scene and requested interval differ")
            trials.append(sum(retry <= line[0] < success for line in item["frames"]))
        print(f"Recorded +{offset} ms: {trials}", flush=True)


if __name__ == "__main__":
    main()
