from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import json
import unittest

from record import analyze_directory, POSITIONS
from summarize import csv_text, summarize, table

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "samples" / "timeline"


class ReplayTest(unittest.TestCase):
    def test_published_summary(self):
        rows = table(SAMPLES)
        self.assertEqual(csv_text(rows), (ROOT / "docs" / "presentation.csv").read_text("utf8"))
        self.assertEqual(len(rows), 180)
        self.assertEqual(sum(r["retryShown"] > 0 for r in rows), 127)
        self.assertEqual(sum(r["windowRows"] for r in rows), 60537)
        self.assertEqual(sum(r["presented"] for r in rows), 60426)
        self.assertEqual(sum(r["onTimeButLate"] for r in rows), 45756)
        self.assertEqual(sum(r["ambiguous"] for r in rows), 69)
        self.assertEqual(sum(r["unknown"] for r in rows), 42)
        self.assertTrue(all(r["windowRows"] == r["presented"]+r["ambiguous"]+r["unknown"] for r in rows))

    def test_hash_matches_the_export_and_detects_an_edited_window(self):
        record = json.loads((SAMPLES / "45.json").read_bytes())[0]
        self.assertEqual(len(list(summarize(record))), 4)
        record["windows"][0]["rows"][0][2] += 1
        with self.assertRaisesRegex(ValueError, "hash mismatch"):
            list(summarize(record))

    def test_recorded_directory_matches_schedule_without_overwriting_earlier_data(self):
        batch = json.loads((SAMPLES / "90.json").read_bytes())

        def replay(stem,mode,hz,index):
            self.assertEqual(stem.name, "run-"+str(index))
            self.assertEqual((mode,hz), (90,90))
            return batch[index-1]

        with TemporaryDirectory() as folder, patch("record.load_run",replay), redirect_stdout(StringIO()):
            target = Path(folder)
            schedule = target / "schedule.json"
            output = target / "presentation.json"
            schedule.write_text(json.dumps(dict(mode=90, hz=90, positions=POSITIONS)))
            analyze_directory(target)
            self.assertEqual(json.loads(output.read_bytes()), batch)
            analyze_directory(target)
            output.write_bytes(b"old record")
            with self.assertRaisesRegex(ValueError,"differs"):
                analyze_directory(target)
            self.assertEqual(output.read_bytes(), b"old record")
            schedule.write_text(json.dumps(dict(mode=90, hz=90, positions=[1926])))
            with self.assertRaisesRegex(ValueError,"schedule"):
                analyze_directory(target)


if __name__ == "__main__":
    unittest.main()
