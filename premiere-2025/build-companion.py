from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent
source = root / "companion"
files = [source / name for name in ("README.md", "setup.ps1", "start-engine.ps1")]
files += sorted(file for file in (source / "engine").iterdir() if file.suffix in {".py", ".txt"})
with ZipFile(root / "panel" / "motor-local.zip", "w", ZIP_DEFLATED) as archive:
    for file in files:
        archive.write(file, file.relative_to(source).as_posix())
print("Companion ZIP built.")
