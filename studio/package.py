"""Package the editor, wallpaper study, nine replayable cases and their numeric transfer samples."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
FILES = ("pixel-motion.html", "pixel-motion-alignment.html", "pixel-motion-check.html",
         "pixel-motion-sampling.html", "pixel-motion-events.html", "pixel-motion-proof.html",
         "pixel-motion-refresh.html", "pixel-motion-playback.html", "pixel-motion-hold.html",
         "pixel-motion-presentation.html", "pixel-motion-light.html", "retry-scene.json", "retry-comparison.json")
DESTINATION = ROOT / "docs" / "Pixel-Motion-Studio.zip"


def package():
    contents = {name: (ROOT / "build" / name).read_bytes() for name in FILES}
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(DESTINATION, "w") as archive:
        for name, data in contents.items():
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(DESTINATION) as archive:
        assert archive.namelist() == list(FILES)
        for name, data in contents.items():
            assert archive.read(name) == data
            print(name, len(data), sha256(data).hexdigest())
    print(DESTINATION.name, DESTINATION.stat().st_size, sha256(DESTINATION.read_bytes()).hexdigest())


if __name__ == "__main__":
    package()
