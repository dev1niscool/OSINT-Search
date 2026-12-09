"""Package the iPhone project and its local web interface from a Git checkout."""

import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
PREFIX = "SourceTrace-Xcode"
PROJECT = "ios/SourceTrace.xcodeproj"


def package(destination):
    # Select tracked resources so local Xcode settings and scratch files stay local.
    tracked = subprocess.check_output(
        ["git", "ls-files", "-z", "--", "web/", "ios/Assets.xcassets/"], cwd=ROOT
    ).decode().split("\0")
    paths = {name: name for name in tracked if name}
    for required in ("web/index.html", "ios/Assets.xcassets/AppIcon.appiconset/Contents.json"):
        if required not in paths:
            raise ValueError(f"Missing tracked resource: {required}")
    for name in (
        "ios/App.swift",
        "ios/ProviderRequest.swift",
        f"{PROJECT}/project.pbxproj",
        f"{PROJECT}/xcshareddata/xcschemes/SourceTrace.xcscheme",
    ):
        paths[name] = name
    paths["INSTALL-XCODE.md"] = "ios/INSTALL-XCODE.md"

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as directory:
        temporary = Path(directory) / "project.zip"
        with ZipFile(temporary, "w") as archive:
            for name, source in sorted(paths.items()):
                entry = ZipInfo(f"{PREFIX}/{name}")
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, (ROOT / source).read_bytes(), compress_type=ZIP_DEFLATED)
        temporary.replace(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    package(parser.parse_args().destination)
