"""Package the single offline file without recording paths or timestamps."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "build" / "pixel-motion.html"
DESTINATION = ROOT / "docs" / "Pixel-Motion-Studio.zip"


def package():
    content = SOURCE.read_bytes()
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    entry = ZipInfo(SOURCE.name)
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    with ZipFile(DESTINATION, "w") as archive:
        archive.writestr(entry, content, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(DESTINATION) as archive:
        assert archive.namelist() == [SOURCE.name]
        assert archive.read(SOURCE.name) == content
    print(SOURCE.name, len(content), sha256(content).hexdigest())
    print(DESTINATION.name, DESTINATION.stat().st_size, sha256(DESTINATION.read_bytes()).hexdigest())


if __name__ == "__main__":
    package()
