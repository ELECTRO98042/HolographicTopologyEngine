from __future__ import annotations

import json
import math
from pathlib import Path
import shutil
import subprocess
from typing import Any, Dict, List

import pytest

from backend.compute_engine import (
    HBAR_C_GEV_FM,
    evaluate_differential_geometry,
    evaluate_fubini_study_geometry,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIGS_DIR = REPO_ROOT / "test_suite_configs"
BACKEND_DIR = REPO_ROOT / "backend"


def _discover_configs() -> List[Path]:
    if not CONFIGS_DIR.exists() or not CONFIGS_DIR.is_dir():
        return []
    return sorted(
        p for p in CONFIGS_DIR.iterdir()
        if p.is_file() and p.suffix == ".json"
    )


def _runnable_configs() -> List[Path]:
    return [p for p in _discover_configs() if "wishlist" not in p.stem.lower()]


def _extract_tolerance(cfg: Dict[str, Any], default: float = 1e-6) -> float:
    for key in ("tolerance", "abs_tol", "tol", "eps"):
        val = cfg.get(key)
        if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val)) and float(val) > 0:
            return float(val)
    tolerances = cfg.get("tolerances")
    if isinstance(tolerances, dict):
        for v in tolerances.values():
            if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v)) and float(v) > 0:
                return float(v)
    return default


def _run_node_check(js_code: str) -> Dict[str, Any]:
    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("Node.js runtime not available for JS physics module verification.")
    wrapped = (
        "globalThis.window = globalThis;\n"
        "global.window = globalThis;\n"
        "async function __run() {\n"
        + js_code
        + "\n}\n"
        "await __run();\n"
    )
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", wrapped],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=15,
    )
    if proc.returncode != 0:
        pytest.fail(f"Node verification failed (rc={proc.returncode}):\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
    return json.loads(proc.stdout.strip().splitlines()[-1])


def test_constants_and_configs_directory_exist():
    assert math.isclose(HBAR_C_GEV_FM, 0.1973269804, rel_tol=0.0, abs_tol=1e-12)
    assert CONFIGS_DIR.is_dir(), f"Missing test_suite_configs directory at {CONFIGS_DIR}"
    configs = _discover_configs()
    assert len(configs) > 0, "Expected at least one JSON file in test_suite_configs/"


@pytest.mark.parametrize("cfg_path", _discover_configs(), ids=lambda p: p.name)
def test_config_json_structure(cfg_path: Path):
    data = json.loads(cfg_path.read_text(encoding="utf-8"))
    assert isinstance(data, dict), f"{cfg_path.name} top-level JSON must be an object"


@pytest.mark.parametrize("cfg_path", _runnable_configs(), ids=lambda p: p.name)
def test_runnable_config_numeric_invariants(cfg_path: Path):
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    tol = _extract_tolerance(cfg, default=1e-5)
    stem = cfg_path.stem.lower()

    metric_spec = cfg.get("metric_spec") or cfg.get("metric")
    sample_points = cfg.get("sample_points")
    if isinstance(metric_spec, dict):
        res = evaluate_differential_geometry(metric_spec, sample_points=sample_points)
        assert res["status"] in ("exact", "reduced_order"), f"Unexpected metric status: {res}"
        assert res["max_condition_number"] is not None
        assert math.isfinite(res["max_condition_number"])
        if res["ricci_scalar_mean"] is not None:
            assert math.isfinite(res["ricci_scalar_mean"])

    manifold_spec = cfg.get("state_manifold_spec") or cfg.get("manifold_spec")
    if isinstance(manifold_spec, dict):
        fs_res = evaluate_fubini_study_geometry(manifold_spec)
        if fs_res["status"] != "unpopulated":
            assert fs_res["fubini_study_trace"] is not None
            assert math.isfinite(fs_res["fubini_study_trace"])
            assert fs_res["fubini_study_trace"] >= -tol

    if "lindblad" in stem:
        gamma = float(cfg.get("gamma", 0.1))
        dt = float(cfg.get("dt", 0.01))
        steps = int(cfg.get("steps", 10))
        js = f"""
        const mod = await import('./backend/physics/information/LindbladDecoherenceEngine.js');
        const LindbladDecoherenceEngine = mod.default || mod.LindbladDecoherenceEngine || globalThis.LindbladDecoherenceEngine;
        const eng = new LindbladDecoherenceEngine(2, {gamma});
        let purity = 1.0;
        for (let i = 0; i < {steps}; i++) {{
          purity = eng.stepDecoherence({dt});
        }}
        console.log(JSON.stringify({{ purity, provenance: eng.provenance ?? null }}));
        """
        out = _run_node_check(js)
        assert math.isfinite(out["purity"])
        assert 0.5 - tol <= out["purity"] <= 1.0 + tol

    elif "hamiltonian" in stem or "phasespace" in stem:
        dt = float(cfg.get("dt", 0.01))
        steps = int(cfg.get("steps", 20))
        js = f"""
        const mod = await import('./backend/physics/dynamics/PhaseSpaceHamiltonianEngine.js');
        const PhaseSpaceHamiltonianEngine =
          (typeof mod.default === 'function' ? mod.default : null) ||
          mod.PhaseSpaceHamiltonianEngine ||
          mod.default?.PhaseSpaceHamiltonianEngine ||
          globalThis.PhaseSpaceHamiltonianEngine;
        const eng = new PhaseSpaceHamiltonianEngine({{ damping: 0.0 }});
        let q = 1.0, p = 0.0, energy = 0.0;
        for (let i = 0; i < {steps}; i++) {{
          const s = eng.stepRK4(q, p, {dt});
          q = s.q; p = s.p; energy = s.energy;
        }}
        console.log(JSON.stringify({{ q, p, energy, finite: Number.isFinite(q) && Number.isFinite(p) && Number.isFinite(energy) }}));
        """
        out = _run_node_check(js)
        assert out["finite"] is True
        assert out["energy"] >= -tol

    elif "wave" in stem:
        dt = float(cfg.get("dt", 0.05))
        steps = int(cfg.get("steps", 15))
        js = f"""
        const mod = await import('./backend/physics/dynamics/WaveEquationSolver.js');
        const WaveEquationSolver = mod.WaveEquationSolver || mod.default || globalThis.WaveEquationSolver;
        const solver = new WaveEquationSolver(32, 0.99, 0.5);
        solver.disturb(16, 16, 1.0);
        for (let i = 0; i < {steps}; i++) {{
          solver.step({dt});
        }}
        const e = solver.calculateTotalEnergy();
        console.log(JSON.stringify({{ energy: e, finite: Number.isFinite(e) }}));
        """
        out = _run_node_check(js)
        assert out["finite"] is True
        assert out["energy"] >= -tol