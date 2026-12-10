"""Reproduce the self-hosted Korean robot voice from a pinned eSpeak-NG release."""
import argparse
import hashlib
import io
import re
import tarfile
import urllib.request
from pathlib import Path

URL = "https://registry.npmjs.org/@echogarden/espeak-ng-emscripten/-/espeak-ng-emscripten-0.3.5.tgz"
SHA256 = "6b0bac048e123de9a690e3fe79346ed377c18797e9b09c3e0d8761a3ac00abe6"
TARGET = Path(__file__).resolve().parents[1] / "web/badge/vendor/voice"
FILES = {"ko_dict", "en_dict", "lang/ko", "lang/gmw/en", "lang/gmw/en-US",
         "phontab", "phondata", "phonindex", "intonations"}


def build(archive):
    if hashlib.sha256(archive).hexdigest() != SHA256:
        raise ValueError("Unexpected eSpeak-NG package checksum")
    with tarfile.open(fileobj=io.BytesIO(archive)) as package:
        js = package.extractfile("package/espeak-ng.js").read().decode()
        data = package.extractfile("package/espeak-ng.data").read()
        license_text = package.extractfile("package/COPYING").read()
    package_index = re.search(r"loadPackage\(\{files:\[(.*?)\],remote_package_size:\d+\}\)", js)
    packed = bytearray()
    entries = []
    for name, start, end in re.findall(r'\{filename:"/usr/share/espeak-ng-data/([^"]+)",start:(\d+),end:(\d+)\}', package_index[1]):
        if name in FILES:
            offset = len(packed)
            packed.extend(data[int(start):int(end)])
            entries.append(f'{{filename:"/usr/share/espeak-ng-data/{name}",start:{offset},end:{len(packed)}}}')
    if len(entries) != len(FILES):
        raise ValueError("Missing Korean voice resources")
    index = "loadPackage({files:[" + ",".join(entries) + f"],remote_package_size:{len(packed)}}})"
    TARGET.mkdir(parents=True, exist_ok=True)
    (TARGET / "espeak-ng.mjs").write_text(js[:package_index.start()] + index + js[package_index.end():])
    (TARGET / "espeak-ng.data").write_bytes(packed)
    (TARGET / "COPYING.txt").write_bytes(license_text)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", type=Path, help="An existing npm tarball")
    args = parser.parse_args()
    if args.archive:
        build(args.archive.read_bytes())
    else:
        with urllib.request.urlopen(URL) as response:
            build(response.read())
