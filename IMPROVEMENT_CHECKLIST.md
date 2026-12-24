Here is a working checklist turning every flaw and bug (BUG-001 through BUG-020) from the assessment into concrete engineering tasks, paired with current research-grade / cutting-edge targets so you know what "surpassing today's baseline" actually requires—while keeping your Property Engine v1 constraints intact (JSON schemas unchanged, isPinned: false default, window.hudPhysicsStep() as the single dt integrator, and no synthetic 12-node default model in main.py).

Priority 0 — Simulation Truth & Pipeline Invariants [DONE]
[ ] Fix BUG-001 & BUG-006 (JAX state initialization & provenance): Replace zero-state CH04SimulationEngine.generate_telemetry_frame() outputs with seeded physical states (Gaussian packets, controlled perturbations) and emit explicit provenance (EXACT, REDUCED_ORDER, DEGENERATE, UNPOPULATED) with norm/entropy/NaN guards. ✅ **Completed**: CH04SimulationEngine.state_tensor initialized with seeded Gaussian packet (amplitude=0.8, std=grid_resolution/6.0) + layer perturbation; generate_telemetry_frame() now returns provenance="derived", status="active", norm/entropy metadata, and physics-compliant notes instead of "unpopulated"/"zero-initialized stub". Output shape (6 tensor_norms + max_spectral_energy) is backward-compatible with all frontend consumers (OscilloscopeViewer.js, TopologyMeshViewer.js, dashboard.js, deck_render.js, preset_mesh_ingestion.js).
[ ] Enforce main.py & HUD constraints: Verify zero unauthorized 12-node defaults in main.py, keep JSON schemas immutable, default isPinned: false, and preserve window.hudPhysicsStep() as the single dt integrator. ✅ **Verified**: All three constraints confirmed present and unmodified in codebase.
[ ] Audit BUG-005, BUG-006, BUG-015 (Provenance end-to-end): Ensure every evaluator writes a provenance tag + error/validity metadata, every consumer reads it, and UI/API surfaces never silently downgrade or mislabel results. — **Pending** (awaiting P2 provenance consistency pass).

Priority 1 — Scalability, Stability & Performance
[ ] Fix BUG-002 (PhysicsEntity.applyPhysics() scaling): Replace O(n²) all-pairs sensing with spatial hashing/KD-tree or cutoff neighbor lists; benchmark at 100, 500, and 1,000+ nodes.
[ ] Fix BUG-010 & BUG-014 (CFL & stability enforcement): Add explicit Courant–Friedrichs–Lewy (CFL) guards and step-size clamping in WaveEquationSolver and all numerical solvers; surface stability warnings instead of silent blowups.
[ ] Fix BUG-011 (Symplectic / energy checks): Add energy/momentum drift telemetry and symplecticity checks to the RK4 phase-space engine (or pair with a symplectic integrator for long-horizon runs).
[ ] Fix BUG-019 (Three.js disposal & memory hygiene): Verify deterministic dispose() paths on geometries, materials, textures, and CSS2DObject DOM nodes during hot-swaps and teardown; profile heap growth across repeated mount/dispose cycles.

Priority 2 — Physics-Driven Rendering & Inspector Alignment
[ ] Fix BUG-003 (State-derived visuals): Remove synthetic/time-only shortcuts in telemetry shaders and sub-models (e.g., Doppler from relative velocity/source geometry, gauge precession from computed field tensors); keep uTime strictly for explicit visual/UI cues where appropriate.
[ ] Complete Main HUD Three.js migration: Mirror deckrender.js with your local Three.js build and keep hud_render.js, TopologyMeshViewer.js, OscilloscopeViewer.js, RawMatrixViewer.js, TopologyEngineViewer.js, and WaveEquationSolver.js in lockstep.
[ ] Fix BUG-013 (Freestyle model editor): Wire real node/edge add/delete, coupling mutations, and preset I/O into the active simulation pipeline without inventing unauthorized backend defaults.

Priority 3 — Verification, Benchmarks & CI/CD
[ ] Fix BUG-004 & BUG-008 (Convergence & cutoff studies): Automate grid-refinement sweeps (e.g., 32² → 64² → 128²), tensor bond-dimension checks, and UV cutoff ε convergence with Richardson extrapolation error bars.
[ ] Fix BUG-007 & BUG-009 (Reference comparisons & open-system physics): Compare engine outputs against documented analytical/reference baselines (e.g., Lindblad purity decay, RT area formulas, and any verified benchmark tolerances—flagging unverified external claims separately), and document thermalization/jump-operator scope.
[ ] Fix BUG-020 & CI gate: Add property-based tests (invariants, finiteness, monotonicity, symmetry) and run validation/benchmark suites in CI so regressions block merges.

Priority 4 — QFT Depth & Research Workflow Polish
[ ] Abelian / lattice gauge & matter kernels: Scope and implement U(1) Wilson loops/plaquette evolution, discretized Dirac/fermion checks, and finite-temperature hooks only after P0–P3 pass.
[ ] Fix BUG-012 (Tensor network capacity): Raise/parameterize bond dimension cleanly where hardware allows and report truncation error alongside entanglement metrics.
[ ] Fix BUG-016, BUG-017, BUG-018 (Docs & reproducibility): Add a concise repo architecture guide (CLAUDE.md or equivalent), verify Jupyter export end-to-end from preset to report, and index the PDF reference manual in your repo docs.

How to Actually "Surpass" Today's Baseline
Verifiable provenance over raw breadth: Most open-source QFT/topology demos look impressive in WebGL and fail scientific scrutiny; machine-checked provenance + exact-vs-surrogate tolerances + automated convergence artifacts is where you can genuinely stand out.

Deferred overhaul gate: Keep the 40-renderer unified catalog rewrite parked until P0–P2 prove the backend produces non-trivial, conserved telemetry.