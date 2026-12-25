# HTE Demo Model Library

Import-ready JSON models for the Holographic Topology Engine, organized by
epistemic tier. Every model carries a `provenance` block that names its
benchmark, tolerance, validation path, and expected observables — the same
truth ladder the disclosure cards display.

## Tier 1 — Provable (`tier1_provable/`)

Each model demonstrates a quantity with an exact or validated reference result.

| Model | Provenance | Benchmark |
|-------|-----------|-----------|
| `qft_kg_free_field_propagator.json` | derived | Exact lattice propagator G~(p); HMC gate p95 < 0.12 |
| `lindblad_purity_decay.json` | validated_reference | Purity decay analytic to 1e-6 |
| `rt_entanglement_entropy.json` | validated_reference | RT area formula; eps-scaling slope -1.000000 |
| `iit_ring_vs_disconnected.json` | derived | Integrated ring (high Phi) vs disconnected control (~0) |
| `wave_fdtd_standing_modes.json` | derived | Dispersion omega_k = 2c sin(k/2); observed order 2.34 |
| `qft_phi4_symmetry_breaking.json` | approximate | Double-well vacua at +/- v (interacting: boundedness-validated) |

## Tier 2 — Standard Model Demonstrations (`tier2_standard_model/`)

Pedagogically exact; quantities are PDG spec values via the rendermath registry.

| Model | Provenance | Content |
|-------|-----------|---------|
| `sm_lepton_generations.json` | derived | e / mu / tau at PDG masses |
| `sm_gauge_cascade.json` | approximate | U(1), SU(2), SU(3) with physical couplings |
| `higgs_mechanism_stage.json` | approximate | vev 246.22 GeV + Higgs 125.25 GeV + Yukawa |
| `neutrino_oscillation_baseline.json` | approximate | PMNS mixing, 295 km baseline |

## Tier 3 — Theoretical / Speculative (`tier3_theoretical/`)

**These carry explicit `speculative` provenance badges.** They are visual
theses and exploratory structures, not validated physics.

| Model | Content | Reference |
|-------|---------|-----------|
| `ads_cft_wormhole_pair.json` | ER=EPR conjecture | Maldacena-Susskind (2013) |
| `iit_phi_maximizing_network.json` | Phi-metric stress test | reduced-order calculator |
| `qft_floquet_time_crystal.json` | Discrete time crystal structure | Wilczek (2012); Else et al. (2016) |
| `holographic_error_correction.json` | AdS/CFT as QEC | Almheiri-Dong-Harlow (2015) |

## Loading

Import through the Freestyle Build Workspace or the preset ingestion endpoint.
The `provenance` block is read by the disclosure system: cards, telemetry, and
manual all reflect the model's declared epistemic status on load.

## Regeneration

Models are hand-authored (they encode physics intent, not derivable state) but
validated by the same CI philosophy as the code: schema conformance, provenance
ladder membership, and edge-reference integrity.

## Layout Convention

All models are **centroid-centered at the origin** — every node set is
normalized so the mean position is (0, 0, 0). This guarantees imports center
on the canvas reference frames. The v3.4.5 release caught a batch of models
authored with layout convenience offsets; a regression test
(`backend/tests/test_demo_models.py::test_models_centered_on_origin`)
now enforces the convention.
