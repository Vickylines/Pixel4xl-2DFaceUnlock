"""Produce a portable frame record from the standalone player's two local files."""
import argparse
import json
from hashlib import sha256
from pathlib import Path

from match_frames import analyze, compact, Timeline, trace_rows


def load_run(stem, mode, hz, number):
    from perfetto.trace_processor import TraceProcessor

    raw = stem.with_suffix('.json').read_bytes()
    group = json.loads(raw)
    trace_file = stem.with_suffix('.pftrace')
    with TraceProcessor(trace=str(trace_file)) as tp:
        records = trace_rows(tp)
    sample = compact(analyze(group, Timeline(*records)))
    sample.update(mode=mode, hz=hz, number=number,
                  selectedRecord=group['selectedRecord'], referenceRecord=group['referenceRecord'],
                  referenceFrame=group['referenceFrame'], windowSha256=sha256(raw).hexdigest())
    return sample


def serialize(sample):
    return json.dumps(sample, ensure_ascii=False, separators=(',', ':')).encode('utf8') + b'\n'


def summary(sample):
    rows = [row for window in sample['windows'] for row in window['rows']]
    tags = sample['labels']
    visible = [row for row in rows if tags[row[6]] == 'presented']
    retry = [row for row in visible if sample['retryMs'] <= row[0] < sample['successMs']]
    return f"{len(rows)} window frames, {len(visible)} linked to display, {len(retry)} at retry"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stem', type=Path, help="Common stem of comparison.json and comparison.pftrace")
    parser.add_argument('output', type=Path)
    parser.add_argument('--mode', type=int, required=True, help="Display mode in Hz")
    parser.add_argument('--hz', type=int, required=True, help="Android render rate in Hz")
    parser.add_argument('--number', type=int, default=1)
    args = parser.parse_args()
    sample = load_run(args.stem, args.mode, args.hz, args.number)
    print(summary(sample))
    args.output.write_bytes(serialize(sample))


if __name__ == '__main__':
    main()
