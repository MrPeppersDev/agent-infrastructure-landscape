# SPDX-License-Identifier: Apache-2.0
"""Regression test for scoped MCP package aliases. Run after rebuilding the stack index."""
import json
from pathlib import Path
import unittest


class StackIndexAliases(unittest.TestCase):
    def test_scoped_mcp_identity(self):
        index = json.loads((Path(__file__).resolve().parents[1] / "data/stack-index.json").read_text())
        record = "mnemoverse--mnemoverse-com"
        self.assertIn(record, index["records"])
        packages = index["packages"]
        for key in ("npm:mcp-memory-server", "pypi:mcp-memory-server"):
            with self.subTest(package=key):
                self.assertNotEqual(packages.get(key), record)
        self.assertEqual(packages.get("npm:@mnemoverse/mcp-memory-server"), record)


if __name__ == "__main__":
    unittest.main()
