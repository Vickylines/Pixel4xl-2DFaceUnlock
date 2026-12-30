"""Summarize portable Android frame records. Uses the Python standard library."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import argparse
import csv
import io
import json
import math


def original(run):
    # Use the Android serializer's field order to check the uncompressed payload.
    records = []
    for window in run["windows"]:
        records.append(dict(format="motion-frames", version=2, failureMs=run["failureMs"],
                            retryMs=run["retryMs"], successMs=run["successMs"], horizonMs=run["horizonMs"],
                            style=window["style"], api=run["api"], durationMs=run["durationMs"],
                            drawings=window["drawings"], droppedReports=window["droppedReports"],
                            columns=run["columns"][:6], frames=[r[:6] for r in window["rows"]]))
    batch = dict(format="motion-comparison", version=1, selectedRecord=run["selectedRecord"],
                 referenceRecord=run["referenceRecord"], referenceFrame=run["referenceFrame"], records=records)
    return json.dumps(batch, separators=(",", ":")).encode("utf8")


def summarize(run):
    if sha256(original(run)).hexdigest() != run["windowSha256"]:
        raise ValueError("Android window export hash mismatch")
    labels = run["labels"]
    start, end = run["retryMs"], run["successMs"]
    for window in run["windows"]:
        rows = window["rows"]
        states = Counter(labels[r[6]] for r in rows)
        presented = [r for r in rows if labels[r[6]] == "presented"]
        delays = sorted(r[12]-r[9] for r in presented)
        selected = [r for r in rows if start <= r[0] < end]
        sampled = [r for r in selected if labels[r[6]] == "presented"]
        late = sum(r[13] == 1 and labels[r[14]] == "Late Present" for r in presented)

        def rank(p):
            return delays[math.ceil(len(delays)*p/100)-1] if delays else None

        yield dict(modeHz=run["mode"], renderHz=run["hz"], capture=run["number"], style=window["style"],
                   retryMs=start, successMs=end, windowRows=len(rows), presented=len(presented),
                   dropped=states["dropped"], ambiguous=states["ambiguous"], unknown=states["unknown"],
                   otherGaps=sum(states[key] for key in ("window", "callback", "surface", "compositor")),
                   lostReports=window["droppedReports"], retryRows=len(selected), retryShown=len(sampled),
                   beforeMs=max((r[0] for r in rows if r[0] < start), default=None),
                   firstRetryMs=min((r[0] for r in sampled), default=None),
                   afterMs=min((r[0] for r in rows if r[0] >= end), default=None),
                   onTimeButLate=late, medianNs=rank(50), p95Ns=rank(95))


def table(source):
    files = sorted(source.glob("*.json")) if source.is_dir() else [source]
    rows = []
    for path in files:
        data = json.loads(path.read_bytes())
        for record in data if isinstance(data, list) else [data]:
            rows.extend(summarize(record))
    rows.sort(key=lambda r: (r["renderHz"],r["modeHz"],r["capture"],r["style"]))
    return rows


def csv_text(rows):
    stream = io.StringIO(newline="")
    output = csv.DictWriter(stream, list(rows[0]), lineterminator="\n")
    output.writeheader()
    output.writerows(rows)
    return stream.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("records", type=Path, help="presentation.json or a folder of portable files")
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    rows = table(options.records)
    options.output.write_bytes(csv_text(rows).encode("utf8"))
    print(len(rows), "playbacks,", sum(r["windowRows"] for r in rows), "frames,",
          sum(r["retryShown"] > 0 for r in rows), "playbacks with retry")


if __name__ == "__main__":
    main()
