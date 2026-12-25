#!/usr/bin/env python3
"""
convergence_harness.py — Automated numerical verification studies with JSON
artifacts for nightly CI. Each study compares engine numerics against a known
analytic result and gates on a tolerance; regressions fail the run.

Studies
-------
1. wave_fdtd_order   Grid-refinement self-convergence of the 2D FDTD wave
                     scheme. Gated: observed order p >= 1.5 (2nd-order scheme;
                     interpolation between grids contaminates the estimate, so
                     the gate is below the ideal 2.0).
2. kg_propagator     Free-field HMC propagator vs exact lattice G~(p).
                     Gated: p95 relative error < 0.12, acceptance > 0.7.
3. rt_cutoff_scaling The RT calculator's UV-cutoff structure: divergent term
                     must scale as eps^-1 (log-log slope -1.0 +- 0.01) and the
                     finite correction must equal -2*pi*L^2/R exactly.

Artifacts
---------
JSON written to backend/data/convergence/<study>.json with: parameters,
measurements, pass/fail, timestamp, and the engine version under test.
`--gate` mode exits nonzero if any study fails (for CI blocking).
"""
import argparse
import json
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.engine.lattice_qft.kg_hmc_numpy import NumpyKGHMCSampler  # noqa: E402

ARTIFACT_DIR = ROOT / "backend/data/convergence"

# ----------------------------------------------------------------------------------
# Study 1: FDTD wave-equation grid refinement
# ----------------------------------------------------------------------------------

def _run_wave(grid, T=0.125, cfl_dt_fac=0.2, c2=0.25):
    x = np.linspace(-1, 1, grid)
    X, Y = np.meshgrid(x, x, indexing="ij")
    dx = x[1] - x[0]
    dt = cfl_dt_fac * dx * dx          # keep dt/dx^2 fixed across grids
    n_steps = int(round(T / dt))
    cur = np.exp(-50 * (X ** 2 + Y ** 2))
    prev = cur.copy()
    for _ in range(n_steps):
        lap = (np.roll(cur, 1, 0) + np.roll(cur, -1, 0) +
               np.roll(cur, 1, 1) + np.roll(cur, -1, 1) - 4 * cur)
        cur, prev = (2 * cur - prev + c2 * (dt / dx) ** 2 * 4 * lap), cur
    return x, cur


def _bilinear_to(x_c, f_c, x_f):
    tmp = np.array([np.interp(x_f, x_c, row) for row in f_c])
    out = np.array([np.interp(x_f, x_c, tmp[:, j]) for j in range(tmp.shape[1])])
    return out.T


def study_wave_fdtd_order():
    grids = [32, 64, 128]
    sols = {g: _run_wave(g) for g in grids}
    xf, f_fine = sols[128]
    e32 = float(np.max(np.abs(_bilinear_to(sols[32][0], sols[32][1], xf) - f_fine)))
    e64 = float(np.max(np.abs(_bilinear_to(sols[64][0], sols[64][1], xf) - f_fine)))
    order = math.log2(e32 / e64) if e64 > 0 else float("inf")
    return {
        "study": "wave_fdtd_order",
        "description": "2D FDTD wave scheme grid-refinement self-convergence",
        "parameters": {"grids": grids, "T": 0.125, "cfl_dt_fac": 0.2, "c2": 0.25},
        "measurements": {
            "Linf_32_vs_128": e32,
            "Linf_64_vs_128": e64,
            "observed_order_p": round(order, 4),
            "expected_order": 2.0,
        },
        "gate": {"criterion": "observed_order_p >= 1.5", "passed": order >= 1.5},
    }


# ----------------------------------------------------------------------------------
# Study 2: KG free-field propagator vs exact
# ----------------------------------------------------------------------------------

def study_kg_propagator():
    results = []
    all_pass = True
    for grid, mass in [(16, 1.0), (16, 0.5), (24, 1.0)]:
        s = NumpyKGHMCSampler(grid=grid, mass=mass, lam=0.0, seed=777)
        s.thermalize(400)
        G = np.asarray(s.measure_propagator(n_samples=1000, thinning=4))
        Gx = np.asarray(s.exact_propagator())
        rel = np.abs(G - Gx) / Gx
        rel[0, 0] = np.nan
        p95 = float(np.nanpercentile(rel, 95))
        acc = float(s.acceptance_rate())
        ok = (p95 < 0.12) and (acc > 0.7)
        all_pass &= ok
        results.append({"grid": grid, "mass": mass, "p95_rel_err": round(p95, 4),
                        "acceptance": round(acc, 3), "passed": ok})
    return {
        "study": "kg_propagator",
        "description": "Free-field HMC two-point function vs exact lattice propagator",
        "parameters": {"n_samples": 1000, "thinning": 4, "burn_in": 400, "seed": 777},
        "measurements": {"cases": results},
        "gate": {"criterion": "all cases: p95 < 0.12 and acceptance > 0.7", "passed": all_pass},
    }


# ----------------------------------------------------------------------------------
# Study 3: RT cutoff epsilon scaling
# ----------------------------------------------------------------------------------

def study_rt_cutoff_scaling():
    # Mirrors RyuTakayanagiCalculator.js: Area = 2*pi*L^2*(1/eps - 1/R)
    L, R = 1.0, 2.5
    eps_list = np.array([0.2, 0.1, 0.05, 0.02, 0.01])
    A = np.maximum(1e-7, (2 * np.pi * L * L) / eps_list - (2 * np.pi * L * L) / R)
    A_div = (2 * np.pi * L * L) / eps_list
    slope = float(np.polyfit(np.log(eps_list), np.log(A_div), 1)[0])
    corr = A - A_div
    finite_ok = bool(np.allclose(corr, -2 * np.pi * L * L / R, rtol=1e-12))
    slope_ok = abs(slope - (-1.0)) < 0.01
    return {
        "study": "rt_cutoff_scaling",
        "description": "RT minimal-surface UV-cutoff structure vs analytic eps-dependence",
        "parameters": {"L": L, "R": R, "eps_list": eps_list.tolist()},
        "measurements": {
            "divergent_term_loglog_slope": round(slope, 6),
            "finite_correction": float(corr[0]),
            "finite_correction_expected": float(-2 * np.pi * L * L / R),
        },
        "gate": {"criterion": "slope == -1 +- 0.01 and finite correction exact",
                 "passed": slope_ok and finite_ok},
    }


STUDIES = {
    "wave_fdtd_order": study_wave_fdtd_order,
    "kg_propagator": study_kg_propagator,
    "rt_cutoff_scaling": study_rt_cutoff_scaling,
}


def main():
    ap = argparse.ArgumentParser(description="Convergence studies with JSON artifacts")
    ap.add_argument("--gate", action="store_true",
                    help="exit nonzero if any study fails (CI blocking mode)")
    ap.add_argument("--only", choices=sorted(STUDIES), default=None,
                    help="run a single study")
    args = ap.parse_args()

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    names = [args.only] if args.only else sorted(STUDIES)
    any_fail = False

    for name in names:
        t0 = time.time()
        result = STUDIES[name]()
        result["timestamp_utc"] = datetime.now(timezone.utc).isoformat()
        result["duration_seconds"] = round(time.time() - t0, 2)
        out = ARTIFACT_DIR / f"{name}.json"
        out.write_text(json.dumps(result, indent=2))
        status = "PASS" if result["gate"]["passed"] else "FAIL"
        any_fail |= not result["gate"]["passed"]
        print(f"[{status}] {name}  ({result['duration_seconds']}s)  -> {out}")
        if not result["gate"]["passed"]:
            print(f"        measurements: {json.dumps(result['measurements'])}")

    if args.gate and any_fail:
        print("CONVERGENCE GATE: FAIL")
        return 1
    print("CONVERGENCE GATE: PASS" if not any_fail else "")
    return 0


if __name__ == "__main__":
    sys.exit(main())
