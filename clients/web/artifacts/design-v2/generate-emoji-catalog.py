"""Generate the lazy emoji catalog from Unicode's published emoji-test data.

Source: https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt
Copyright © Unicode, Inc. Licensed under the Unicode License v3:
https://www.unicode.org/license.txt
"""

import argparse
import hashlib
import json
import urllib.request
from pathlib import Path


SOURCE = "https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt"
INPUT_SHA256 = "8f3735cda1f92a779d78af67cf86066bb1f07143dc22f2ac29394d9bc57ab21a"
CATALOG_SHA256 = "97e676ac72797756ca1de2000801ca67bd2eb022ddcc54b6ded195bc26b95f8a"
CLIENTS = Path(__file__).resolve().parents[3]
TARGETS = (CLIENTS / "web/src/conversation/emoji_full_catalog.json",
           CLIENTS / "flutter/assets/emoji/emoji_full_catalog.json")


def verify(data: bytes, digest: str) -> None:
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected emoji catalog SHA-256")


def check(targets) -> None:
    # CI runs offline. Re-encode the pinned canonical entries and compare
    # every byte, including the final newline, on both platforms.
    entries = json.loads(targets[0].read_bytes())
    expected = encode(entries)
    verify(expected, CATALOG_SHA256)
    for target in targets:
        if target.read_bytes() != expected:
            raise ValueError(f"Stale emoji catalog: {target}")


def encode(entries) -> bytes:
    return (json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def generate(data: bytes, targets) -> None:
    verify(data, INPUT_SHA256)
    lines = data.decode("utf-8").splitlines()
    group = ""
    entries: list[dict[str, str]] = []
    for line in lines:
        if line.startswith("# group: "):
            group = line.removeprefix("# group: ")
            continue
        if "; fully-qualified" not in line or " # " not in line:
            continue
        codepoints, annotation = line.split(";", 1)
        glyph = "".join(chr(int(codepoint, 16)) for codepoint in codepoints.split())
        description = annotation.split(" # ", 1)[1].strip()
        name = description.split(" ", 2)[2]
        entries.append({"emoji": glyph, "name": name, "group": group})
    if len(entries) < 3000:
        raise RuntimeError(f"Unexpected Unicode catalog size: {len(entries)}")
    encoded = encode(entries)
    verify(encoded, CATALOG_SHA256)
    for target in targets:
        target.write_bytes(encoded)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="verify both catalogs offline")
    mode.add_argument("--source", type=Path, help="local copy of the pinned emoji-test.txt")
    args = parser.parse_args()
    if not args.check:
        if args.source:
            data = args.source.read_bytes()
        else:
            request = urllib.request.Request(SOURCE, headers={"User-Agent": "BOOHTACORD catalog generator"})
            with urllib.request.urlopen(request, timeout=30) as response:
                data = response.read()
        generate(data, TARGETS)
    check(TARGETS)
    print("Web and Flutter emoji catalogs verified")


if __name__ == "__main__":
    main()
