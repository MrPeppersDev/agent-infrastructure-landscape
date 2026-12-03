#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Check, and with --fix add, SPDX licence headers on hand-written source files.

Scope: git-tracked files matching SCOPE_GLOBS, minus EXCLUDE_PREFIXES,
EXCLUDE_PARTS and *.d.ts. Default mode lists files whose first three lines
lack the header and exits 1 if any are missing. --fix inserts the header
(first line; after a shebang; after a Python encoding comment) and leaves
the rest of each file's bytes untouched.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TAG = "SPDX-License-Identifier: Apache-2.0"

SCOPE_GLOBS = [
    "mcp/src/**/*.ts",
    "cli/src/**/*.ts",
    "worker/src/**/*.ts",
    "worker/test/**/*.ts",
    "action/check.mjs",
    "web/src/**/*.ts",
    "web/src/**/*.js",
    "web/src/**/*.svelte",
    "web/scripts/*.mjs",
    "web/scripts/*.ts",
    "scripts/*.py",
]
EXCLUDE_PREFIXES = ("docs/", "data/", "action/dist/", "web/build/", ".svelte-kit/")
EXCLUDE_PARTS = ("node_modules", ".svelte-kit")

# PEP 263 encoding declaration, e.g. "# -*- coding: utf-8 -*-".
ENCODING_LINE = re.compile(rb"^[ \t\f]*#.*?coding[:=][ \t]*[-_.a-zA-Z0-9]+")


def glob_to_regex(pattern: str) -> re.Pattern:
    """Translate a glob where '**/' matches zero or more directories."""
    out = []
    i = 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pattern[i] == "*":
            out.append("[^/]*")
            i += 1
        elif pattern[i] == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(pattern[i]))
            i += 1
    return re.compile("^" + "".join(out) + "$")


SCOPE_RXS = [glob_to_regex(g) for g in SCOPE_GLOBS]


def tracked_files() -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True
    ).stdout
    return [p for p in out.decode("utf-8").split("\0") if p]


def in_scope(path: str) -> bool:
    if path.endswith(".d.ts"):
        return False
    if path.startswith(EXCLUDE_PREFIXES):
        return False
    if any(part in EXCLUDE_PARTS for part in path.split("/")):
        return False
    return any(rx.match(path) for rx in SCOPE_RXS)


def in_scope_files() -> list[str]:
    return [p for p in tracked_files() if in_scope(p)]


def header_for(path: str) -> str:
    suffix = Path(path).suffix
    if suffix in (".ts", ".js", ".mjs"):
        return "// " + TAG
    if suffix == ".py":
        return "# " + TAG
    if suffix == ".svelte":
        return "<!-- " + TAG + " -->"
    raise ValueError(f"no header format for {path}")


def has_header(data: bytes) -> bool:
    head = data.decode("utf-8", errors="replace").splitlines()[:3]
    return any(TAG in line for line in head)


def insertion_index(path: str, lines: list[bytes]) -> int:
    """Line index before which the header is inserted."""
    idx = 1 if lines and lines[0].startswith(b"#!") else 0
    if path.endswith(".py") and len(lines) > idx and ENCODING_LINE.match(lines[idx]):
        idx += 1
    return idx


def fix_file(path: str) -> None:
    full = ROOT / path
    data = full.read_bytes()
    lines = data.splitlines(keepends=True)
    idx = insertion_index(path, lines)
    first = lines[0] if lines else b""
    if first.endswith(b"\r\n"):
        nl = b"\r\n"
    elif first.endswith(b"\r"):
        nl = b"\r"
    else:
        nl = b"\n"
    new = lines[:idx]
    if new and not new[-1].endswith((b"\n", b"\r")):
        new[-1] += nl
    new.append(header_for(path).encode("utf-8") + nl)
    new += lines[idx:]
    full.write_bytes(b"".join(new))


def main(argv: list[str]) -> int:
    fix = "--fix" in argv
    extra = [a for a in argv if a != "--fix"]
    if extra:
        print(f"usage: check_spdx.py [--fix]  (unknown: {' '.join(extra)})", file=sys.stderr)
        return 2

    files = in_scope_files()
    missing = [p for p in files if not has_header((ROOT / p).read_bytes())]

    if fix:
        for p in missing:
            fix_file(p)
            print(f"fixed {p}")
        print(f"check_spdx: {len(files)} files checked, {len(missing)} fixed")
        return 0

    for p in missing:
        print(p)
    print(f"check_spdx: {len(files)} files checked, {len(missing)} missing")
    if missing:
        print("::error title=SPDX header missing::run python3 scripts/check_spdx.py --fix")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
