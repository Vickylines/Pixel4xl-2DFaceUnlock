"""Match the exported window records to Android FrameTimeline without nearest-time guesses."""

from collections import Counter, defaultdict
import re

PLAYER = "com.yusd.pixel2dface.showcase"
PARENT = re.compile(r"Choreographer#doFrame (\d+)")
DISPLAYED = {"On-time Present", "Early Present", "Late Present"}
COLUMNS = [
    "positionMs", "offsetNs", "totalNs", "deadlineNs", "drawNs", "gpuNs",
    "status", "surfaceToken", "displayToken", "appStartNs", "appEndNs",
    "displayStartNs", "displayEndNs", "onTimeFinish", "presentType", "jankType",
    "displayPresentType", "displayJankType", "predictionType",
]
TEXT_COLUMNS = [6, 14, 15, 16, 17, 18]


def trace_rows(trace):
    """Only the standalone player's main thread, main surface and compositor are read."""
    where = f"""from slice s join thread_track t on t.id=s.track_id
        join thread u using(utid) join process p using(upid)
        where p.name='{PLAYER}' and u.tid=p.pid"""
    marks = trace.query(f"""with ticks as (
        select s.id, s.name {where} and s.name glob 'MotionVsync/*')
        select ticks.name, parent.name as frame
        from ticks join ancestor_slice(ticks.id) parent
        where parent.name glob 'Choreographer#doFrame [0-9]*'""")
    vsync = [(int(row.name.split('/')[1]), int(match[1])) for row in marks
             if (match := PARENT.fullmatch(row.frame))]
    samples = trace.query(f"select s.name {where} and s.name glob 'MotionMetrics/*'")
    metrics = [tuple(map(int, row.name.split('/')[1:])) for row in samples]
    fields = """a.ts,a.dur,a.surface_frame_token as surface,a.display_frame_token as display,
        a.present_type as present, a.on_time_finish as ontime, a.jank_type as jank,
        a.prediction_type as prediction"""
    table = "from actual_frame_timeline_slice a join process p using(upid)"
    surfaces = trace.query(f"""select {fields} {table} where p.name='{PLAYER}'
        and a.layer_name like '%{PLAYER}/%ShowcaseActivity%'""")
    displays = trace.query(f"""select {fields} {table}
        where a.surface_frame_token is null and p.name='/system/bin/surfaceflinger'""")
    return vsync, metrics, list(surfaces), list(displays)


def by_key(rows, key):
    index = defaultdict(list)
    for row in rows:
        index[key(row)].append(row)
    return index


def origin(frames, metrics):
    # The player records relative VSYNC timestamps. A separate observer in
    # androidTest has absolute timestamps, total duration and draw duration.
    # Each exported frame can vote once per exact offset, including duplicates.
    votes = Counter()
    for _, offset, total, _, draw, _ in frames:
        votes.update({ns-offset for ns in metrics.get((total, draw), ())})
    leaders = votes.most_common(2)
    if not leaders or (len(leaders) > 1 and leaders[0][1] == leaders[1][1]):
        raise ValueError("Window trace has no unique origin")
    if leaders[0][1] * 2 <= len(frames):
        raise ValueError("Window sequence does not match this system trace")
    return leaders[0][0]


class Timeline:
    def __init__(self, vsync, metrics, surfaces, displays):
        self.ticks = defaultdict(set)
        self.metrics = defaultdict(set)
        for ns, token in vsync:
            self.ticks[ns].add(token)
        for ns, total, draw in metrics:
            self.metrics[total, draw].add(ns)
        self.apps = by_key(surfaces, lambda r: r.surface)
        self.displays = by_key(displays, lambda r: r.display)

    def link(self, frame, start):
        _, offset, total, _, draw, _ = frame
        stamp = start + offset
        if stamp not in self.metrics[total, draw]:
            return "window", None, None
        tokens = self.ticks[stamp]
        if len(tokens) != 1:
            return "ambiguous" if tokens else "callback", None, None
        surfaces = self.apps[next(iter(tokens))]
        if len(surfaces) != 1:
            return "ambiguous" if surfaces else "surface", None, None
        app = surfaces[0]
        # A dropped layer can point to a perfectly valid display frame
        # containing another layer. Its token alone is not evidence of display.
        if app.present == "Dropped Frame":
            return "dropped", app, None
        if app.dur < 0 or app.present not in DISPLAYED:
            return "unknown", app, None
        displays = self.displays[app.display]
        if len(displays) != 1:
            return "ambiguous" if displays else "compositor", app, None
        display = displays[0]
        if display.dur < 0 or display.present not in DISPLAYED or display.ts+display.dur < app.ts:
            return "unknown", app, display
        return "presented", app, display

    def window(self, record):
        frames = record["frames"]
        start = origin(frames, self.metrics)
        links = [self.link(frame, start) for frame in frames]
        # Keep relative Perfetto times. The Android uptime and Perfetto clocks
        # have different origins, so subtraction stays within each clock.
        zero = min((app.ts for _, app, _ in links if app is not None), default=0)

        def interval(row):
            if row is None:
                return [None, None]
            return [row.ts-zero, row.ts+row.dur-zero if row.dur >= 0 else None]

        rows = []
        for frame, (status, app, display) in zip(frames, links):
            rows.append(frame + [status, app and app.surface, app and app.display]
                        + interval(app) + interval(display)
                        + [app and app.ontime, app and app.present, app and app.jank,
                           display and display.present, display and display.jank, app and app.prediction])
        return dict(style=record["style"], drawings=record["drawings"], droppedReports=record["droppedReports"], rows=rows)


def analyze(group, timeline):
    if group["format"] != "motion-comparison" or len(group["records"]) != 4:
        raise ValueError("Export a comparison of all four animations")
    records = group["records"]
    fields = ["api","durationMs","horizonMs","failureMs","retryMs","successMs"]
    scene = {key: records[0][key] for key in fields}
    if {r["style"] for r in records} != {0,1,5,6}:
        raise ValueError("Repeated or missing style")
    windows = []
    for record in records:
        if record["columns"] != COLUMNS[:6] or any(record[k] != v for k, v in scene.items()):
            raise ValueError("Window schema or scene mismatch")
        windows.append(timeline.window(record))
    return dict(scene, windows=windows)


def compact(run):
    # Small integer codes make the standalone HTML practical to transfer.
    # The dictionary and column order travel with each file.
    labels = {}
    for window in run["windows"]:
        for row in window["rows"]:
            for k in TEXT_COLUMNS:
                if row[k] is not None:
                    row[k] = labels.setdefault(row[k], len(labels))
    return dict(format="motion-presentation",version=1,columns=COLUMNS,
                textColumns=TEXT_COLUMNS,labels=list(labels),**run)
