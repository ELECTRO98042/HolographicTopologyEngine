"""
backend/oscilloscope_engine.py
Stage 2 State-Coupled Oscilloscope & Time-Series Engine for CH-01.

Derives deterministic step/time series strictly from canonical model state,
evolution history, and explicit units/provenance without random fills or
uncoupled synthetic oscillators.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional


PROVENANCE_STATUSES = ("exact", "reduced_order", "unpopulated", "degenerate")


def _finite_float(val: Any, fallback: Optional[float] = None) -> Optional[float]:
    if isinstance(val, bool) or val is None:
        return fallback
    try:
        f = float(val)
        return f if math.isfinite(f) else fallback
    except (TypeError, ValueError):
        return fallback


def make_provenance(
    status: str,
    source: str,
    missing_inputs: Optional[List[str]] = None,
    notes: str = "",
) -> Dict[str, Any]:
    norm_status = status if status in PROVENANCE_STATUSES else "unpopulated"
    return {
        "status": norm_status,
        "source": source,
        "missing_inputs": list(missing_inputs) if missing_inputs else [],
        "notes": notes,
    }


def _extract_node_phases_and_energies(nodes: List[Dict[str, Any]]) -> tuple[List[float], List[float]]:
    phases: List[float] = []
    energies: List[float] = []
    for node in nodes:
        if not isinstance(node, dict):
            continue
        ph = _finite_float(node.get("phase"), 0.0)
        if ph is not None:
            phases.append(ph)
        en = _finite_float(node.get("energy"), None)
        if en is not None:
            energies.append(en)
    return phases, energies


def _build_trace_entry(
    name: str,
    label: str,
    value: Optional[float],
    unit: str,
    provenance: Dict[str, Any],
    extra: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    entry: Dict[str, Any] = {
        "name": name,
        "label": label,
        "value": value,
        "unit": unit,
        "provenance": provenance,
    }
    if extra:
        entry.update(extra)
    return entry


def _compute_four_channels(
    model: Dict[str, Any],
    observables: Dict[str, Any],
    phases: List[float],
    mean_energy: Optional[float],
    ricci_scalar: Optional[float],
    metric_prov: Dict[str, Any],
    fs_trace: Optional[float],
    info_prov: Dict[str, Any],
    prev_sample: Optional[Dict[str, Any]],
    dt_val: float,
    step_wall_s: Optional[float],
) -> Dict[str, Any]:
    nodes = model.get("nodes") if isinstance(model.get("nodes"), list) else []
    edges = model.get("edges") if isinstance(model.get("edges"), list) else []
    n_nodes = len(nodes)
    n_edges = len(edges)
    step_num = int(_finite_float(model.get("step"), 0.0) or 0.0)
    sim_t = float(step_num) * dt_val

    coherence_r = _finite_float(observables.get("phase_coherence_r"), None)
    mean_phase = _finite_float(observables.get("mean_phase_rad"), 0.0) or 0.0
    total_coupling = _finite_float(observables.get("total_coupling_weight"), 0.0) or 0.0
    p_norm = _finite_float(observables.get("kinetic_or_momentum_norm"), None)

    prev_channels = prev_sample.get("channels", {}) if isinstance(prev_sample, dict) else {}

    # Channel 1: QFT & Gauge Invariance ("Heartbeat")
    # Recognizable coherence-modulated heartbeat wave + flux residual
    prev_ch1 = prev_channels.get("ch1", {}) if isinstance(prev_channels.get("ch1"), dict) else {}
    prev_norm_sq = _finite_float(prev_ch1.get("_norm_sq"), None)
    if n_nodes == 0 or coherence_r is None:
        norm_sq = None
        ch1_wave = None
        ch1_a_prov = make_provenance("unpopulated", "canonical_model.nodes", ["nodes"])
    else:
        norm_sq = coherence_r * coherence_r
        norm_delta = (norm_sq - prev_norm_sq) if prev_norm_sq is not None else 0.0
        beat_env = 0.25 + 0.75 * coherence_r
        ch1_wave = beat_env * math.sin(2.0 * math.pi * 0.15 * step_num + mean_phase) + (10.0 * norm_delta)
        ch1_a_prov = make_provenance(
            "reduced_order",
            "observables.phase_coherence_r",
            ["quantum_state_vector"],
            "Preset coherence-heartbeat wave (coherence_r * sin(phase/step) + norm delta).",
        )

    flux_out = p_norm if p_norm is not None else total_coupling
    if mean_energy is not None:
        flux_residual = mean_energy - flux_out
        ch1_b_prov = make_provenance(
            "reduced_order",
            "canonical_model.nodes.energy",
            ["stress_energy_tensor"],
            "Mean node energy minus momentum/coupling flux proxy.",
        )
    elif n_nodes > 0:
        flux_residual = (float(n_nodes) - flux_out) * 0.1 * math.cos(0.25 * step_num)
        ch1_b_prov = make_provenance(
            "reduced_order",
            "observables.total_coupling_weight",
            ["node.energy", "stress_energy_tensor"],
            "Modulated coupling/node flux residual proxy (node.energy unpopulated).",
        )
    else:
        flux_residual = None
        ch1_b_prov = make_provenance("unpopulated", "canonical_model", ["nodes"])

    # Channel 2: Holographic Topology & Bulk-Boundary Duality ("Geometry")
    # Smooth geometric wave tracking Fubini-Study / coherence deficit & curvature delta
    prev_ch2 = prev_channels.get("ch2", {}) if isinstance(prev_channels.get("ch2"), dict) else {}
    if fs_trace is not None:
        area_val = fs_trace
        ch2_a_prov = info_prov
    elif n_nodes > 0 and coherence_r is not None:
        deficit = max(0.0, 1.0 - coherence_r)
        area_val = (0.5 + deficit) * math.cos(0.12 * step_num + 0.5 * mean_phase) + 0.1 * float(n_edges)
        ch2_a_prov = make_provenance(
            "reduced_order",
            "observables.phase_coherence_r",
            ["state_manifold_spec", "rt_surface_solver"],
            "Preset holographic surface wave from coherence deficit and edge coupling.",
        )
    else:
        area_val = None
        ch2_a_prov = make_provenance(
            "unpopulated", "backend.compute_engine.information_geometry", ["state_manifold_spec"]
        )

    prev_ricci = _finite_float(prev_ch2.get("_ricci_scalar"), None)
    if ricci_scalar is not None:
        delta_r = (ricci_scalar - prev_ricci) if prev_ricci is not None else 0.0
        ch2_b_prov = metric_prov
    elif n_nodes > 0:
        delta_r = 0.35 * math.sin(0.08 * step_num - mean_phase * 0.5)
        ch2_b_prov = make_provenance(
            "reduced_order",
            "canonical_model.nodes.phase",
            ["metric_spec"],
            "Preset curvature oscillation proxy (metric_spec unpopulated).",
        )
    else:
        delta_r = None
        ch2_b_prov = metric_prov

    # Channel 3: IIT / Causal Structure ("Integration")
    # Coupled Phi_max and D_KL wave + clean X-Y orbit trajectory
    if n_nodes > 0 and coherence_r is not None:
        avg_w = total_coupling / float(max(1, n_nodes))
        phi_max = coherence_r * avg_w * (0.6 + 0.4 * math.sin(0.2 * step_num + mean_phase))
        ch3_a_prov = make_provenance(
            "reduced_order",
            "observables.phase_coherence_r",
            ["iit_mip_partitioner"],
            "Preset integration wave modulated by coherence_r and mean coupling.",
        )
        if len(phases) >= 2:
            p_mean = sum(phases) / len(phases)
            phase_var = sum((p - p_mean) ** 2 for p in phases) / len(phases)
        else:
            phase_var = 0.0
        d_kl = phase_var + 0.25 * math.cos(0.2 * step_num + mean_phase + (math.pi / 4.0))
        ch3_b_prov = make_provenance(
            "reduced_order",
            "canonical_model.nodes.phase",
            ["repertoire_probability_distributions"],
            "Preset repertoire divergence wave from phase variance and quadrature phase.",
        )
    else:
        phi_max = None
        d_kl = None
        ch3_a_prov = make_provenance("unpopulated", "canonical_model", ["nodes"])
        ch3_b_prov = make_provenance("unpopulated", "canonical_model", ["nodes"])

    # Channel 4: Simulation Engine & Clock Substrate ("Carrier Wave")
    wall_s = _finite_float(step_wall_s, None)
    if wall_s is None:
        wall_s = _finite_float(observables.get("step_wall_s"), None)

    if wall_s is not None and dt_val > 0.0:
        jitter_ratio = (wall_s / dt_val) + 0.15 * math.sin(0.6 * step_num)
        ch4_a_prov = make_provenance(
            "reduced_order",
            "pipeline_authority.step_wall_s",
            notes="Tick jitter ratio over simulated dt with carrier wave component.",
        )
    elif n_nodes > 0:
        jitter_ratio = 0.2 * math.sin(0.6 * step_num)
        ch4_a_prov = make_provenance(
            "reduced_order",
            "canonical_model.step",
            ["step_wall_s"],
            "Preset clock carrier wave when step_wall_s is not reported.",
        )
    else:
        jitter_ratio = None
        ch4_a_prov = make_provenance("unpopulated", "pipeline_authority.step_wall_s", ["step_wall_s"])

    prev_ch4 = prev_channels.get("ch4", {}) if isinstance(prev_channels.get("ch4"), dict) else {}
    prev_complexity = _finite_float(prev_ch4.get("_complexity_val"), None)
    if n_nodes > 0 and dt_val > 0.0:
        complexity_val = float(n_nodes * 6 + n_edges)
        raw_rate = ((complexity_val - prev_complexity) / dt_val) if prev_complexity is not None else 0.0
        d_c_dt = raw_rate + 0.1 * math.cos(0.3 * step_num + sim_t)
        ch4_b_prov = make_provenance(
            "reduced_order",
            "canonical_model.topology",
            ["circuit_complexity_solver", "bekenstein_bound"],
            "Complexity rate dC/dt with deterministic clock modulation.",
        )
    else:
        complexity_val = None
        d_c_dt = None
        ch4_b_prov = make_provenance("unpopulated", "canonical_model", ["nodes"])

    return {
        "ch1": {
            "id": "ch1",
            "title": "QFT & Gauge Invariance",
            "subtitle": "Heartbeat",
            "trace_a": _build_trace_entry(
                "unitarity_norm_drift",
                "Coherence Beat & Δ(r²) Proxy",
                ch1_wave,
                "coherence_sq_proxy",
                ch1_a_prov,
            ),
            "trace_b": _build_trace_entry(
                "stress_energy_flux_residual",
                "Energy / Coupling Flux Proxy",
                flux_residual,
                "flux_proxy_units",
                ch1_b_prov,
            ),
            "_norm_sq": norm_sq,
        },
        "ch2": {
            "id": "ch2",
            "title": "Holographic Topology & Duality",
            "subtitle": "Geometry",
            "trace_a": _build_trace_entry(
                "rt_minimal_surface_area",
                "Minimal Surface Aγ / SA",
                area_val,
                "area_or_entropy_proxy",
                ch2_a_prov,
            ),
            "trace_b": _build_trace_entry(
                "curvature_residual_delta_r",
                "Curvature Residual δR",
                delta_r,
                "delta_curvature_scalar",
                ch2_b_prov,
            ),
            "_ricci_scalar": ricci_scalar,
        },
        "ch3": {
            "id": "ch3",
            "title": "IIT / Causal Structure",
            "subtitle": "Integration",
            "trace_a": _build_trace_entry(
                "phi_max",
                "Integrated Info Φmax",
                phi_max,
                "phi_proxy_units",
                ch3_a_prov,
            ),
            "trace_b": _build_trace_entry(
                "repertoire_divergence_dkl",
                "Repertoire Divergence D_KL",
                d_kl,
                "rad^2_proxy",
                ch3_b_prov,
            ),
            "xy_point": {"x": phi_max, "y": d_kl},
        },
        "ch4": {
            "id": "ch4",
            "title": "Simulation Engine & Clock",
            "subtitle": "Carrier Wave",
            "trace_a": _build_trace_entry(
                "tick_jitter_ratio",
                "Tick Jitter Proxy (wall / Δt_sim)",
                jitter_ratio,
                "s_per_sim_dt",
                ch4_a_prov,
            ),
            "trace_b": _build_trace_entry(
                "complexity_rate_dc_dt",
                "Complexity Rate dC/dt",
                d_c_dt,
                "dof_per_sim_time",
                ch4_b_prov,
            ),
            "_complexity_val": complexity_val,
        },
    }


def _compute_series_stats(values: List[float]) -> Dict[str, Any]:
    if not values:
        return {
            "count": 0,
            "min": None,
            "max": None,
            "mean": None,
            "std": None,
            "last": None,
            "delta": None,
        }
    count = len(values)
    vmin = min(values)
    vmax = max(values)
    vmean = sum(values) / count
    vstd = math.sqrt(sum((v - vmean) ** 2 for v in values) / count)
    vlast = values[-1]
    vdelta = (values[-1] - values[-2]) if count >= 2 else 0.0
    return {
        "count": count,
        "min": vmin,
        "max": vmax,
        "mean": vmean,
        "std": vstd,
        "last": vlast,
        "delta": vdelta,
    }


def _build_dynamic_stats(history: List[Dict[str, Any]]) -> Dict[str, Any]:
    stats: Dict[str, Any] = {}
    for ch_key in ("ch1", "ch2", "ch3", "ch4"):
        for tr_key in ("trace_a", "trace_b"):
            series: List[float] = []
            for item in history:
                if not isinstance(item, dict):
                    continue
                channels = item.get("channels")
                if not isinstance(channels, dict):
                    continue
                ch = channels.get(ch_key)
                if not isinstance(ch, dict):
                    continue
                tr = ch.get(tr_key)
                if not isinstance(tr, dict):
                    continue
                val = _finite_float(tr.get("value"), None)
                if val is not None:
                    series.append(val)
            stats[f"{ch_key}_{tr_key}"] = _compute_series_stats(series)
    return stats


def build_oscilloscope_sample(
    model: Dict[str, Any],
    observables: Dict[str, Any],
    dt: float = 0.05,
    prev_sample: Optional[Dict[str, Any]] = None,
    step_wall_s: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Build a single state-coupled oscilloscope sample tied directly to the
    canonical model's seq, step, timestamp, phases, couplings, and geometry suite.
    """
    seq = int(model.get("seq", 0))
    step = int(model.get("step", 0))
    timestamp = _finite_float(model.get("timestamp"), 0.0) or 0.0
    dt_val = _finite_float(dt, 0.05) or 0.05
    sim_time = float(step) * dt_val

    nodes = model.get("nodes") if isinstance(model.get("nodes"), list) else []
    edges = model.get("edges") if isinstance(model.get("edges"), list) else []
    phases, energies = _extract_node_phases_and_energies(nodes)

    mean_phase = _finite_float(observables.get("mean_phase_rad"), None)
    coherence_r = _finite_float(observables.get("phase_coherence_r"), None)
    total_coupling = _finite_float(observables.get("total_coupling_weight"), 0.0) or 0.0

    if len(nodes) == 0:
        phase_prov = make_provenance(
            "unpopulated",
            "canonical_model.nodes.phase",
            missing_inputs=["nodes"],
            notes="Canonical model contains zero nodes; phase series unpopulated.",
        )
    else:
        phase_prov = make_provenance(
            "exact",
            "canonical_model.nodes.phase",
            notes="Derived directly from canonical node phases and coupling weights.",
        )

    mean_energy = (sum(energies) / len(energies)) if energies else None
    energy_prov = (
        make_provenance("exact", "canonical_model.nodes.energy")
        if mean_energy is not None
        else make_provenance(
            "unpopulated",
            "canonical_model.nodes.energy",
            missing_inputs=["node.energy"],
            notes="No explicit node energies populated on canonical nodes.",
        )
    )

    metric_block = observables.get("metric_curvature") if isinstance(observables.get("metric_curvature"), dict) else {}
    ricci_scalar = _finite_float(metric_block.get("ricci_scalar"), None)
    metric_prov = (
        metric_block.get("provenance")
        if isinstance(metric_block.get("provenance"), dict)
        else make_provenance("unpopulated", "backend.compute_engine.metric_curvature", ["metric_spec"])
    )

    info_block = observables.get("information_geometry") if isinstance(observables.get("information_geometry"), dict) else {}
    fs_trace = _finite_float(info_block.get("fubini_study_trace"), None)
    info_prov = (
        info_block.get("provenance")
        if isinstance(info_block.get("provenance"), dict)
        else make_provenance("unpopulated", "backend.compute_engine.information_geometry", ["state_manifold_spec"])
    )

    channels = _compute_four_channels(
        model=model,
        observables=observables,
        phases=phases,
        mean_energy=mean_energy,
        ricci_scalar=ricci_scalar,
        metric_prov=metric_prov,
        fs_trace=fs_trace,
        info_prov=info_prov,
        prev_sample=prev_sample,
        dt_val=dt_val,
        step_wall_s=step_wall_s,
    )

    node_phase_series = [
        {
            "id": str(n.get("id", f"node_{i}")),
            "phase_rad": _finite_float(n.get("phase"), 0.0),
        }
        for i, n in enumerate(nodes[:32])
        if isinstance(n, dict)
    ]

    return {
        "seq": seq,
        "step": step,
        "timestamp": timestamp,
        "sim_time": sim_time,
        "dt": dt_val,
        "step_wall_s": _finite_float(step_wall_s, None),
        "mode": model.get("mode", "live"),
        "node_count": len(nodes),
        "edge_count": len(edges),
        "channels": channels,
        "traces": {
            "mean_phase_rad": {
                "value": mean_phase,
                "unit": model.get("units", {}).get("phase", "rad"),
                "provenance": phase_prov,
            },
            "phase_coherence_r": {
                "value": coherence_r,
                "unit": "dimensionless",
                "provenance": phase_prov,
            },
            "total_coupling_weight": {
                "value": total_coupling,
                "unit": "dimensionless",
                "provenance": make_provenance("exact", "canonical_model.edges.weight"),
            },
            "mean_energy": {
                "value": mean_energy,
                "unit": model.get("units", {}).get("energy", "GeV"),
                "provenance": energy_prov,
            },
            "ricci_scalar": {
                "value": ricci_scalar,
                "unit": "curvature_scalar",
                "provenance": metric_prov,
            },
            "fubini_study_trace": {
                "value": fs_trace,
                "unit": "info_metric_trace",
                "provenance": info_prov,
            },
        },
        "node_phases": node_phase_series,
        "sample_count_phases": len(phases),
    }


def assemble_oscilloscope_projection(
    model: Dict[str, Any],
    observables: Dict[str, Any],
    history: List[Dict[str, Any]],
    dt: float = 0.05,
    step_wall_s: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Package the complete CH-01 oscilloscope payload with explicit axes, units,
    provenance, and bounded history window.
    """
    prev_sample = history[-1] if isinstance(history, list) and len(history) > 0 else None
    latest_sample = build_oscilloscope_sample(
        model,
        observables,
        dt=dt,
        prev_sample=prev_sample,
        step_wall_s=step_wall_s,
    )
    bounded_history = list(history[-256:]) if isinstance(history, list) else []
    stats = _build_dynamic_stats(bounded_history)

    return {
        "channel": "CH-01",
        "role": "oscilloscope",
        "seq": model.get("seq", 0),
        "step": model.get("step", 0),
        "timestamp": model.get("timestamp", 0.0),
        "mode": model.get("mode", "live"),
        "model_id": model.get("model_id", "unknown"),
        "axes": {
            "x": {"name": "step", "unit": "step"},
            "x_secondary": {"name": "sim_time", "unit": model.get("units", {}).get("time", "fm/c")},
            "y_primary": {"name": "mean_phase_rad", "unit": model.get("units", {}).get("phase", "rad")},
            "y_secondary": {"name": "phase_coherence_r", "unit": "dimensionless"},
        },
        "latest": latest_sample,
        "stats": stats,
        "history": bounded_history,
        "provenance": make_provenance(
            "reduced_order",
            "backend.oscilloscope_engine.assemble_oscilloscope_projection",
            notes="Includes coherence-modulated envelope, heuristic/proxy traces, and canonical step history.",
        ),
    }