#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Regression test for .github/workflows/audit-section.yml: the "Run section
audit" step must not fail when audit_section.py exits 2 ("ran, nothing to
propose"). Otherwise "Apply audit PR" is skipped, the rotation date is never
committed and the picker chooses the same section again.

    python3 scripts/test_audit_section_workflow.py
"""
from __future__ import annotations

import os
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "audit-section.yml"


def step_script() -> str:
    wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    for step in wf["jobs"]["audit"]["steps"]:
        if step.get("name") == "Run section audit":
            return step["run"]
    raise SystemExit("step 'Run section audit' not found")


def run_step(audit_exit: int) -> int:
    """Run the step's shell with a fake python3 that exits `audit_exit`."""
    script = (step_script()
              .replace("${{ steps.pick.outputs.section }}", "Some section")
              .replace("${{ steps.pick.outputs.mode }}", "full"))
    with tempfile.TemporaryDirectory() as tmp:
        fake = Path(tmp) / "python3"
        fake.write_text(f"#!/bin/sh\nexit {audit_exit}\n")
        fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
        env = dict(os.environ, PATH=f"{tmp}:{os.environ['PATH']}")
        # GitHub runs `bash -e {0}`.
        return subprocess.run(["bash", "-e", "-c", script], env=env, capture_output=True).returncode


# (name, exit code of audit_section.py, step should fail)
CASES = [
    ("exit 0 passes", 0, False),
    ("exit 2 (nothing to propose) passes", 2, False),
    ("exit 1 (bad section) fails", 1, True),
]


def main() -> int:
    fails = []
    for name, audit_rc, want_fail in CASES:
        if (run_step(audit_rc) != 0) != want_fail:
            fails.append(name)
            print("FAIL:", name)
    print(f"audit-section workflow: {len(CASES) - len(fails)}/{len(CASES)} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
