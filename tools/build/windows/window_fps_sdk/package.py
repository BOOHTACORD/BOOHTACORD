"""Package only verified SDK outputs and public source/build provenance."""
import hashlib
import json
from pathlib import Path
import zipfile


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def package(wrapper, built, destination, recipe):
    destination.mkdir(parents=True, exist_ok=True)
    artifact = destination / "libwebrtc-win-x64-release.zip"
    receipt = destination / "sdk-manifest.json"
    if artifact.exists() or receipt.exists():
        raise ValueError("Refusing to overwrite an existing SDK result")
    dll, lib = (built / name for name in ("libwebrtc.dll", "libwebrtc.dll.lib"))
    for path in (dll, lib):
        if not path.is_file() or path.stat().st_size == 0:
            raise ValueError(f"Missing native SDK build output: {path.name}")
    prefix = "libwebrtc-x64-release/"
    with zipfile.ZipFile(artifact, "x", compression=zipfile.ZIP_DEFLATED) as out:
        for path in sorted((wrapper / "include").rglob("*.h")):
            out.write(path, prefix + str(path.relative_to(wrapper)).replace("\\", "/"))
        out.write(wrapper / "LICENSE", prefix + "LICENSE")
        out.write(dll, prefix + "lib/" + dll.name)
        out.write(lib, prefix + "lib/" + lib.name)
    record = {
        **recipe,
        "archive": artifact.name,
        "archive_sha256": digest(artifact),
        "dll_sha256": digest(dll),
        "import_library_sha256": digest(lib),
    }
    receipt.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(record, indent=2))
