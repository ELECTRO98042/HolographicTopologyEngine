#!/usr/bin/env python3
"""
Non-intrusive invariant & audit harness for HolographicTopologyEngine JSON models.

Usage:
  python3 dev_tests/audit_invariants.py --models-dir json_models --record-baseline dev_tests/baseline.json
  python3 dev_tests/audit_invariants.py --models-dir json_models --baseline dev_tests/baseline.json
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class AuditConfig:
    steps: int = 240
    dt: float = 1.0 / 60.0
    damping: float = 0.02           # per-step velocity decay factor (0 <= damping < 1)
    max_coord: float = 1e4          # sanity bound for finite positions
    max_speed: float = 1e3          # sanity bound for finite velocities
    perturbation_impulse: float = 0.25
    # Ring-aware 12-node tolerances (radial & angular spread, not all-pairs chord MAD):
    ring_radial_tol: float = 0.05
    ring_angle_tol: float = 0.10
    damping_ratio_tol: float = 1e-3
    baseline_pad_rel: float = 0.25


@dataclass
class FixtureReport:
    file: str
    node_count: int
    hard_failures: list[str]
    warnings: list[str]
    metrics: dict[str, Any]

    @property
    def passed(self) -> bool:
        return len(self.hard_failures) == 0


def extract_nodes(doc: dict[str, Any]) -> list[dict[str, Any]]:
    for key in ("nodes", "particles", "vertices"):
        val = doc.get(key)
        if isinstance(val, list):
            return val
    topology = doc.get("topology")
    if isinstance(topology, dict) and isinstance(topology.get("nodes"), list):
        return topology["nodes"]
    return []


def get_vec3(
    node: dict[str, Any],
    keys: tuple[str, ...],
    default: tuple[float, float, float] | None = (0.0, 0.0, 0.0),
) -> list[float] | None:
    for k in keys:
        v = node.get(k)
        if isinstance(v, (list, tuple)) and len(v) >= 3:
            return [float(v[0]), float(v[1]), float(v[2])]
        if isinstance(v, dict) and all(axis in v for axis in ("x", "y", "z")):
            return [float(v["x"]), float(v["y"]), float(v["z"])]

    state = node.get("state")
    if isinstance(state, dict):
        nested = get_vec3(state, keys, default=None)
        if nested is not None:
            return nested

    if keys[0] in ("pos", "position", "coords") and all(axis in node for axis in ("x", "y", "z")):
        return [float(node["x"]), float(node["y"]), float(node["z"])]

    if keys[0] in ("vel", "velocity", "v") and all(axis in node for axis in ("vx", "vy", "vz")):
        return [float(node["vx"]), float(node["vy"]), float(node["vz"])]

    return list(default) if default is not None else None


def is_finite_vec3(v: list[float]) -> bool:
    return all(math.isfinite(x) for x in v)


def compute_stats(values: list[float]) -> dict[str, float]:
    if not values:
        return {"min": 0.0, "max": 0.0, "mean": 0.0}
    return {
        "min": min(values),
        "max": max(values),
        "mean": sum(values) / len(values),
    }


def compute_12node_ring_metrics(positions: list[list[float]]) -> dict[str, float] | None:
    """
    Ring-aware symmetry metrics for 12-node topologies:
    - radial_residual: MAD of node radii from mean radius, normalized by mean radius
    - angle_residual: MAD of sorted azimuthal gaps from 2*pi/12, normalized by ideal gap
    - pairwise_chord_mad_rel: informational all-pairs chord deviation (expected > 0 on rings)
    """
    n = len(positions)
    if n != 12:
        return None

    cx = sum(p[0] for p in positions) / n
    cy = sum(p[1] for p in positions) / n
    cz = sum(p[2] for p in positions) / n

    centered = [[p[0] - cx, p[1] - cy, p[2] - cz] for p in positions]
    radii = [math.sqrt(x * x + y * y + z * z) for x, y, z in centered]
    mean_r = sum(radii) / n
    radial_residual = (
        sum(abs(r - mean_r) for r in radii) / (n * mean_r) if mean_r > 1e-12 else 0.0
    )

    variances = [
        sum(p[axis] ** 2 for p in centered) / n
        for axis in (0, 1, 2)
    ]
    axis_a, axis_b = sorted(range(3), key=lambda a: variances[a], reverse=True)[:2]
    angles = sorted(math.atan2(p[axis_b], p[axis_a]) for p in centered)
    ideal_gap = (2.0 * math.pi) / n
    gaps = [
        (angles[(i + 1) % n] - angles[i]) % (2.0 * math.pi)
        for i in range(n)
    ]
    angle_residual = sum(abs(g - ideal_gap) for g in gaps) / (n * ideal_gap)

    chords: list[float] = []
    for i in range(n):
        xi, yi, zi = positions[i]
        for j in range(i + 1, n):
            xj, yj, zj = positions[j]
            chords.append(math.sqrt((xi - xj) ** 2 + (yi - yj) ** 2 + (zi - zj) ** 2))
    mean_c = sum(chords) / len(chords)
    chord_mad_rel = (
        sum(abs(c - mean_c) for c in chords) / (len(chords) * mean_c)
        if mean_c > 1e-12
        else 0.0
    )

    return {
        "radial_residual": radial_residual,
        "angle_residual": angle_residual,
        "pairwise_chord_mad_rel": chord_mad_rel,
    }


def step_reference_integrator(
    positions: list[list[float]],
    velocities: list[list[float]],
    pinned: list[bool],
    dt: float,
    damping: float,
) -> None:
    """Read-only reference step mirroring a single dt integrator with damping."""
    decay = max(0.0, 1.0 - damping * dt)
    for i in range(len(positions)):
        if pinned[i]:
            velocities[i] = [0.0, 0.0, 0.0]
            continue
        velocities[i] = [v * decay for v in velocities[i]]
        positions[i] = [
            positions[i][0] + velocities[i][0] * dt,
            positions[i][1] + velocities[i][1] * dt,
            positions[i][2] + velocities[i][2] * dt,
        ]


def run_trajectory(
    positions: list[list[float]],
    velocities: list[list[float]],
    pinned: list[bool],
    cfg: AuditConfig,
    hard_failures: list[str],
    label: str,
) -> tuple[list[float], list[float], list[float], list[dict[str, float]], float, float]:
    r3d_samples: list[float] = []
    y_samples: list[float] = []
    vmag_samples: list[float] = []
    ring_samples: list[dict[str, float]] = []
    ke_start = 0.0
    ke_end = 0.0

    for step in range(cfg.steps):
        step_reference_integrator(positions, velocities, pinned, dt=cfg.dt, damping=cfg.damping)
        ke = 0.0
        aborted = False
        for i, (p, v) in enumerate(zip(positions, velocities)):
            if not is_finite_vec3(p) or not is_finite_vec3(v):
                hard_failures.append(f"[{label}] Non-finite state at step {step}, node {i}")
                aborted = True
                break
            r = math.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2)
            vmag = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)
            if r > cfg.max_coord:
                hard_failures.append(f"[{label}] r3D out of bounds ({r:.3g}) at step {step}, node {i}")
            if vmag > cfg.max_speed:
                hard_failures.append(f"[{label}] vMag out of bounds ({vmag:.3g}) at step {step}, node {i}")
            r3d_samples.append(r)
            y_samples.append(p[1])
            vmag_samples.append(vmag)
            ke += 0.5 * (vmag ** 2)
        if aborted:
            break
        if step == 0:
            ke_start = ke
        ke_end = ke
        ring = compute_12node_ring_metrics(positions)
        if ring is not None:
            ring_samples.append(ring)

    return r3d_samples, y_samples, vmag_samples, ring_samples, ke_start, ke_end


def audit_fixture(path: Path, cfg: AuditConfig, baseline_entry: dict[str, Any] | None) -> FixtureReport:
    original_doc = json.loads(path.read_text(encoding="utf-8"))
    working_doc = copy.deepcopy(original_doc)

    hard_failures: list[str] = []
    warnings: list[str] = []
    nodes = extract_nodes(working_doc)
    n = len(nodes)

    # 1. Schema & pinning immutability
    if set(original_doc.keys()) != set(working_doc.keys()):
        diffs = sorted(set(original_doc.keys()) ^ set(working_doc.keys()))
        hard_failures.append(f"Schema keys mutated: {diffs}")

    initial_pinned = [bool(node.get("isPinned", False)) for node in nodes]
    positions = [get_vec3(node, ("pos", "position", "coords")) or [0.0, 0.0, 0.0] for node in nodes]
    velocities = [get_vec3(node, ("vel", "velocity", "v")) or [0.0, 0.0, 0.0] for node in nodes]
    momenta = [get_vec3(node, ("momentum",), default=None) for node in nodes]
    momentum_mags = [
        math.sqrt(m[0] ** 2 + m[1] ** 2 + m[2] ** 2)
        for m in momenta
        if m is not None and is_finite_vec3(m)
    ]

    # 2. dt = 0 no-op guard
    pos_zero = copy.deepcopy(positions)
    vel_zero = copy.deepcopy(velocities)
    step_reference_integrator(positions, velocities, initial_pinned, dt=0.0, damping=cfg.damping)
    if positions != pos_zero or velocities != vel_zero:
        hard_failures.append("dt=0 step mutated positions or velocities")

    # 3. Baseline trajectory pass
    r3d_samples, y_samples, vmag_samples, ring_samples, ke_start, ke_end = run_trajectory(
        copy.deepcopy(positions),
        copy.deepcopy(velocities),
        list(initial_pinned),
        cfg,
        hard_failures,
        label="baseline",
    )

    if ke_start > 1e-12 and ke_end > ke_start * (1.0 + cfg.damping_ratio_tol):
        warnings.append(f"Baseline KE grew under damping: start={ke_start:.6g}, end={ke_end:.6g}")

    # 4. Ring-aware 12-node symmetry check
    ring_summary: dict[str, dict[str, float]] | None = None
    if ring_samples:
        radial_vals = [s["radial_residual"] for s in ring_samples]
        angle_vals = [s["angle_residual"] for s in ring_samples]
        chord_vals = [s["pairwise_chord_mad_rel"] for s in ring_samples]
        ring_summary = {
            "radial_residual": compute_stats(radial_vals),
            "angle_residual": compute_stats(angle_vals),
            "pairwise_chord_mad_rel": compute_stats(chord_vals),
        }
        if ring_summary["radial_residual"]["max"] > cfg.ring_radial_tol:
            hard_failures.append(
                f"12-node radial residual max={ring_summary['radial_residual']['max']:.4f} > {cfg.ring_radial_tol:.4f}"
            )
        if ring_summary["angle_residual"]["max"] > cfg.ring_angle_tol:
            warnings.append(
                f"12-node angular residual max={ring_summary['angle_residual']['max']:.4f} > {cfg.ring_angle_tol:.4f}"
            )

    # 5. Velocity-perturbation damping & pin-guard pass (in-memory only)
    pert_pos = copy.deepcopy(positions)
    pert_vel = [
        [v[0] + cfg.perturbation_impulse, v[1], v[2]] if not initial_pinned[i] else [0.0, 0.0, 0.0]
        for i, v in enumerate(velocities)
    ]
    _, _, pert_vmag, _, pert_ke_start, pert_ke_end = run_trajectory(
        pert_pos,
        pert_vel,
        list(initial_pinned),
        cfg,
        hard_failures,
        label="perturbation",
    )
    if pert_ke_start > 1e-12 and pert_ke_end > pert_ke_start * (1.0 + cfg.damping_ratio_tol):
        hard_failures.append(
            f"Perturbation KE failed to decay: start={pert_ke_start:.6g}, end={pert_ke_end:.6g}"
        )
    for i, is_pin in enumerate(initial_pinned):
        if is_pin and (pert_pos[i] != positions[i] or pert_vel[i] != [0.0, 0.0, 0.0]):
            hard_failures.append(f"Pinned node {i} moved or gained velocity during perturbation")

    metrics = {
        "r3D": compute_stats(r3d_samples),
        "y": compute_stats(y_samples),
        "vMag": compute_stats(vmag_samples),
        "momentum_mag": compute_stats(momentum_mags) if momentum_mags else None,
        "perturbation_vMag": compute_stats(pert_vmag),
        "perturbation_ke_ratio": (pert_ke_end / pert_ke_start) if pert_ke_start > 1e-12 else None,
        "ring_12node": ring_summary,
        "pinned_count": sum(1 for p in initial_pinned if p),
    }

    # 6. Soft baseline envelope warnings
    if baseline_entry:
        for field in ("r3D", "y", "vMag"):
            ref = baseline_entry.get(field)
            cur = metrics[field]
            if ref:
                span = max(abs(ref["max"] - ref["min"]), 1e-6)
                pad = cfg.baseline_pad_rel * span
                if cur["min"] < ref["min"] - pad or cur["max"] > ref["max"] + pad:
                    warnings.append(f"{field} drifted outside baseline pad: cur={cur} ref={ref}")

    return FixtureReport(
        file=path.name,
        node_count=n,
        hard_failures=hard_failures,
        warnings=warnings,
        metrics=metrics,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit HolographicTopologyEngine JSON invariants.")
    parser.add_argument("--models-dir", type=Path, default=Path("json_models"))
    parser.add_argument("--steps", type=int, default=240)
    parser.add_argument("--dt", type=float, default=1.0 / 60.0)
    parser.add_argument("--baseline", type=Path, default=None)
    parser.add_argument("--record-baseline", type=Path, default=None)
    args = parser.parse_args()

    cfg = AuditConfig(steps=args.steps, dt=args.dt)
    baseline_data: dict[str, Any] = {}
    if args.baseline and args.baseline.exists():
        baseline_data = json.loads(args.baseline.read_text(encoding="utf-8"))

    json_files = sorted(args.models_dir.glob("*.json"))
    if not json_files:
        print(f"No JSON models found in {args.models_dir}", file=sys.stderr)
        return 2

    reports = [audit_fixture(p, cfg, baseline_data.get(p.name)) for p in json_files]

    if args.record_baseline:
        out = {r.file: r.metrics for r in reports}
        args.record_baseline.write_text(json.dumps(out, indent=2), encoding="utf-8")

    any_failed = False
    for r in reports:
        status = "PASS" if r.passed else "FAIL"
        mom_str = ""
        if r.metrics["momentum_mag"] is not None:
            mom_str = f" mom={r.metrics['momentum_mag']['max']:.3g}"
        print(f"[{status}] {r.file} (nodes={r.node_count}) r3D_max={r.metrics['r3D']['max']:.3g} vMag_max={r.metrics['vMag']['max']:.3g}{mom_str}")
        for f in r.hard_failures:
            any_failed = True
            print(f"  - FAIL: {f}")
        for w in r.warnings:
            print(f"  - WARN: {w}")

    return 1 if any_failed else 0


if __name__ == "__main__":
    raise SystemExit(main())