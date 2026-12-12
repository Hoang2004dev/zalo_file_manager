"""Package the files loaded by Edge into a versioned extension ZIP."""

import argparse
import hashlib
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
VERSION_PATTERN = re.compile(r"(?:0|[1-9][0-9]{0,4})(?:\.(?:0|[1-9][0-9]{0,4})){2}")
EXTENSION_FILES = (
    "background.js",
    "content.js",
    "core.js",
    "download-log.js",
    "journal.html",
    "journal.js",
    "manifest.json",
    "popup.html",
)


def package_extension(output_dir: Path, tag: str | None) -> tuple[Path, Path]:
    sources = {name: (ROOT / name).read_bytes() for name in EXTENSION_FILES}
    manifest = json.loads(sources["manifest.json"])
    if not isinstance(manifest, dict):
        raise ValueError("manifest.json phải chứa một đối tượng JSON.")
    version = manifest.get("version")
    if not isinstance(version, str) or not VERSION_PATTERN.fullmatch(version):
        raise ValueError("Phiên bản trong manifest.json phải có dạng X.Y.Z.")
    parts = [int(part) for part in version.split(".")]
    if not any(parts) or max(parts) > 65535:
        raise ValueError("Phiên bản phải khác 0.0.0 và mỗi phần phải nằm trong khoảng 0–65535.")
    expected_tag = f"v{version}"
    if tag is not None and tag != expected_tag:
        raise ValueError(f"Tag {tag!r} không khớp manifest.json. Tag cần là {expected_tag}.")

    output_dir.mkdir(parents=True, exist_ok=True)
    archive_path = output_dir / f"zalo-file-manager-{expected_tag}.zip"
    checksum_path = archive_path.with_suffix(".zip.sha256")
    with TemporaryDirectory(dir=output_dir) as temp:
        archive = Path(temp) / archive_path.name
        checksum = Path(temp) / checksum_path.name
        with ZipFile(archive, "w") as package:
            for name, data in sources.items():
                entry = ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                package.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        checksum.write_bytes(f"{digest}  {archive_path.name}\n".encode("ascii"))
        archive.replace(archive_path)
        checksum.replace(checksum_path)
    return archive_path, checksum_path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "dist", help="Output directory (default: dist/).")
    parser.add_argument("--tag", help="Require the tag to match the manifest version, for example v1.5.0.")
    options = parser.parse_args()
    try:
        archive, checksum = package_extension(options.output_dir, options.tag)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(archive)
    print(checksum)


if __name__ == "__main__":
    main()
