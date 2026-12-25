"""
test_demo_models.py — CI validation for json_models/demo_library/.

Guards:
  1. Schema conformance (required node keys).
  2. Provenance ladder membership.
  3. Edge-reference integrity (all source/target resolve).
  4. CENTERING: every model's node centroid must be at the origin (<= 0.5
     world units on each axis). Prevents the v3.4.5 import-offset bug
     (models authored with layout convenience offsets) from recurring.
"""
import json
import sys
from pathlib import Path

import numpy as np

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "json_models" / "demo_library"
ALL_JSON = ROOT / "json_models"

REQUIRED_NODE_KEYS = {"id", "name", "type", "category", "tier", "x", "y", "z", "color", "attrs"}
VALID_PROV = {"exact", "derived", "approximate", "illustrative", "speculative",
              "validated_reference", "validated-reference"}
CENTERING_TOL = 0.5  # world units


def _all_models():
    return sorted(LIB.rglob("*.json"))


def test_library_exists():
    files = _all_models()
    assert len(files) >= 14, f"expected >= 14 demo models, found {len(files)}"


def test_schema_provenance_edges():
    for f in _all_models():
        d = json.loads(f.read_text())
        assert d.get("type") == "hte-model", f"{f.name}: wrong type"
        prov = d.get("provenance", {})
        assert prov.get("status") in VALID_PROV, f"{f.name}: bad provenance status {prov.get('status')!r}"
        for n in d.get("nodes", []):
            missing = REQUIRED_NODE_KEYS - set(n.keys())
            assert not missing, f"{f.name}: node {n.get('id')} missing {missing}"
        ids = {n["id"] for n in d.get("nodes", [])}
        for e in d.get("edges", []):
            assert e["source"] in ids and e["target"] in ids, \
                f"{f.name}: dangling edge {e.get('label')}"


def test_models_centered_on_origin():
    """Regression guard: import-offset bug (v3.4.5 report).

    Every model must have its node centroid at the origin so imports
    center on the canvas reference frames.
    """
    for f in _all_models():
        d = json.loads(f.read_text())
        ns = d.get("nodes", [])
        cx = sum(n["x"] for n in ns) / len(ns)
        cy = sum(n["y"] for n in ns) / len(ns)
        cz = sum(n["z"] for n in ns) / len(ns)
        assert abs(cx) <= CENTERING_TOL and abs(cy) <= CENTERING_TOL and abs(cz) <= CENTERING_TOL, \
            f"{f.name}: centroid ({cx:.2f},{cy:.2f},{cz:.2f}) exceeds tolerance {CENTERING_TOL}"


def test_all_json_models_parse_and_have_provenance():
    """v3.4.6 pre-tag finding: 24 files outside demo_library lacked provenance.
    Now every JSON under json_models/ must parse and declare a provenance block."""
    files = sorted(ALL_JSON.rglob("*.json"))
    assert len(files) >= 30, f"expected >= 30 json models total, found {len(files)}"
    for f in files:
        d = json.loads(f.read_text())  # parse check
        prov = d.get("provenance")
        assert isinstance(prov, dict) and prov.get("status"), \
            f"{f.relative_to(ROOT)}: missing top-level provenance block"


if __name__ == "__main__":
    print("Running demo model library validation...")
    test_library_exists()
    print("  ✓ library exists (>= 14 models)")
    test_schema_provenance_edges()
    print("  ✓ schema + provenance + edge integrity")
    test_models_centered_on_origin()
    print("  ✓ all models centered on origin")
    test_all_json_models_parse_and_have_provenance()
    print("  ✓ all json_models parse + carry provenance")
    print("\nAll demo model tests passed.")
