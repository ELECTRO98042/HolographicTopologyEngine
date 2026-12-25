"""
test_kg_hmc.py — Falsifiable QFT validation for the lattice_qft module.

Invariant: the HMC-sampled free-field (lambda=0) two-point function must
reproduce the EXACT lattice propagator
    G~(p) = 1 / (4 sin^2(p_x/2) + 4 sin^2(p_y/2) + m^2)
to within statistical tolerance at the 95th percentile of modes.

This is the test that makes the backend "real QFT": any change to the
sampler, action, or force that breaks the physics fails here.

Runs the NumPy twin everywhere (CI-safe); runs the JAX twin additionally
when jax is importable. Both must satisfy the same gate.
"""
import sys
from pathlib import Path

import numpy as np

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False
    pytest = None

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.engine.lattice_qft.kg_hmc_numpy import NumpyKGHMCSampler  # noqa: E402

try:
    from backend.engine.lattice_qft.kg_hmc import KGHMCSampler  # noqa: F401, E402
    HAS_JAX = True
except ImportError:
    HAS_JAX = False


def _propagator_gate(make_sampler, grid, mass, n_samples=1000, tol=0.12):
    s = make_sampler(grid=grid, mass=mass, lam=0.0)
    s.thermalize(400)
    G = s.measure_propagator(n_samples=n_samples, thinning=4)
    Gx = s.exact_propagator()
    rel = np.abs(np.asarray(G) - np.asarray(Gx)) / np.asarray(Gx)
    rel[0, 0] = np.nan  # zero mode: slowest mode, excluded from gate
    p95 = np.nanpercentile(rel, 95)
    assert s.acceptance_rate() > 0.7, f"acceptance {s.acceptance_rate():.2f} too low"
    assert p95 < tol, f"propagator p95 rel. error {p95:.4f} >= {tol}"


@pytest.mark.parametrize("grid,mass", [(16, 1.0), (16, 0.5), (24, 1.0)]) if HAS_PYTEST else (lambda f: f)
def test_free_field_propagator_numpy(grid, mass):
    """NumPy twin reproduces exact lattice propagator (CI-safe)."""
    _propagator_gate(lambda **kw: NumpyKGHMCSampler(**kw, seed=777), grid, mass)


@pytest.mark.skipif(not HAS_JAX, reason="jax not installed") if HAS_PYTEST else (lambda f: f)
def test_free_field_propagator_jax(grid, mass):
    """JAX twin (production kernel) satisfies the same exact-propagator gate."""
    _propagator_gate(lambda **kw: KGHMCSampler(**kw, seed=777), grid, mass)


def test_force_sign_regression():
    """Regression guard for the mass-term sign bug (2026-12 incident).

    A wrong-sign mass term inside the force produced exponential H divergence
    and 0% acceptance. This test fails fast if the force is ever broken again.
    """
    s = NumpyKGHMCSampler(grid=8, mass=1.0, lam=0.0, seed=3)
    s.thermalize(50)
    # Correct sampler accepts most trajectories; broken force accepts ~none.
    assert s.acceptance_rate() > 0.5, (
        "Acceptance rate consistent with wrong-sign force (mass-term sign bug)"
    )


def test_interacting_lambda_stays_bounded():
    """phi^4 interaction (lambda>0) must not blow up: field stays bounded."""
    s = NumpyKGHMCSampler(grid=16, mass=1.0, lam=0.05, seed=99)
    s.thermalize(200)
    assert np.all(np.isfinite(s.phi))
    assert np.max(np.abs(s.phi)) < 10.0


if __name__ == "__main__":
    print("Running KG HMC falsifiable QFT tests...")
    for gm in [(16, 1.0), (16, 0.5), (24, 1.0)]:
        _propagator_gate(lambda **kw: NumpyKGHMCSampler(**kw, seed=777), *gm)
        print(f"  ✓ test_free_field_propagator_numpy grid={gm[0]} m={gm[1]}")
    if HAS_JAX:
        _propagator_gate(lambda **kw: KGHMCSampler(**kw, seed=777), 16, 1.0)
        print("  ✓ test_free_field_propagator_jax")
    test_force_sign_regression()
    print("  ✓ test_force_sign_regression")
    test_interacting_lambda_stays_bounded()
    print("  ✓ test_interacting_lambda_stays_bounded")
    print("\nAll KG HMC tests passed — backend now reproduces exact free-field QFT.")
