from collections import defaultdict
from copy import deepcopy
from types import SimpleNamespace
import random
import unittest

from match_frames import COLUMNS, PARENT, Timeline, compact, origin
from record import POSITIONS, device_rates, scene


def part(**values):
    defaults = dict(ts=1000, dur=50, surface=30, display=80, present="On-time Present",
                    ontime=1, jank="None", prediction="Valid Prediction")
    return SimpleNamespace(**{**defaults, **values})


class MatchTest(unittest.TestCase):
    def setUp(self):
        self.stamps = [100000000, 116666667, 133333334]
        self.ticks = [(t, 30+i) for i, t in enumerate(self.stamps)]
        self.metrics = [(t, 500+i, 20) for i,t in enumerate(self.stamps)]
        self.surfaces = [part(ts=1000+i*500, surface=30+i, display=80+i) for i in range(3)]
        self.displays = [part(ts=1200+i*500, surface=None, display=80+i) for i in range(3)]
        self.frames = [[p, t-self.stamps[0], 500+i, 2000, 20, 11]
                       for i,(t,p) in enumerate(zip(self.stamps, [0, 0, 17]))]

    def read(self):
        data = Timeline(self.ticks, self.metrics, self.surfaces, self.displays)
        return data.window(dict(style=5, drawings=3, droppedReports=0, frames=self.frames))['rows']

    def test_duplicate_positions_are_not_duplicate_draws(self):
        rows = self.read()
        self.assertEqual([x[7] for x in rows], [30, 31, 32])
        self.assertEqual(rows[1][9:13], [500, 550, 700, 750])
        self.assertTrue(all(len(row)==len(COLUMNS) for row in rows))

    def test_inner_resync_label_is_not_an_app_token(self):
        self.assertEqual(PARENT.fullmatch("Choreographer#doFrame 714")[1], "714")
        self.assertIsNone(PARENT.fullmatch("Choreographer#doFrame - resynced to 913 in 21.0ms"))

    def test_one_nanosecond_is_not_a_match(self):
        self.ticks[1] = (self.stamps[1]+1, 31)
        self.assertEqual(self.read()[1][6], "callback")
        self.ticks[1] = (self.stamps[1], 31)
        self.metrics[1] = (self.stamps[1]-1, 501, 20)
        self.assertEqual(self.read()[1][6], "window")

    def test_draw_and_duration_must_both_match(self):
        self.metrics[1] = (self.stamps[1], 501, 21)
        self.assertEqual(self.read()[1][6], "window")

    def test_ambiguous_or_unrelated_origins(self):
        index = defaultdict(set)
        for stamp, total, draw in self.metrics:
            index[total,draw].update([stamp,stamp+8000000000])
        with self.assertRaisesRegex(ValueError,"unique"): origin(self.frames, index)
        with self.assertRaisesRegex(ValueError,"match"): origin(self.frames, {(500,20):{self.stamps[0]}})

    def test_a_real_display_token_can_belong_to_a_dropped_layer(self):
        self.surfaces[1].present = "Dropped Frame"
        row = self.read()[1]
        self.assertEqual(row[6:9], ["dropped",31,81])
        self.assertEqual(row[11:13], [None,None])

    def test_on_time_window_late_presentation(self):
        self.surfaces[1].present = "Late Present"
        self.displays[1].present = "Early Present"
        row = self.read()[1]
        self.assertEqual(row[6], "presented")
        self.assertEqual(row[13:17], [1, "Late Present", "None", "Early Present"])

    def test_incomplete_display(self):
        self.displays[1].dur = -1
        self.assertEqual(self.read()[1][6], "unknown")
        self.displays[1].dur = 90
        self.displays[1].present = "Unspecified Present"
        self.assertEqual(self.read()[1][6], "unknown")
        self.displays.pop(1)
        self.assertEqual(self.read()[1][6], "compositor")
        self.surfaces.pop(1)
        self.assertEqual(self.read()[1][6], "surface")

    def test_multiple_compositors_are_not_resolved_by_row_order(self):
        self.displays.append(part(display=81))
        self.assertEqual(self.read()[1][6], "ambiguous")
        self.displays.reverse()
        self.assertEqual(self.read()[1][6], "ambiguous")

    def test_two_surfaces_with_the_same_callback(self):
        self.surfaces.append(part(surface=31, display=83))
        self.assertEqual(self.read()[1][6], "ambiguous")
        self.surfaces.pop()
        self.ticks.append((self.stamps[1], 57))
        self.assertEqual(self.read()[1][6], "ambiguous")

    def test_compact_table_keeps_every_label_including_missing_times(self):
        self.displays.pop(1)
        rows = self.read()
        result = compact({"windows":[{"rows":deepcopy(rows)}]})
        for row, expected in zip(result['windows'][0]['rows'],rows):
            for i in result['textColumns']:
                if row[i] is not None:
                    row[i]=result['labels'][row[i]]
            self.assertEqual(row,expected)

    def test_origin_is_order_independent_with_shared_timings(self):
        rng = random.Random(372)
        for _ in range(160):
            epoch = rng.randrange(1_000_000_000, 9_000_000_000)
            records = []
            index = defaultdict(set)
            for i in range(55):
                offset = i * 16666667
                total,draw = rng.randrange(3,7),rng.randrange(3)
                records.append([i//2,offset,total,17,draw,0])
                index[total,draw].add(epoch + offset)
                if i % 4 == 0:
                    index[total,draw].add(epoch+offset+10000000000)
            rng.shuffle(records)
            self.assertEqual(origin(records,index),epoch)

    def test_all_callbacks_missing_keeps_the_original_window_rows(self):
        self.ticks.clear()
        result = self.read()
        self.assertEqual([r[:6] for r in result], self.frames)
        self.assertEqual([r[6] for r in result], ["callback"] * 3)
        for row in result:
            self.assertTrue(all(v is None for v in row[7:]))

    def test_render_frequency_and_mode_are_separate(self):
        text=b'DisplayDeviceInfo{"Built-in Screen": modeId 1, renderFrameRate 45.0, supportedModes [{id=1, width=1080, height=2340, fps=90.0}]}'
        self.assertEqual(device_rates(lambda *_: text),(90,45))

    def test_balanced_schedule(self):
        groups = [POSITIONS[i:i+3] for i in range(0,9,3)]
        for sequence in groups+list(zip(*groups)):
            self.assertEqual(set(sequence),{1920,1926,1931})
        for t in POSITIONS:
            clip = scene(t)
            self.assertEqual(clip["successMs"] - clip["retryMs"],8)


if __name__ == "__main__":
    unittest.main()
