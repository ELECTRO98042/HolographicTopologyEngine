"""
Lattice QFT module — Euclidean lattice field theory with legitimate sampling.

Rung 1: Klein-Gordon phi^4 in 2D with Hybrid Monte Carlo.
Free-field limit validated against the exact lattice propagator:
    G~(p) = 1 / (4 sin^2(p_x/2) + 4 sin^2(p_y/2) + m^2)   (lattice units, a=1)

kg_hmc (JAX) requires jax; kg_hmc_numpy is the no-JAX algorithmic twin.
Both must satisfy the same exact-propagator validation invariant.
"""
try:
    from .kg_hmc import KGHMCSampler, KGHMC_CONFIG  # noqa: F401
    HAS_JAX = True
except ImportError:
    KGHMCSampler = None
    KGHMC_CONFIG = {"grid": 16, "mass": 1.0, "lam": 0.0, "dt": 0.05,
                    "n_leapfrog": 20, "burn_in": 200, "measure_every": 5}
    HAS_JAX = False

from .kg_hmc_numpy import NumpyKGHMCSampler  # noqa: F401
